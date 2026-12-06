// Subscribes once to teams/{teamId} and exposes normalized, memoized models for
// you and your partner plus team-wide lists. Also runs background chores:
// legacy-data migration, recurring tasks, presence heartbeat, notifications,
// challenge resolution, feed pruning and (demo only) the partner bot.
/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { useToast } from "./FeedbackContext";
import { db, isDemo } from "../lib/backend";
import { P, safeKey } from "../lib/paths";
import * as A from "../lib/actions";
import {
  buildUser,
  summarize,
  sortedExams,
  allResources,
  toList,
  challengeState,
} from "../lib/selectors";
import { DSA_TOPICS, GATE_SUBJECTS, DEFAULT_GOALS } from "../lib/constants";
import { todayKey } from "../lib/dates";

const TeamContext = createContext(null);

const NOTIFY_KEY = "sd_notify";

export function notificationsEnabled() {
  return localStorage.getItem(NOTIFY_KEY) === "1" && "Notification" in window && Notification.permission === "granted";
}

export async function setNotificationsEnabled(on) {
  if (!on) {
    localStorage.removeItem(NOTIFY_KEY);
    return false;
  }
  if (!("Notification" in window)) return false;
  const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (perm === "granted") localStorage.setItem(NOTIFY_KEY, "1");
  return perm === "granted";
}

function browserNotify(title, body) {
  if (!notificationsEnabled() || !document.hidden) return;
  try {
    new Notification(title, { body, icon: "/favicon.svg" });
  } catch {
    /* ignore */
  }
}

/** One-time upgrade of pre-redesign data for the signed-in user. */
function migrateLegacy(team, teamId, uid, username, email) {
  const updates = {};
  const profile = team.profiles?.[uid];
  if (!profile?.username) updates[`${P.profile(teamId, uid)}/username`] = username;
  if (!profile?.goals) updates[`${P.profile(teamId, uid)}/goals`] = DEFAULT_GOALS;
  if (!profile?.joinedAt) updates[`${P.profile(teamId, uid)}/joinedAt`] = Date.now();
  if (!team.members?.[uid]) updates[P.member(teamId, uid)] = email || "";

  // DSA topic counts keyed by label → stable ids
  const topics = team.dsa?.[uid]?.topics;
  if (topics) {
    const me = buildUser(team, uid);
    for (const t of DSA_TOPICS) {
      if (typeof topics[t.id] !== "number" && me.dsa.topics[t.id] > 0) {
        updates[`${P.dsa(teamId, uid)}/topics/${t.id}`] = me.dsa.topics[t.id];
      }
    }
  }
  // GATE subject counters → pyq per subject id
  const subjects = team.gate?.[uid]?.subjects;
  const pyq = team.gate?.[uid]?.pyq || {};
  if (subjects) {
    for (const s of GATE_SUBJECTS) {
      if (s.legacy && typeof subjects[s.legacy] === "number" && pyq[s.id] == null) {
        updates[`${P.gate(teamId, uid)}/pyq/${s.id}`] = subjects[s.legacy];
      }
    }
  }
  // Legacy timetable → schedule2
  if (team.schedule?.[uid] && !team.schedule2?.[uid]) {
    const me = buildUser(team, uid);
    updates[P.schedule(teamId, uid)] = {
      rows: me.schedule.map((r, i) => ({ ...r, id: safeKey(r.id || `row${i}`) })),
      updatedAt: Date.now(),
    };
  }
  if (Object.keys(updates).length) db.update(updates).catch((e) => console.warn("[migrate]", e));
}

export function TeamProvider({ children }) {
  const { user, teamId, username } = useAuth();
  const toast = useToast();
  const uid = user?.uid;
  const [team, setTeam] = useState(undefined);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!teamId) return;
    setTeam(undefined);
    return db.listen(
      P.team(teamId),
      (v) => setTeam(v || {}),
      (err) => setError(err)
    );
  }, [teamId]);

  // Only current members count as your partner.
  const partnerUid = useMemo(() => Object.keys(team?.members || {}).find((u) => u !== uid) || null, [team?.members, uid]);

  const me = useMemo(() => (team ? buildUser(team, uid) : null), [team, uid]);
  const partner = useMemo(() => (team && partnerUid ? buildUser(team, partnerUid) : null), [team, partnerUid]);
  const meSum = useMemo(() => summarize(me), [me]);
  const partnerSum = useMemo(() => summarize(partner), [partner]);

  const ctx = useMemo(() => ({ teamId, uid, name: me?.name || username }), [teamId, uid, me?.name, username]);

  const lists = useMemo(
    () => ({
      exams: sortedExams(team),
      resources: allResources(team),
      taunts: toList(team?.taunts).sort((a, b) => (b.time || 0) - (a.time || 0)),
      feed: toList(team?.feed).sort((a, b) => (b.time || 0) - (a.time || 0)),
      challenges: toList(team?.challenges).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    }),
    [team]
  );

  const statsByUid = useMemo(() => {
    const m = {};
    if (me) m[me.uid] = meSum.stats;
    if (partner) m[partner.uid] = partnerSum.stats;
    return m;
  }, [me, partner, meSum, partnerSum]);

  /* ---------------------------------------------------- one-time migration */
  const migrated = useRef(null);
  useEffect(() => {
    if (!team || !uid || migrated.current === teamId) return;
    migrated.current = teamId;
    migrateLegacy(team, teamId, uid, username, user?.email);
  }, [team, teamId, uid, username, user?.email]);

  /* ------------------------------------------------------ recurring tasks */
  const recurringSig = me ? me.recurring.map((r) => `${r.id}:${r.lastSpawned || ""}:${r.active}`).join(",") : "";
  const today = todayKey();
  useEffect(() => {
    if (!me || !me.recurring.length) return;
    A.ensureRecurringForDay(ctx, me.recurring, me.tasks, today);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recurringSig, today, ctx]);

  /* --------------------------------------------------------- presence */
  useEffect(() => {
    if (!teamId || !uid) return;
    const c = { teamId, uid };
    A.heartbeat(c);
    db.onDisconnectSet(`${P.status(teamId, uid)}/online`, false);
    const iv = setInterval(() => A.heartbeat(c), 60000);
    const onVis = () => document.visibilityState === "visible" && A.heartbeat(c);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [teamId, uid]);

  /* ---------------------------------------------------- demo partner bot */
  useEffect(() => {
    if (!isDemo || !teamId) return;
    let stop;
    import("../lib/demoSim").then((m) => {
      stop = m.startDemoSim();
    });
    return () => stop?.();
  }, [teamId]);

  /* ----------------------------------------------------- notifications */
  const mountedAt = useRef(Date.now());
  const seen = useRef(new Set());
  useEffect(() => {
    if (!team || !uid) return;
    const fresh = (t) => (t || 0) > mountedAt.current;
    for (const t of lists.taunts) {
      if (t.fromUid === uid || (!t.fromUid && t.from === ctx.name) || !fresh(t.time) || seen.current.has(t.id)) continue;
      seen.current.add(t.id);
      toast({ title: `${t.from || "Partner"} says`, description: t.msg, tone: "partner", emoji: "💬" });
      browserNotify(`${t.from || "Your partner"} says`, t.msg);
    }
    for (const c of lists.challenges) {
      if (c.to !== uid || c.status !== "pending" || !fresh(c.createdAt) || seen.current.has(c.id)) continue;
      seen.current.add(c.id);
      toast({ title: "New challenge!", description: c.title || "Your partner challenged you", tone: "partner", emoji: "⚔️" });
      browserNotify("New StudyDuel challenge", c.title || "Your partner challenged you");
    }
  }, [lists, team, uid, ctx.name, toast]);

  /* ------------------------------------------------ challenge resolution */
  useEffect(() => {
    if (!team || !uid) return;
    for (const c of lists.challenges) {
      if (c.status !== "active" || (c.from !== uid && c.to !== uid)) continue;
      const st = challengeState(c, statsByUid);
      if (st.decided) A.resolveChallenge(ctx, c, st.winner);
    }
  }, [lists.challenges, statsByUid, team, uid, ctx]);

  /* ---------------------------------------------------------- pruning */
  const pruned = useRef(false);
  useEffect(() => {
    if (!team || pruned.current) return;
    pruned.current = true;
    const updates = {};
    const prune = (list, path, max, keep) => {
      if (list.length <= max) return;
      for (const item of list.slice(keep)) updates[`${path}/${item.id}`] = null;
    };
    prune(lists.feed, P.feed(teamId), 300, 200);
    prune(lists.taunts, P.taunts(teamId), 200, 120);
    if (Object.keys(updates).length) db.update(updates).catch(() => {});
  }, [team, lists, teamId]);

  const value = useMemo(
    () => ({
      loading: team === undefined,
      error,
      team: team || {},
      teamId,
      uid,
      partnerUid,
      me,
      partner,
      meSum,
      partnerSum,
      statsByUid,
      ctx,
      isDemo,
      ...lists,
    }),
    [team, error, teamId, uid, partnerUid, me, partner, meSum, partnerSum, statsByUid, ctx, lists]
  );

  return <TeamContext.Provider value={value}>{children}</TeamContext.Provider>;
}

/**
 * useTeam() → {
 *   loading, team (raw), teamId, uid, partnerUid,
 *   me, partner            // user models (partner null when solo)  — see lib/selectors buildUser
 *   meSum, partnerSum      // summaries — see lib/selectors summarize
 *   statsByUid, ctx        // ctx = first arg for every lib/actions function
 *   exams, resources, taunts, feed, challenges, isDemo
 * }
 */
export function useTeam() {
  return useContext(TeamContext);
}
