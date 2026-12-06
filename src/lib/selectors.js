// Pure functions that turn the raw team JSON into friendly models and stats.
// No React, no I/O — easy to reason about and reuse in any page.

import {
  DSA_TOPICS,
  DSA_TOTAL_TARGET,
  GATE_SUBJECTS,
  GATE_TOTAL_TOPICS,
  POINTS,
  DEFAULT_GOALS,
  DEFAULT_SCHEDULE_ROWS,
} from "./constants";
import { todayKey, toDayKey, addDays, startOfWeek, weekDays, diffDays, parseDay } from "./dates";

/* ------------------------------------------------------------- utilities */

/** Object-of-objects (or array) → array of { id, ...value }. Skips nulls. */
export function toList(obj) {
  if (!obj) return [];
  const entries = Array.isArray(obj) ? obj.map((v, i) => [String(i), v]) : Object.entries(obj);
  return entries
    .filter(([, v]) => v && typeof v === "object")
    .map(([id, v]) => ({ id, ...v }));
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pos = (v) => Math.max(0, num(v));

/** Read a legacy topic count whose label may contain "/" (stored as nested keys). */
function legacyRead(obj, label) {
  if (!obj || !label) return undefined;
  if (typeof obj[label] === "number") return obj[label];
  const parts = label.split("/");
  if (parts.length < 2) return undefined;
  for (const variant of [parts, parts.map((p) => p.trim())]) {
    let node = obj;
    for (const p of variant) node = node && typeof node === "object" ? node[p] : undefined;
    if (typeof node === "number") return node;
  }
  return undefined;
}

export function dsaTopicCount(topicsRaw, topic) {
  if (!topicsRaw) return 0;
  if (typeof topicsRaw[topic.id] === "number") return pos(topicsRaw[topic.id]);
  const legacy = legacyRead(topicsRaw, topic.legacy);
  return pos(legacy);
}

/* ------------------------------------------------------------ schedule */

const LEGACY_ROW_ORDER = ["College", "6–8 PM", "8–10 PM", "10–11 PM"];

export function scheduleRows(team, uid) {
  const s2 = team?.schedule2?.[uid]?.rows;
  if (s2) {
    const rows = Array.isArray(s2) ? s2 : Object.values(s2);
    return rows.filter(Boolean).map((r, i) => ({
      id: r.id || `row${i}`,
      label: r.label || "",
      cells: Array.from({ length: 7 }, (_, d) => {
        const c = r.cells;
        const v = Array.isArray(c) ? c[d] : c?.[d];
        return v == null ? "" : String(v);
      }),
    }));
  }
  const legacy = team?.schedule?.[uid];
  if (legacy && typeof legacy === "object") {
    const labels = Object.keys(legacy).sort((a, b) => {
      const ia = LEGACY_ROW_ORDER.indexOf(a), ib = LEGACY_ROW_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    return labels.map((label, i) => {
      const c = legacy[label];
      return {
        id: `legacy${i}`,
        label,
        cells: Array.from({ length: 7 }, (_, d) => {
          const v = Array.isArray(c) ? c[d] : c?.[d];
          return v == null ? "" : String(v);
        }),
      };
    });
  }
  return DEFAULT_SCHEDULE_ROWS.map((r) => ({ ...r, cells: [...r.cells] }));
}

/* ---------------------------------------------------------- user model */

export function buildUser(team, uid) {
  if (!team || !uid) return null;
  const profileRaw = team.profiles?.[uid] || {};
  const memberVal = team.members?.[uid];
  const email = typeof memberVal === "string" ? memberVal : memberVal?.email || profileRaw.email || "";
  const username = profileRaw.username || (email ? email.split("@")[0] : "partner");
  const name = profileRaw.displayName || username;

  const tasks = toList(team.tasks?.[uid])
    .map((t) => ({
      ...t,
      text: t.text || "",
      tag: t.tag || "Other",
      done: !!t.done,
      priority: t.priority ?? 2,
      est: num(t.est),
      day: toDayKey(t.date) || toDayKey(t.createdAt) || todayKey(),
    }))
    .sort((a, b) => (a.done - b.done) || (a.priority - b.priority) || (num(a.createdAt) - num(b.createdAt)));

  const dsaRaw = team.dsa?.[uid] || {};
  const topics = Object.fromEntries(DSA_TOPICS.map((t) => [t.id, dsaTopicCount(dsaRaw.topics, t)]));
  const targets = Object.fromEntries(DSA_TOPICS.map((t) => [t.id, pos(dsaRaw.targets?.[t.id]) || t.target]));
  const problems = toList(dsaRaw.problems)
    .map((p) => ({ ...p, day: p.day || toDayKey(p.createdAt) || todayKey() }))
    .sort((a, b) => num(b.createdAt) - num(a.createdAt));

  const gateRaw = team.gate?.[uid] || {};
  const pyq = Object.fromEntries(
    GATE_SUBJECTS.map((s) => [
      s.id,
      pos(gateRaw.pyq?.[s.id] ?? (s.legacy ? gateRaw.subjects?.[s.legacy] : 0)),
    ])
  );

  return {
    uid,
    email,
    username,
    name,
    emoji: profileRaw.emoji || "",
    profile: profileRaw,
    goals: { ...DEFAULT_GOALS, ...(profileRaw.goals || {}) },
    joinedAt: profileRaw.joinedAt || null,
    tasks,
    recurring: toList(team.recurring?.[uid]),
    daily: team.daily?.[uid] || {},
    dsa: { lc: pos(dsaRaw.lc), topics, targets, problems },
    gate: {
      syllabus: gateRaw.syllabus || {},
      pyq,
      targets: toList(gateRaw.targets).sort((a, b) => num(a.createdAt) - num(b.createdAt)),
    },
    focus: toList(team.focus?.[uid]).sort((a, b) => num(b.start) - num(a.start)),
    status: team.status?.[uid] || { state: "idle" },
    schedule: scheduleRows(team, uid),
    revision: toList(team.revision?.[uid]).sort((a, b) => String(a.due).localeCompare(String(b.due))),
    resourceMeta: team.resourceMeta?.[uid] || {},
  };
}

/* ------------------------------------------------------------- scoring */

export const EMPTY_DAY = Object.freeze({
  tasksDone: 0,
  tasksTotal: 0,
  lc: 0,
  focus: 0,
  topics: 0,
  pyq: 0,
  rev: 0,
  points: 0,
});

export function pointsFor(d) {
  return Math.round(
    d.tasksDone * POINTS.task +
      d.lc * POINTS.lc +
      d.focus * POINTS.focusPerMin +
      d.topics * POINTS.topic +
      d.pyq * POINTS.pyq +
      d.rev * POINTS.review
  );
}

/** { [day]: { tasksDone, tasksTotal, lc, focus, topics, pyq, rev, points } } */
export function dayStats(user) {
  const out = {};
  if (!user) return out;
  const get = (day) => (out[day] ||= { ...EMPTY_DAY });
  for (const t of user.tasks) {
    const d = get(t.day);
    d.tasksTotal++;
    if (t.done) d.tasksDone++;
  }
  for (const [day, v] of Object.entries(user.daily || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !v) continue;
    const d = get(day);
    d.lc += pos(v.lc);
    d.focus += pos(v.focus);
    d.topics += pos(v.topics);
    d.pyq += pos(v.pyq);
    d.rev += pos(v.rev);
  }
  for (const d of Object.values(out)) d.points = pointsFor(d);
  return out;
}

export function statFor(stats, day) {
  return stats?.[day] || EMPTY_DAY;
}

export function sumRange(stats, from, to) {
  const tot = { ...EMPTY_DAY };
  if (!stats) return tot;
  for (const [day, d] of Object.entries(stats)) {
    if (day < from || day > to) continue;
    for (const k of Object.keys(tot)) tot[k] += d[k];
  }
  return tot;
}

export function streakInfo(stats) {
  const today = todayKey();
  const active = (k) => (stats?.[k]?.points || 0) > 0;
  const activeToday = active(today);
  let current = 0;
  let cursor = activeToday ? today : addDays(today, -1);
  while (active(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }
  const days = Object.keys(stats || {}).filter(active).sort();
  let best = 0, run = 0, prev = null;
  for (const d of days) {
    run = prev && diffDays(prev, d) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return { current, best: Math.max(best, current), activeToday };
}

/* ---------------------------------------------------------- summaries */

export function dsaProgress(user) {
  if (!user) return { solved: 0, topicSum: 0, target: DSA_TOTAL_TARGET, percent: 0 };
  let capped = 0, target = 0, topicSum = 0;
  for (const t of DSA_TOPICS) {
    const c = user.dsa.topics[t.id] || 0;
    const tg = user.dsa.targets[t.id] || t.target;
    topicSum += c;
    capped += Math.min(c, tg);
    target += tg;
  }
  return {
    solved: Math.max(user.dsa.lc, topicSum),
    topicSum,
    target,
    percent: target ? capped / target : 0,
  };
}

export function topicPercent(user, topicId) {
  const t = DSA_TOPICS.find((x) => x.id === topicId);
  const tg = user?.dsa.targets[topicId] || t?.target || 1;
  return Math.min(1, (user?.dsa.topics[topicId] || 0) / tg);
}

export function subjectProgress(user, subject) {
  const s = user?.gate.syllabus?.[subject.id] || {};
  let studied = 0, revised = 0;
  for (const t of subject.topics) {
    const st = s[t.id]?.s || 0;
    if (st >= 1) studied++;
    if (st >= 2) revised++;
  }
  const n = subject.topics.length || 1;
  return { studied, revised, total: subject.topics.length, percent: studied / n, revisedPercent: revised / n, pyq: user?.gate.pyq[subject.id] || 0 };
}

export function gateProgress(user) {
  let studied = 0, revised = 0, pyq = 0;
  for (const s of GATE_SUBJECTS) {
    const p = subjectProgress(user, s);
    studied += p.studied;
    revised += p.revised;
    pyq += p.pyq;
  }
  return {
    studied,
    revised,
    total: GATE_TOTAL_TOPICS,
    percent: studied / GATE_TOTAL_TOPICS,
    revisedPercent: revised / GATE_TOTAL_TOPICS,
    pyq,
  };
}

/** Everything a page usually needs about one user, computed once. */
export function summarize(user) {
  if (!user) return null;
  const today = todayKey();
  const stats = dayStats(user);
  const weekStart = startOfWeek(today);
  const lastWeekStart = addDays(weekStart, -7);
  const todayTasks = user.tasks.filter((t) => t.day === today);
  // Recurring habits are re-created daily, so missed ones are not carried over.
  const overdue = user.tasks.filter((t) => !t.done && !t.recurringId && t.day < today && diffDays(t.day, today) <= 14);
  const totals = sumRange(stats, "0000-00-00", "9999-99-99");
  return {
    stats,
    today: statFor(stats, today),
    week: sumRange(stats, weekStart, today),
    lastWeek: sumRange(stats, lastWeekStart, addDays(weekStart, -1)),
    totals,
    streak: streakInfo(stats),
    todayTasks,
    overdue,
    dsa: dsaProgress(user),
    gate: gateProgress(user),
    dueCards: user.revision.filter((c) => !c.archived && c.due && c.due <= today),
    focusToday: statFor(stats, today).focus,
    goalProgress: {
      tasks: user.goals.dailyTasks ? Math.min(1, statFor(stats, today).tasksDone / user.goals.dailyTasks) : 0,
      focus: user.goals.dailyFocus ? Math.min(1, statFor(stats, today).focus / user.goals.dailyFocus) : 0,
      lc: user.goals.weeklyLC ? Math.min(1, sumRange(stats, weekStart, today).lc / user.goals.weeklyLC) : 0,
    },
  };
}

/* ---------------------------------------------------------------- duel */

/**
 * Day-by-day points comparison for the week containing `anyDay`.
 * winner: "me" | "partner" | "tie" | null (no activity / future)
 */
export function weeklyDuel(meStats, partnerStats, anyDay = todayKey()) {
  const today = todayKey();
  const days = weekDays(anyDay).map((day) => {
    const me = statFor(meStats, day).points;
    const partner = statFor(partnerStats, day).points;
    let winner = null;
    if (day <= today && (me > 0 || partner > 0)) winner = me > partner ? "me" : partner > me ? "partner" : "tie";
    return { day, me, partner, winner, future: day > today, isToday: day === today };
  });
  const wins = {
    me: days.filter((d) => d.winner === "me").length,
    partner: days.filter((d) => d.winner === "partner").length,
    ties: days.filter((d) => d.winner === "tie").length,
  };
  const totals = { me: days.reduce((a, d) => a + d.me, 0), partner: days.reduce((a, d) => a + d.partner, 0) };
  const leader = wins.me > wins.partner ? "me" : wins.partner > wins.me ? "partner" : totals.me > totals.partner ? "me" : totals.partner > totals.me ? "partner" : "tie";
  return { days, wins, totals, leader };
}

/** All-time count of days won by each side. */
export function lifetimeRecord(meStats, partnerStats) {
  const today = todayKey();
  const days = new Set([...Object.keys(meStats || {}), ...Object.keys(partnerStats || {})]);
  const rec = { me: 0, partner: 0, ties: 0 };
  for (const d of days) {
    if (d > today) continue;
    const a = statFor(meStats, d).points, b = statFor(partnerStats, d).points;
    if (!a && !b) continue;
    if (a > b) rec.me++;
    else if (b > a) rec.partner++;
    else rec.ties++;
  }
  return rec;
}

/* ---------------------------------------------------------- challenges */

const METRIC_FIELD = { tasks: "tasksDone", lc: "lc", focus: "focus", topics: "topics", points: "points" };

/**
 * Live state of a challenge. Returns progress for both sides and, when it
 * can be decided, `decided: true` with `winner` = uid | "tie".
 */
export function challengeState(ch, statsByUid) {
  const today = todayKey();
  const field = METRIC_FIELD[ch.metric] || "points";
  const end = ch.end || today;
  const upto = end < today ? end : today;
  const progress = {};
  for (const uid of [ch.from, ch.to]) {
    progress[uid] = ch.start ? sumRange(statsByUid[uid], ch.start, upto)[field] : 0;
  }
  const a = progress[ch.from], b = progress[ch.to];
  let decided = false, winner = null;
  if (ch.status === "active") {
    const aHit = a >= ch.target, bHit = b >= ch.target;
    if (aHit || bHit) {
      decided = true;
      winner = aHit && bHit ? (a > b ? ch.from : b > a ? ch.to : "tie") : aHit ? ch.from : ch.to;
    } else if (today > end) {
      decided = true;
      winner = a > b ? ch.from : b > a ? ch.to : "tie";
    }
  }
  const daysLeft = Math.max(0, diffDays(today, end));
  return { progress, decided, winner, daysLeft, field };
}

/* --------------------------------------------------------- achievements */

export function achievements(user, summary, extra = {}) {
  if (!user || !summary) return [];
  const doneTasks = user.tasks.filter((t) => t.done).length;
  const focusMin = summary.totals.focus;
  const reviews = summary.totals.rev;
  const lc = summary.dsa.solved;
  const best = summary.streak.best;
  const gatePct = summary.gate.percent;
  const duelWins = extra.duelWins || 0;
  const list = [
    { id: "first", emoji: "👣", label: "First Step", desc: "Complete your first task", value: doneTasks, goal: 1 },
    { id: "tasks100", emoji: "✅", label: "Taskmaster", desc: "Complete 100 tasks", value: doneTasks, goal: 100 },
    { id: "streak7", emoji: "🔥", label: "On Fire", desc: "Reach a 7-day streak", value: best, goal: 7 },
    { id: "streak30", emoji: "☄️", label: "Unstoppable", desc: "Reach a 30-day streak", value: best, goal: 30 },
    { id: "lc50", emoji: "🧩", label: "Half Century", desc: "Solve 50 DSA problems", value: lc, goal: 50 },
    { id: "lc150", emoji: "💯", label: "Centurion+", desc: "Solve 150 DSA problems", value: lc, goal: 150 },
    { id: "lc300", emoji: "⚔️", label: "Problem Slayer", desc: "Solve 300 DSA problems", value: lc, goal: 300 },
    { id: "focus10", emoji: "🎧", label: "Deep Diver", desc: "Log 10 hours of focus", value: focusMin, goal: 600 },
    { id: "focus50", emoji: "🧘", label: "Monk Mode", desc: "Log 50 hours of focus", value: focusMin, goal: 3000 },
    { id: "gate25", emoji: "📘", label: "Syllabus Scout", desc: "Cover 25% of the GATE syllabus", value: Math.round(gatePct * 100), goal: 25 },
    { id: "gate100", emoji: "🎓", label: "Syllabus Slayer", desc: "Cover the full GATE syllabus", value: Math.round(gatePct * 100), goal: 100 },
    { id: "reviews50", emoji: "🧠", label: "Memory Palace", desc: "Do 50 revision reviews", value: reviews, goal: 50 },
    { id: "duel5", emoji: "🏆", label: "Duelist", desc: "Win 5 daily duels", value: duelWins, goal: 5 },
  ];
  return list.map((a) => ({ ...a, unlocked: a.value >= a.goal, progress: Math.min(1, a.value / a.goal) }));
}

/* -------------------------------------------------------------- misc */

export function sortedExams(team) {
  return toList(team?.exams)
    .filter((e) => e.date)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((e) => ({ ...e, daysLeft: diffDays(todayKey(), toDayKey(e.date)) }));
}

export function allResources(team) {
  const out = [];
  for (const [uid, items] of Object.entries(team?.resources || {})) {
    for (const r of toList(items)) out.push({ ...r, uid, category: r.category || "Other" });
  }
  return out.sort((a, b) => num(b.createdAt) - num(a.createdAt) || String(b.id).localeCompare(String(a.id)));
}

export function heatmapDays(stats, weeks = 18) {
  const today = todayKey();
  const start = addDays(startOfWeek(today), -7 * (weeks - 1));
  const out = [];
  for (let i = 0; i < weeks * 7; i++) {
    const day = addDays(start, i);
    out.push({ day, points: statFor(stats, day).points, future: day > today });
  }
  return out;
}

export function isOnline(status) {
  return !!status?.lastSeen && Date.now() - status.lastSeen < 3 * 60 * 1000 && status.online !== false;
}

export function focusingNow(status) {
  return status?.state === "focus" && status.endsAt && status.endsAt > Date.now();
}

export { parseDay };
