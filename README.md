# StudyDuel

A competitive study tracker for two partners preparing for **GATE (CSE) + DSA** together. Everything you study earns
**duel points**, and every day you and your partner go head-to-head.

**Live app:** https://studyduel-f6702.web.app (sign up with two accounts, create a team in one and join it from the other with the team code)
— or click **Explore the live demo** on the login page to try it instantly with a simulated partner.

## Features

**Duel & motivation**
- Live daily duel score in the top bar (you vs partner), weekly winner, lifetime record
- Streaks with personal best, 18-week activity heatmap, achievements/badges
- Challenges ("first to 20 problems — loser buys chai") with live progress and auto-resolution
- Taunts & cheers with live toast notifications (+ optional browser notifications)
- Partner presence: see when they're online or focusing, and on what

**Study tracking**
- **Daily tasks** — tags, priorities, time estimates, day navigation & planning, carry over unfinished work, recurring daily tasks, side-by-side partner list
- **Focus timer** — Pomodoro/deep-work presets, survives reloads, logs sessions, shows partner's live session
- **DSA tracker** — 18 topics with targets, problem log (name/link/difficulty/platform), weekly goal, partner comparison
- **GATE tracker** — the full GATE CSE syllabus as a checklist (studied → revised), PYQ counters, weekly targets
- **Revision** — spaced-repetition cards for concepts you keep forgetting (Again / Hard / Good / Easy)
- **Schedule** — editable weekly timetable, colour-coded, today's plan, view partner's timetable
- **Resources** — shared links with categories, search, stars and "done" marks
- **Dashboard** — exam countdowns, today's duel, goals, progress, heatmap, partner status, recent activity
- Settings — profile emoji, daily goals, dark/light theme, notifications, invite links, data export

### Duel points
| Activity | Points |
| --- | --- |
| Task completed | 10 |
| DSA problem solved | 15 |
| Focus time | 0.4 / min (25 min = 10) |
| GATE syllabus topic studied/revised | 20 |
| GATE PYQ practised | 2 |
| Revision card reviewed | 5 |

## Tech stack
- React 19 + Vite, React Router, lucide-react icons, hand-written CSS design system (dark + light)
- Firebase Auth + Realtime Database + Hosting

See [ARCHITECTURE.md](ARCHITECTURE.md) for the code layout, data model and conventions.

## Setup
1. Clone the repo and run `npm install`
2. Create a `.env` file with your Firebase web config:
   ```
   VITE_API_KEY=...
   VITE_AUTH_DOMAIN=...
   VITE_DATABASE_URL=...
   VITE_PROJECT_ID=...
   VITE_STORAGE_BUCKET=...
   VITE_MESSAGING_SENDER_ID=...
   VITE_APP_ID=...
   ```
   (Without a `.env`, the app runs in demo mode only.)
3. `npm run dev`
4. Deploy: `npm run build && firebase deploy` (hosting + the Realtime Database rules in `database.rules.json`:
   only team members can read or change a team's data, and each account record is private to its owner).

Existing data from the first version (tasks, topic counts, GATE counts, timetable, resources, taunts, exams) is read
as-is and upgraded automatically the first time each user signs in.

## Prototype
[studyduel_ui_prototype.html](https://github.com/user-attachments/files/26188201/studyduel_ui_prototype.html)

## Made by
HIRA04IRSHAD
