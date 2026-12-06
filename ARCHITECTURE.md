# StudyDuel — architecture & conventions

React 19 + Vite + Firebase (Auth + Realtime Database). Plain CSS design system, `lucide-react` icons.
Two people form a **team** (6-char code) and duel daily: every bit of study earns **duel points**.

```
src/
  main.jsx                FeedbackProvider → AuthProvider → App
  App.jsx                 routes; protected area = TeamProvider → FocusProvider → AppShell
  firebase.js             Firebase init (only if .env present)
  lib/
    backend.js            db + authApi: Firebase ("live") or localStorage ("demo") — same API
    demoStore.js/demoSeed.js/demoSim.js   demo mode (seeded history + simulated partner "Aryan")
    paths.js              Realtime Database layout (read this for the data model)
    actions.js            ALL writes. Keep counters, points and the feed consistent
    selectors.js          pure functions: user models, day stats, points, streaks, duels, achievements
    constants.js          tags, DSA topics, GATE syllabus, points, taunts, presets…
    dates.js              day keys ("YYYY-MM-DD", local time) + formatting helpers
    hooks.js              useNow(ms), useLocalState(key, init), useCopy(), useHotkey(key, fn), inviteLink(teamId)
  context/
    AuthContext.jsx       useAuth(): user, teamId, username, signIn/signUp/…, createTeam/joinTeam/leaveTeam
    TeamContext.jsx       useTeam(): live team data + models + summaries + ctx for actions
    FocusContext.jsx      useFocus(): global pomodoro timer
    FeedbackContext.jsx   useToast(), useConfirm(), useTheme()
  components/
    ui.jsx                UI kit (Button, Card, Modal, Ring, Avatar, Heatmap, DuelBars, …)
    AppShell.jsx          sidebar, topbar (live duel score, presence, activity), mobile nav
  styles/                 tokens.css, base.css, components.css, layout.css
  pages/                  one file per route (+ optional Page.css next to it)
```

## Reading data — `useTeam()`

```js
const {
  me, partner,          // user models (partner is null until someone joins!)
  meSum, partnerSum,    // summaries (partnerSum null when solo)
  ctx,                  // pass as first arg to every action
  teamId, uid, partnerUid, statsByUid,
  exams, resources, taunts, feed, challenges,   // team-wide lists (sorted)
  team, isDemo,
} = useTeam();
```

**User model** (`buildUser` in `lib/selectors.js`):

| field | shape |
| --- | --- |
| `uid, name, username, email, emoji` | `name` = display name, `emoji` may be "" |
| `goals` | `{ dailyTasks, dailyFocus (min), weeklyLC }` |
| `tasks` | `[{ id, text, tag, done, day:"YYYY-MM-DD", priority 1-3, est (min), recurringId?, doneAt?, createdAt }]` |
| `recurring` | `[{ id, text, tag, days: null \| [0-6 Mon-based], active, lastSpawned }]` |
| `daily` | raw `{ [day]: { lc, focus, topics, pyq, rev } }` counters |
| `dsa` | `{ lc (total solved), topics: {[topicId]: n}, targets: {[topicId]: n}, problems: [{id,name,url,difficulty,topic,platform,notes,day,createdAt,star}] }` |
| `gate` | `{ syllabus: {[subjectId]: {[topicId]: {s:1\|2, d:day}}}, pyq: {[subjectId]: n}, targets: [{id,text,done,week,createdAt}] }` |
| `focus` | `[{ id, start, minutes, tag, label, day }]` newest first |
| `status` | `{ state: "idle"\|"focus"\|"break", tag, label, endsAt, lastSeen, online }` |
| `schedule` | `[{ id, label, cells: [7 strings Mon..Sun] }]` |
| `revision` | `[{ id, title, tag, note, link, stage, due, reviews, lastReviewed, archived }]` sorted by due |
| `resourceMeta` | `{ [resourceId]: { star, done } }` this user's flags |

**Summary** (`summarize`): `stats` (map day → `{tasksDone, tasksTotal, lc, focus, topics, pyq, rev, points}`),
`today`, `week`, `lastWeek`, `totals` (same shape), `streak {current, best, activeToday}`, `todayTasks`, `overdue`,
`dsa {solved, topicSum, target, percent}`, `gate {studied, revised, total, percent, revisedPercent, pyq}`, `dueCards`,
`focusToday`, `goalProgress {tasks, focus, lc}` (0..1).

Other selectors: `weeklyDuel(meStats, partnerStats, anyDay)`, `lifetimeRecord`, `challengeState(ch, statsByUid)`,
`achievements(user, summary, {duelWins})`, `heatmapDays(stats, weeks)`, `subjectProgress(user, subject)`,
`topicPercent(user, topicId)`, `isOnline(status)`, `focusingNow(status)`, `sumRange(stats, from, to)`, `statFor(stats, day)`.

## Writing data — `lib/actions.js`

Never call `db` directly from a page. Every action takes `ctx` first:
tasks (`addTask, updateTask, setTaskDone, deleteTask, moveTask, carryOver, addRecurring, updateRecurring, deleteRecurring`),
DSA (`logProblem, updateProblem, deleteProblem, adjustTopic, setLcTotal, setTopicTarget`),
GATE (`setTopicStatus, adjustPyq, addWeeklyTarget, toggleWeeklyTarget, deleteWeeklyTarget`),
focus (`logFocusSession, deleteFocusSession, setStatus`), revision (`addRevisionCard, reviewCard, updateRevisionCard, deleteRevisionCard`),
`saveSchedule`, resources (`addResource, updateResource, deleteResource, setResourceFlag`), `sendTaunt`, `addExam, removeExam`,
challenges (`createChallenge, respondChallenge, resolveChallenge, deleteChallenge`), `updateProfile, updateGoals`.
Data updates arrive through `useTeam()` automatically (live listener) — no manual refresh.

## Duel points

`POINTS` in `lib/constants.js`: task 10 · DSA problem 15 · focus 0.4/min (25 min = 10) · GATE topic 20 · PYQ 2 · revision review 5.
A day with > 0 points keeps your streak alive. Each day the higher score wins the daily duel.

## UI conventions

- Wrap pages in `<div className="page">` + `<PageHeader title sub actions />`.
- Use the UI kit + utility classes (`row`, `stack`, `grid grid-2/3/4`, `muted`, `faint`, `num`, `text-you`, `text-partner`, `section-label`, `list`/`list-item`…).
- Colours only via CSS variables (`--you`, `--partner`, `--tag-*`, `--surface*`, `--border*`, `--text*`, `--danger`, `--warn`). You = green, partner = purple, always.
- Page-specific CSS lives in `src/pages/<Page>.css` with a page prefix (`.dash-`, `.tasks-`…).
- Always handle `partner === null` (solo mode) and empty lists with `<EmptyState>`.
- Mobile ≤ 720px must work (single column, no horizontal overflow except intentional scroll areas).

## Modes

- **Live**: needs `.env` with the Firebase keys (see README). Email verification required.
- **Demo**: "Explore the live demo" on the login page. Data in `localStorage` (`sd_demo_db_v1`), partner bot in `demoSim.js`.

## Legacy data

Pre-redesign data keeps working: task dates in `toDateString()` format, DSA topic counts keyed by label, GATE subject counters,
and the old `schedule/{uid}` timetable are read transparently and migrated for the signed-in user by `TeamContext`.
