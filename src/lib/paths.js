// Realtime Database layout. Everything team-scoped lives under teams/{teamId}
// so both partners can read each other's progress.
//
// users/{uid}                     { username, email, teamId }
// usernames/{lowercase}           uid
// teams/{t}/members/{uid}         email (string)                       [legacy]
// teams/{t}/profiles/{uid}        { username, displayName, emoji, goals:{dailyTasks,dailyFocus,weeklyLC}, joinedAt }
// teams/{t}/exams/{id}            { id, name, date:"YYYY-MM-DD" }      [legacy]
// teams/{t}/tasks/{uid}/{id}      { text, tag, done, date, priority, est, createdAt, doneAt, recurringId, note }
//                                  date = "YYYY-MM-DD" (legacy rows use toDateString())
// teams/{t}/recurring/{uid}/{id}  { text, tag, days:[0..6 Mon-based] | null(=every day), active, createdAt }
// teams/{t}/daily/{uid}/{day}     { lc, focus, topics, pyq, rev }      counters per local day
// teams/{t}/dsa/{uid}/lc          number — total problems solved      [legacy]
// teams/{t}/dsa/{uid}/topics/{id} number — solved per topic           [legacy keys = labels]
// teams/{t}/dsa/{uid}/targets/{id} number — custom per-topic target
// teams/{t}/dsa/{uid}/problems/{id} { name, url, difficulty:"E|M|H", topic, platform, notes, day, createdAt, star }
// teams/{t}/gate/{uid}/syllabus/{subjectId}/{topicId}  { s:1|2, d:"YYYY-MM-DD" }  1=studied 2=revised
// teams/{t}/gate/{uid}/pyq/{subjectId}       number — PYQs practised
// teams/{t}/gate/{uid}/subjects/{label}      number                   [legacy → migrated to pyq]
// teams/{t}/gate/{uid}/targets/{id}          { text, done, week, createdAt }   [legacy rows lack week]
// teams/{t}/focus/{uid}/{id}      { start, minutes, tag, label, day }
// teams/{t}/status/{uid}          { state:"idle|focus|break", tag, label, endsAt, lastSeen, online }
// teams/{t}/schedule/{uid}        { [rowLabel]: [6 cells] }            [legacy → migrated]
// teams/{t}/schedule2/{uid}       { rows:[{id,label,cells:[7]}], updatedAt }
// teams/{t}/resources/{uid}/{id}  { title, url, category, note, addedBy, createdAt }   [legacy]
// teams/{t}/resourceMeta/{uid}/{resourceId}  { star, done }  — per-viewer flags
// teams/{t}/revision/{uid}/{id}   { title, tag, note, link, stage, due, createdAt, lastReviewed, reviews, archived }
// teams/{t}/taunts/{id}           { from, fromUid, msg, time }         [legacy]
// teams/{t}/feed/{id}             { uid, type, text, time }
// teams/{t}/challenges/{id}       { from, to, metric, target, title, stake, status, start, end, createdAt, winner, resolvedAt }

export const P = {
  user: (uid) => `users/${uid}`,
  username: (name) => `usernames/${String(name).toLowerCase()}`,
  team: (t) => `teams/${t}`,
  members: (t) => `teams/${t}/members`,
  member: (t, uid) => `teams/${t}/members/${uid}`,
  profile: (t, uid) => `teams/${t}/profiles/${uid}`,
  exams: (t) => `teams/${t}/exams`,
  tasks: (t, uid) => `teams/${t}/tasks/${uid}`,
  recurring: (t, uid) => `teams/${t}/recurring/${uid}`,
  daily: (t, uid, day) => `teams/${t}/daily/${uid}/${day}`,
  dsa: (t, uid) => `teams/${t}/dsa/${uid}`,
  gate: (t, uid) => `teams/${t}/gate/${uid}`,
  focus: (t, uid) => `teams/${t}/focus/${uid}`,
  status: (t, uid) => `teams/${t}/status/${uid}`,
  schedule: (t, uid) => `teams/${t}/schedule2/${uid}`,
  legacySchedule: (t, uid) => `teams/${t}/schedule/${uid}`,
  resources: (t, uid) => `teams/${t}/resources/${uid}`,
  resourceMeta: (t, uid) => `teams/${t}/resourceMeta/${uid}`,
  revision: (t, uid) => `teams/${t}/revision/${uid}`,
  taunts: (t) => `teams/${t}/taunts`,
  feed: (t) => `teams/${t}/feed`,
  challenges: (t) => `teams/${t}/challenges`,
};

/** RTDB keys may not contain . # $ [ ] / */
export function safeKey(s) {
  return String(s).replace(/[.#$[\]/]/g, "_").trim() || "_";
}
