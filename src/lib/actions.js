// All writes to the database go through these functions so that side effects
// (daily counters that drive duel points/streaks, the activity feed) stay
// consistent. Every action takes `ctx = { teamId, uid, name }` first — get it
// from `useTeam().ctx`.

import { db } from "./backend";
import { P, safeKey } from "./paths";
import { todayKey, weekKey, addDays } from "./dates";
import { REVIEW_INTERVALS, DSA_TOPICS, GATE_SUBJECTS } from "./constants";

const now = () => Date.now();
const dailyPath = (ctx, day, field) => `${P.daily(ctx.teamId, ctx.uid, day)}/${field}`;

/* ------------------------------------------------------------------ feed */

export function pushFeed(ctx, type, text, extra = {}) {
  return db.push(P.feed(ctx.teamId), { uid: ctx.uid, type, text, time: now(), ...extra });
}

/* ----------------------------------------------------------------- tasks */

export function addTask(ctx, { text, tag = "DSA", priority = 2, est = 0, day = todayKey(), note = "" }) {
  const t = String(text || "").trim();
  if (!t) return null;
  return db.push(P.tasks(ctx.teamId, ctx.uid), {
    text: t,
    tag,
    priority,
    est: Number(est) || 0,
    note,
    done: false,
    date: day,
    createdAt: now(),
  });
}

export function updateTask(ctx, id, patch) {
  const updates = {};
  for (const [k, v] of Object.entries(patch)) updates[`${P.tasks(ctx.teamId, ctx.uid)}/${id}/${k}`] = v;
  return db.update(updates);
}

export function setTaskDone(ctx, task, done) {
  const base = `${P.tasks(ctx.teamId, ctx.uid)}/${task.id}`;
  const p = db.update({ [`${base}/done`]: done, [`${base}/doneAt`]: done ? now() : null });
  if (done && task.day === todayKey()) pushFeed(ctx, "task", `completed “${task.text}”`, { tag: task.tag });
  return p;
}

export function deleteTask(ctx, id) {
  return db.remove(`${P.tasks(ctx.teamId, ctx.uid)}/${id}`);
}

/** Move a task to another day (e.g. carry over unfinished work to today). */
export function moveTask(ctx, id, day) {
  return db.set(`${P.tasks(ctx.teamId, ctx.uid)}/${id}/date`, day);
}

/** Move several unfinished tasks to `day` in one write. */
export function carryOver(ctx, tasks, day = todayKey()) {
  const updates = {};
  for (const t of tasks) updates[`${P.tasks(ctx.teamId, ctx.uid)}/${t.id}/date`] = day;
  return db.update(updates);
}

/* ---------------------------------------------------- recurring tasks */

export function addRecurring(ctx, { text, tag = "DSA", days = null }) {
  const t = String(text || "").trim();
  if (!t) return null;
  return db.push(P.recurring(ctx.teamId, ctx.uid), { text: t, tag, days, active: true, createdAt: now() });
}

export function updateRecurring(ctx, id, patch) {
  const updates = {};
  for (const [k, v] of Object.entries(patch)) updates[`${P.recurring(ctx.teamId, ctx.uid)}/${id}/${k}`] = v;
  return db.update(updates);
}

export function deleteRecurring(ctx, id) {
  return db.remove(`${P.recurring(ctx.teamId, ctx.uid)}/${id}`);
}

/**
 * Create today's instances of recurring tasks that don't exist yet.
 * Uses deterministic ids (`rec_<id>_<day>`) so running twice is harmless, and
 * stamps `lastSpawned` on the template so a deleted instance isn't re-created.
 * `existingTasks` = the user's tasks (normalized) for any days.
 */
export function ensureRecurringForDay(ctx, recurringList, existingTasks, day = todayKey()) {
  const weekday = (() => {
    const d = new Date(day + "T00:00:00").getDay();
    return d === 0 ? 6 : d - 1;
  })();
  const have = new Set(existingTasks.filter((t) => t.recurringId).map((t) => `${t.recurringId}|${t.day}`));
  const updates = {};
  for (const r of recurringList) {
    if (r.active === false) continue;
    if (r.lastSpawned && r.lastSpawned >= day) continue;
    const days = Array.isArray(r.days) ? r.days : r.days ? Object.values(r.days) : null;
    if (days && days.length && !days.includes(weekday)) continue;
    updates[`${P.recurring(ctx.teamId, ctx.uid)}/${r.id}/lastSpawned`] = day;
    if (have.has(`${r.id}|${day}`)) continue;
    const id = safeKey(`rec_${r.id}_${day}`);
    updates[`${P.tasks(ctx.teamId, ctx.uid)}/${id}`] = {
      text: r.text,
      tag: r.tag || "Other",
      priority: 2,
      est: 0,
      done: false,
      date: day,
      createdAt: now(),
      recurringId: r.id,
    };
  }
  if (Object.keys(updates).length) return db.update(updates);
  return null;
}

/* -------------------------------------------------------------------- DSA */

/**
 * Log a solved problem: adds it to the problem log and bumps the topic count,
 * the LeetCode/total counter and today's duel counter.
 */
export function logProblem(ctx, { name, url = "", difficulty = "M", topic = "arrays", platform = "LeetCode", notes = "", day = todayKey() }) {
  const n = String(name || "").trim();
  if (!n) return null;
  const dsa = P.dsa(ctx.teamId, ctx.uid);
  const id = db.newKey(`${dsa}/problems`);
  db.update({
    [`${dsa}/problems/${id}`]: { name: n, url, difficulty, topic, platform, notes, day, createdAt: now() },
    [`${dsa}/topics/${topic}`]: db.inc(1),
    [`${dsa}/lc`]: db.inc(1),
    [dailyPath(ctx, day, "lc")]: db.inc(1),
  });
  const label = DSA_TOPICS.find((t) => t.id === topic)?.label || topic;
  pushFeed(ctx, "problem", `solved “${n}” (${label})`, { difficulty });
  return id;
}

export function updateProblem(ctx, id, patch) {
  const updates = {};
  for (const [k, v] of Object.entries(patch)) updates[`${P.dsa(ctx.teamId, ctx.uid)}/problems/${id}/${k}`] = v;
  return db.update(updates);
}

/** Delete a logged problem and roll back the counters it added. */
export function deleteProblem(ctx, problem) {
  const dsa = P.dsa(ctx.teamId, ctx.uid);
  return db.update({
    [`${dsa}/problems/${problem.id}`]: null,
    [`${dsa}/topics/${problem.topic}`]: db.inc(-1),
    [`${dsa}/lc`]: db.inc(-1),
    [dailyPath(ctx, problem.day || todayKey(), "lc")]: db.inc(-1),
  });
}

/**
 * Quick +/- on a topic without logging a named problem. `current` is the
 * value currently displayed (selectors already merge legacy keys).
 * Positive deltas also count as problems solved today.
 */
export function adjustTopic(ctx, topicId, delta, current) {
  const next = Math.max(0, (current || 0) + delta);
  const real = next - (current || 0);
  if (!real) return null;
  const dsa = P.dsa(ctx.teamId, ctx.uid);
  return db.update({
    [`${dsa}/topics/${topicId}`]: next,
    [`${dsa}/lc`]: db.inc(real),
    [dailyPath(ctx, todayKey(), "lc")]: db.inc(real),
  });
}

/** Overwrite the total-solved counter (e.g. to sync with a LeetCode profile). */
export function setLcTotal(ctx, value, current) {
  const n = Math.max(0, Math.floor(Number(value) || 0));
  const delta = n - (current || 0);
  const dsa = P.dsa(ctx.teamId, ctx.uid);
  const updates = { [`${dsa}/lc`]: n };
  if (delta > 0) updates[dailyPath(ctx, todayKey(), "lc")] = db.inc(delta);
  return db.update(updates);
}

export function setTopicTarget(ctx, topicId, target) {
  const n = Math.max(1, Math.floor(Number(target) || 1));
  return db.set(`${P.dsa(ctx.teamId, ctx.uid)}/targets/${topicId}`, n);
}

/* ------------------------------------------------------------------- GATE */

/**
 * Set a syllabus topic's status (0 none, 1 studied, 2 revised).
 * `prev` = previous stored value ({s,d}) so its daily credit can be undone.
 */
export function setTopicStatus(ctx, subjectId, topicId, status, prev) {
  const path = `${P.gate(ctx.teamId, ctx.uid)}/syllabus/${subjectId}/${topicId}`;
  const today = todayKey();
  const updates = { [path]: status ? { s: status, d: today } : null };
  // Move the day's "topics" credit: remove the old one, add one for today.
  const deltas = {};
  if (prev?.s && prev.d) deltas[prev.d] = (deltas[prev.d] || 0) - 1;
  if (status) deltas[today] = (deltas[today] || 0) + 1;
  for (const [day, delta] of Object.entries(deltas)) {
    if (delta) updates[dailyPath(ctx, day, "topics")] = db.inc(delta);
  }
  const p = db.update(updates);
  if (status && (!prev?.s || prev.s < status)) {
    const subj = GATE_SUBJECTS.find((s) => s.id === subjectId);
    const topic = subj?.topics.find((t) => t.id === topicId);
    pushFeed(ctx, "topic", `${status === 2 ? "revised" : "studied"} ${subj?.short || subjectId}: ${topic?.label || topicId}`);
  }
  return p;
}

/** Mark several not-started topics of one subject as studied today, in one write and one feed entry. */
export function setTopicsStatusBulk(ctx, subjectId, topicIds, status = 1) {
  if (!topicIds?.length) return null;
  const base = `${P.gate(ctx.teamId, ctx.uid)}/syllabus/${subjectId}`;
  const today = todayKey();
  const updates = {};
  for (const id of topicIds) updates[`${base}/${id}`] = { s: status, d: today };
  updates[dailyPath(ctx, today, "topics")] = db.inc(topicIds.length);
  const p = db.update(updates);
  const subj = GATE_SUBJECTS.find((s) => s.id === subjectId);
  pushFeed(ctx, "topic", `${status === 2 ? "revised" : "studied"} all of ${subj?.short || subjectId} (${topicIds.length} topics)`);
  return p;
}

export function adjustPyq(ctx, subjectId, delta, current) {
  const next = Math.max(0, (current || 0) + delta);
  const real = next - (current || 0);
  if (!real) return null;
  return db.update({
    [`${P.gate(ctx.teamId, ctx.uid)}/pyq/${subjectId}`]: next,
    [dailyPath(ctx, todayKey(), "pyq")]: db.inc(real),
  });
}

export function addWeeklyTarget(ctx, text) {
  const t = String(text || "").trim();
  if (!t) return null;
  return db.push(`${P.gate(ctx.teamId, ctx.uid)}/targets`, { text: t, done: false, week: weekKey(), createdAt: now() });
}

export function toggleWeeklyTarget(ctx, target) {
  const p = db.set(`${P.gate(ctx.teamId, ctx.uid)}/targets/${target.id}/done`, !target.done);
  if (!target.done) pushFeed(ctx, "target", `hit weekly target “${target.text}”`);
  return p;
}

export function deleteWeeklyTarget(ctx, id) {
  return db.remove(`${P.gate(ctx.teamId, ctx.uid)}/targets/${id}`);
}

/* ------------------------------------------------------------------ Focus */

export function logFocusSession(ctx, { minutes, tag = "Other", label = "", start = now() - minutes * 60000 }) {
  const m = Math.round(minutes);
  if (m < 1) return null;
  const day = todayKey();
  const id = db.newKey(P.focus(ctx.teamId, ctx.uid));
  db.update({
    [`${P.focus(ctx.teamId, ctx.uid)}/${id}`]: { start, minutes: m, tag, label, day },
    [dailyPath(ctx, day, "focus")]: db.inc(m),
  });
  if (m >= 10) pushFeed(ctx, "focus", `finished a ${m}-min focus session${label ? ` — ${label}` : ""}`, { tag });
  return id;
}

export function deleteFocusSession(ctx, session) {
  return db.update({
    [`${P.focus(ctx.teamId, ctx.uid)}/${session.id}`]: null,
    [dailyPath(ctx, session.day, "focus")]: db.inc(-session.minutes),
  });
}

export function setStatus(ctx, status) {
  return db.update({
    [`${P.status(ctx.teamId, ctx.uid)}/state`]: status.state || "idle",
    [`${P.status(ctx.teamId, ctx.uid)}/tag`]: status.tag || null,
    [`${P.status(ctx.teamId, ctx.uid)}/label`]: status.label || null,
    [`${P.status(ctx.teamId, ctx.uid)}/endsAt`]: status.endsAt || null,
    [`${P.status(ctx.teamId, ctx.uid)}/lastSeen`]: now(),
  });
}

export function heartbeat(ctx) {
  return db.update({
    [`${P.status(ctx.teamId, ctx.uid)}/lastSeen`]: now(),
    [`${P.status(ctx.teamId, ctx.uid)}/online`]: true,
  });
}

/* --------------------------------------------------------------- Revision */

export function addRevisionCard(ctx, { title, tag = "GATE", note = "", link = "" }) {
  const t = String(title || "").trim();
  if (!t) return null;
  return db.push(P.revision(ctx.teamId, ctx.uid), {
    title: t,
    tag,
    note,
    link,
    stage: 0,
    due: addDays(todayKey(), 1),
    createdAt: now(),
    reviews: 0,
    archived: false,
  });
}

/** grade: "again" | "hard" | "good" | "easy" */
export function reviewCard(ctx, card, grade) {
  const today = todayKey();
  let stage = card.stage || 0;
  let interval;
  if (grade === "again") {
    stage = 0;
    interval = 1;
  } else if (grade === "hard") {
    interval = Math.max(1, Math.round(REVIEW_INTERVALS[stage] / 2));
  } else if (grade === "easy") {
    stage = Math.min(stage + 2, REVIEW_INTERVALS.length - 1);
    interval = REVIEW_INTERVALS[stage];
  } else {
    stage = Math.min(stage + 1, REVIEW_INTERVALS.length - 1);
    interval = REVIEW_INTERVALS[stage];
  }
  const base = `${P.revision(ctx.teamId, ctx.uid)}/${card.id}`;
  return db.update({
    [`${base}/stage`]: stage,
    [`${base}/due`]: addDays(today, interval),
    [`${base}/lastReviewed`]: now(),
    [`${base}/reviews`]: (card.reviews || 0) + 1,
    [dailyPath(ctx, today, "rev")]: db.inc(1),
  });
}

export function updateRevisionCard(ctx, id, patch) {
  const updates = {};
  for (const [k, v] of Object.entries(patch)) updates[`${P.revision(ctx.teamId, ctx.uid)}/${id}/${k}`] = v;
  return db.update(updates);
}

export function deleteRevisionCard(ctx, id) {
  return db.remove(`${P.revision(ctx.teamId, ctx.uid)}/${id}`);
}

/* --------------------------------------------------------------- Schedule */

export function saveSchedule(ctx, rows) {
  const clean = rows.map((r) => ({
    id: r.id,
    label: String(r.label || "").slice(0, 40),
    cells: Array.from({ length: 7 }, (_, i) => String(r.cells?.[i] ?? "").slice(0, 40)),
  }));
  return db.set(P.schedule(ctx.teamId, ctx.uid), { rows: clean, updatedAt: now() });
}

/* -------------------------------------------------------------- Resources */

export function normalizeUrl(url) {
  const u = String(url || "").trim();
  if (!u) return "";
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
}

export function addResource(ctx, { title, url, category = "DSA", note = "" }) {
  const t = String(title || "").trim();
  const link = normalizeUrl(url);
  if (!t || !link) return null;
  const id = db.push(P.resources(ctx.teamId, ctx.uid), {
    title: t,
    url: link,
    category,
    note,
    addedBy: ctx.name,
    createdAt: now(),
  });
  pushFeed(ctx, "resource", `shared “${t}”`, { category });
  return id;
}

export function updateResource(ctx, id, patch) {
  const updates = {};
  for (const [k, v] of Object.entries(patch)) updates[`${P.resources(ctx.teamId, ctx.uid)}/${id}/${k}`] = v;
  if (patch.url !== undefined) updates[`${P.resources(ctx.teamId, ctx.uid)}/${id}/url`] = normalizeUrl(patch.url);
  return db.update(updates);
}

export function deleteResource(ctx, id) {
  return db.remove(`${P.resources(ctx.teamId, ctx.uid)}/${id}`);
}

/** Per-viewer flags on any resource (yours or your partner's). flag: "star" | "done" */
export function setResourceFlag(ctx, resourceId, flag, value) {
  return db.set(`${P.resourceMeta(ctx.teamId, ctx.uid)}/${resourceId}/${flag}`, value ? true : null);
}

/* ------------------------------------------------------------ Taunts/feed */

export function sendTaunt(ctx, msg) {
  const m = String(msg || "").trim().slice(0, 140);
  if (!m) return null;
  return db.push(P.taunts(ctx.teamId), { from: ctx.name, fromUid: ctx.uid, msg: m, time: now() });
}

/* ------------------------------------------------------------------ Exams */

export function addExam(ctx, { name, date }) {
  const n = String(name || "").trim();
  if (!n || !date) return null;
  const id = Date.now();
  return db.set(`${P.exams(ctx.teamId)}/${id}`, { id, name: n, date });
}

export function removeExam(ctx, id) {
  return db.remove(`${P.exams(ctx.teamId)}/${id}`);
}

/* ------------------------------------------------------------- Challenges */

/**
 * Challenge your partner: first to reach `target` of `metric` between start and
 * end (inclusive) wins; at the deadline the higher total wins.
 */
export function createChallenge(ctx, { to, metric, target, days = 7, stake = "", title = "" }) {
  const start = todayKey();
  const id = db.push(P.challenges(ctx.teamId), {
    from: ctx.uid,
    to,
    metric,
    target: Math.max(1, Number(target) || 1),
    title: String(title || "").trim(),
    stake: String(stake || "").trim(),
    status: "pending",
    start,
    end: addDays(start, Math.max(1, Number(days) || 7) - 1),
    days: Math.max(1, Number(days) || 7),
    createdAt: now(),
  });
  pushFeed(ctx, "challenge", `issued a challenge${title ? `: “${title}”` : ""}`);
  return id;
}

export function respondChallenge(ctx, challenge, accept) {
  const base = `${P.challenges(ctx.teamId)}/${challenge.id}`;
  if (!accept) return db.update({ [`${base}/status`]: "declined", [`${base}/resolvedAt`]: now() });
  const start = todayKey();
  const p = db.update({
    [`${base}/status`]: "active",
    [`${base}/start`]: start,
    [`${base}/end`]: addDays(start, (challenge.days || 7) - 1),
  });
  pushFeed(ctx, "challenge", `accepted the challenge${challenge.title ? ` “${challenge.title}”` : ""} ⚔️`);
  return p;
}

export function resolveChallenge(ctx, challenge, winner) {
  const base = `${P.challenges(ctx.teamId)}/${challenge.id}`;
  return db.update({ [`${base}/status`]: "done", [`${base}/winner`]: winner || "tie", [`${base}/resolvedAt`]: now() });
}

export function deleteChallenge(ctx, id) {
  return db.remove(`${P.challenges(ctx.teamId)}/${id}`);
}

/* --------------------------------------------------------- Profile / team */

export function updateProfile(ctx, patch) {
  const updates = {};
  for (const [k, v] of Object.entries(patch)) updates[`${P.profile(ctx.teamId, ctx.uid)}/${k}`] = v;
  return db.update(updates);
}

export function updateGoals(ctx, goals) {
  const updates = {};
  for (const [k, v] of Object.entries(goals)) updates[`${P.profile(ctx.teamId, ctx.uid)}/goals/${k}`] = Math.max(0, Number(v) || 0);
  return db.update(updates);
}
