// Generates ~6 weeks of believable history for demo mode:
// "Rahul" (you) vs "Aryan" (simulated partner), mirroring the original UI prototype.

import { DEMO_USER, DEMO_PARTNER_UID, DEMO_TEAM } from "./demoIds";
import { todayKey, addDays, weekKey } from "./dates";
import { GATE_SUBJECTS, DEFAULT_SCHEDULE_ROWS, DEFAULT_GOALS } from "./constants";

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TASK_POOL = {
  DSA: [
    "Solve 2 LeetCode mediums",
    "Striver sheet: 5 array problems",
    "Binary trees — level order variants",
    "Graph BFS/DFS practice",
    "DP on subsequences",
    "Upsolve weekend contest",
    "Sliding window pattern drill",
    "Linked list reversal problems",
  ],
  GATE: [
    "OS: Memory management revision",
    "DBMS: Normalization notes",
    "CN: Subnetting PYQs",
    "TOC: DFA minimization",
    "COA: Cache mapping problems",
    "Algo: Master theorem practice",
    "CD: LR parsing tables",
    "OS: Deadlock PYQs",
  ],
  Math: ["Probability: 20 PYQs", "Linear algebra: eigenvalues", "Discrete: recurrence relations", "Graph theory: colouring"],
  Aptitude: ["Aptitude: 20 questions practice", "Verbal: 15 questions", "Quant: time & work set"],
  Revision: ["Weekly revision: OS formulas", "Flashcards review", "Revise DBMS keys & FDs"],
};

const PROBLEMS = [
  ["Two Sum", "arrays", "E"],
  ["Best Time to Buy and Sell Stock", "arrays", "E"],
  ["Longest Substring Without Repeating Characters", "slidingwindow", "M"],
  ["Merge Intervals", "arrays", "M"],
  ["Reverse Linked List", "linkedlist", "E"],
  ["LRU Cache", "linkedlist", "M"],
  ["Valid Parentheses", "stackqueue", "E"],
  ["Daily Temperatures", "stackqueue", "M"],
  ["Binary Tree Level Order Traversal", "trees", "M"],
  ["Lowest Common Ancestor of a BST", "trees", "M"],
  ["Number of Islands", "graphs", "M"],
  ["Course Schedule", "graphs", "M"],
  ["Coin Change", "dp", "M"],
  ["Longest Increasing Subsequence", "dp", "M"],
  ["Edit Distance", "dp", "H"],
  ["Jump Game", "greedy", "M"],
  ["Subsets", "backtracking", "M"],
  ["N-Queens", "backtracking", "H"],
  ["Search in Rotated Sorted Array", "binarysearch", "M"],
  ["Koko Eating Bananas", "binarysearch", "M"],
  ["Kth Largest Element in an Array", "heap", "M"],
  ["Top K Frequent Elements", "hashing", "M"],
  ["3Sum", "twopointers", "M"],
  ["Trapping Rain Water", "twopointers", "H"],
];

export function buildDemoSeed() {
  const rnd = mulberry32(20261205);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const today = todayKey();
  const nowMs = Date.now();
  const ME = DEMO_USER.uid;
  const PT = DEMO_PARTNER_UID;
  let seq = 0;
  const key = (prefix) => `-${prefix}${(seq++).toString(36).padStart(4, "0")}`;
  const dayMs = (day, hour = 20) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00`).getTime();

  const team = {
    members: { [ME]: DEMO_USER.email, [PT]: "aryan@demo.studyduel.app" },
    profiles: {
      [ME]: { username: "rahul", displayName: "Rahul", emoji: "🦁", goals: { ...DEFAULT_GOALS }, joinedAt: dayMs(addDays(today, -45), 10) },
      [PT]: { username: "aryan", displayName: "Aryan", emoji: "🐺", goals: { dailyTasks: 7, dailyFocus: 150, weeklyLC: 12 }, joinedAt: dayMs(addDays(today, -45), 11) },
    },
    exams: {},
    tasks: { [ME]: {}, [PT]: {} },
    recurring: { [ME]: {}, [PT]: {} },
    daily: { [ME]: {}, [PT]: {} },
    dsa: { [ME]: { lc: 0, topics: {}, problems: {} }, [PT]: { lc: 0, topics: {}, problems: {} } },
    gate: { [ME]: { syllabus: {}, pyq: {}, targets: {} }, [PT]: { syllabus: {}, pyq: {}, targets: {} } },
    focus: { [ME]: {}, [PT]: {} },
    status: {},
    schedule2: {},
    resources: { [ME]: {}, [PT]: {} },
    resourceMeta: {},
    revision: { [ME]: {} },
    taunts: {},
    feed: {},
    challenges: {},
  };

  const HISTORY = 42;
  // Inactive days chosen so Rahul has a 12-day streak and Aryan an 8-day one.
  const inactive = {
    [ME]: new Set([addDays(today, -12), addDays(today, -27), addDays(today, -33)]),
    [PT]: new Set([addDays(today, -8), addDays(today, -19), addDays(today, -20), addDays(today, -36)]),
  };
  const skill = { [ME]: 1.0, [PT]: 0.85 };

  for (const uid of [ME, PT]) {
    for (let i = HISTORY; i >= 1; i--) {
      const day = addDays(today, -i);
      if (inactive[uid].has(day)) continue;
      const nTasks = between(4, 8);
      const doneP = 0.68 + rnd() * 0.27 * skill[uid];
      for (let j = 0; j < nTasks; j++) {
        const tag = pick(["DSA", "DSA", "GATE", "GATE", "Math", "Aptitude", "Revision"]);
        const done = rnd() < doneP;
        team.tasks[uid][key("t")] = {
          text: pick(TASK_POOL[tag]),
          tag,
          priority: between(1, 3),
          est: pick([0, 30, 45, 60, 90]),
          done,
          date: day,
          createdAt: dayMs(day, 8),
          ...(done ? { doneAt: dayMs(day, between(10, 23)) } : {}),
        };
      }
      const focus = pick([25, 50, 75, 100, 125, 150, 175]) * (uid === ME ? 1 : 0.9);
      team.daily[uid][day] = {
        lc: Math.round(between(0, 4) * skill[uid]),
        focus: Math.round(focus),
        pyq: rnd() < 0.5 ? between(5, 20) : 0,
        rev: rnd() < 0.4 ? between(2, 8) : 0,
      };
      // Focus sessions for the last week so the Focus page has a log.
      if (i <= 7) {
        let left = Math.round(focus);
        let hour = 18;
        while (left > 0) {
          const m = Math.min(left, pick([25, 50]));
          team.focus[uid][key("f")] = { start: dayMs(day, hour), minutes: m, tag: pick(["DSA", "GATE", "Math"]), label: "", day };
          left -= m;
          hour++;
        }
      }
    }
  }

  /* ----- today (partially done) */
  const todayPlan = {
    [ME]: [
      ["Solve 2 LeetCode mediums", "DSA", true],
      ["OS: Memory management revision", "GATE", true],
      ["Binary Trees — complete topic", "DSA", true],
      ["Aptitude: 20 questions practice", "Aptitude", false],
      ["DBMS: Normalization notes", "GATE", false],
      ["Probability: 10 PYQs", "Math", false],
    ],
    [PT]: [
      ["Striver sheet: 5 array problems", "DSA", true],
      ["CN: Subnetting PYQs", "GATE", true],
      ["Graph BFS/DFS practice", "DSA", true],
      ["DBMS: Transactions", "GATE", true],
      ["TOC: DFA minimization", "GATE", false],
      ["Verbal: 15 questions", "Aptitude", false],
      ["Flashcards review", "Revision", false],
    ],
  };
  for (const uid of [ME, PT]) {
    todayPlan[uid].forEach(([text, tag, done], j) => {
      team.tasks[uid][key("t")] = {
        text, tag, priority: j < 2 ? 1 : 2, est: pick([30, 45, 60]), done, date: today,
        createdAt: nowMs - (8 - j) * 3600000,
        ...(done ? { doneAt: nowMs - (6 - j) * 3000000 } : {}),
      };
    });
  }
  // A couple of overdue tasks to carry over
  team.tasks[ME][key("t")] = { text: "CD: LR parsing tables", tag: "GATE", priority: 2, est: 60, done: false, date: addDays(today, -1), createdAt: dayMs(addDays(today, -1), 9) };
  team.tasks[ME][key("t")] = { text: "Upsolve weekend contest", tag: "DSA", priority: 3, est: 90, done: false, date: addDays(today, -2), createdAt: dayMs(addDays(today, -2), 9) };
  team.daily[ME][today] = { lc: 2, focus: 50, pyq: 6, rev: 3 };
  team.daily[PT][today] = { lc: 1, focus: 75, pyq: 0, rev: 0 };
  team.focus[ME][key("f")] = { start: nowMs - 3 * 3600000, minutes: 50, tag: "DSA", label: "Binary trees", day: today };
  team.focus[PT][key("f")] = { start: nowMs - 4 * 3600000, minutes: 50, tag: "GATE", label: "CN subnetting", day: today };
  team.focus[PT][key("f")] = { start: nowMs - 2 * 3600000, minutes: 25, tag: "DSA", label: "", day: today };

  /* ----- recurring templates */
  team.recurring[ME][key("r")] = { text: "Solve 2 LeetCode problems", tag: "DSA", days: null, active: true, createdAt: nowMs };
  team.recurring[ME][key("r")] = { text: "Revise 10 flashcards", tag: "Revision", days: [0, 2, 4], active: true, createdAt: nowMs };

  /* ----- DSA: topic counts (prototype: 142 vs 118) + recent problem log */
  const topicCounts = {
    [ME]: { arrays: 38, linkedlist: 18, stackqueue: 14, trees: 22, graphs: 12, dp: 14, greedy: 8, backtracking: 5, binarysearch: 11 },
    [PT]: { arrays: 33, linkedlist: 15, stackqueue: 12, trees: 18, graphs: 9, dp: 9, greedy: 7, backtracking: 4, binarysearch: 9, heap: 2 },
  };
  for (const uid of [ME, PT]) {
    team.dsa[uid].topics = topicCounts[uid];
    team.dsa[uid].lc = Object.values(topicCounts[uid]).reduce((a, b) => a + b, 0);
    for (let i = 10; i >= 0; i--) {
      const day = addDays(today, -i);
      const n = team.daily[uid][day]?.lc || 0;
      for (let j = 0; j < n; j++) {
        const [name, topic, difficulty] = pick(PROBLEMS);
        team.dsa[uid].problems[key("p")] = {
          name, topic, difficulty, platform: "LeetCode",
          url: `https://leetcode.com/problems/${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}/`,
          notes: "", day, createdAt: dayMs(day, 19 + j),
        };
      }
    }
  }

  /* ----- GATE syllabus coverage (~42% vs ~38%) */
  const coverage = { [ME]: 0.42, [PT]: 0.38 };
  for (const uid of [ME, PT]) {
    for (const s of GATE_SUBJECTS) {
      for (const t of s.topics) {
        if (rnd() < coverage[uid] * (s.id === "os" || s.id === "dbms" ? 1.5 : 1)) {
          let d;
          do d = addDays(today, -between(1, HISTORY));
          while (inactive[uid].has(d));
          const st = rnd() < 0.35 ? 2 : 1;
          (team.gate[uid].syllabus[s.id] ||= {})[t.id] = { s: st, d };
          const dd = (team.daily[uid][d] ||= {});
          dd.topics = (dd.topics || 0) + 1;
        }
      }
      team.gate[uid].pyq[s.id] = between(0, 60);
    }
  }
  const wk = weekKey();
  team.gate[ME].targets[key("g")] = { text: "Finish OS deadlock + PYQs", done: false, week: wk, createdAt: nowMs - 86400000 * 2 };
  team.gate[ME].targets[key("g")] = { text: "CN: 30 subnetting PYQs", done: true, week: wk, createdAt: nowMs - 86400000 * 2 };
  team.gate[ME].targets[key("g")] = { text: "Full-length mock on Sunday", done: false, week: wk, createdAt: nowMs - 86400000 };
  team.gate[PT].targets[key("g")] = { text: "DBMS transactions + indexing", done: true, week: wk, createdAt: nowMs - 86400000 * 3 };
  team.gate[PT].targets[key("g")] = { text: "TOC: complete CFG/PDA", done: false, week: wk, createdAt: nowMs - 86400000 * 3 };

  /* ----- revision cards */
  const cards = [
    ["Banker's algorithm safety check", "GATE", -1, 1],
    ["B+ tree order & fan-out formulas", "GATE", 0, 2],
    ["Kadane's algorithm edge cases", "DSA", 0, 0],
    ["Pumping lemma for CFLs", "GATE", 2, 1],
    ["TCP congestion control phases", "GATE", 5, 3],
    ["Bayes theorem PYQ trick", "Math", 0, 1],
    ["Monotonic stack template", "DSA", 9, 3],
    ["Cache hit-ratio formulas", "GATE", -2, 0],
  ];
  for (const [title, tag, dueIn, stage] of cards) {
    team.revision[ME][key("c")] = {
      title, tag, note: "", link: "", stage, due: addDays(today, dueIn),
      createdAt: nowMs - 86400000 * between(5, 20), reviews: stage * 2, archived: false,
    };
  }

  /* ----- schedule */
  team.schedule2[ME] = { rows: DEFAULT_SCHEDULE_ROWS, updatedAt: nowMs };
  team.schedule2[PT] = {
    rows: DEFAULT_SCHEDULE_ROWS.map((r) =>
      r.id === "eve" ? { ...r, cells: ["GATE Subj", "DSA + LC", "Rest", "DSA + LC", "GATE Subj", "DSA + LC", "Mock test"] } : r
    ),
    updatedAt: nowMs,
  };

  /* ----- resources (from the prototype) */
  const res = [
    [ME, "Striver's A2Z DSA Sheet", "https://takeuforward.org/strivers-a2z-dsa-course/strivers-a2z-dsa-course-sheet-2", "DSA", "Main sheet we're both following"],
    [ME, "NeetCode — Blind 75 Playlist", "https://www.youtube.com/@NeetCode", "YouTube", ""],
    [PT, "NPTEL OS Lectures — P.K. Biswas", "https://nptel.ac.in/courses/106105214", "GATE", "Best for OS fundamentals"],
    [PT, "GateSmashers DBMS Full Series", "https://www.youtube.com/@GateSmashers", "YouTube", ""],
    [PT, "GATE Overflow — PYQ archive", "https://gateoverflow.in", "Practice", "Filter by subject + year"],
    [ME, "LeetCode Patterns", "https://seanprashad.com/leetcode-patterns/", "DSA", ""],
  ];
  res.forEach(([uid, title, url, category, note], i) => {
    team.resources[uid][key("l")] = { title, url, category, note, addedBy: uid === ME ? "Rahul" : "Aryan", createdAt: nowMs - 86400000 * (20 - i * 3) };
  });

  /* ----- exams */
  const gateId = nowMs - 5000;
  team.exams[gateId] = { id: gateId, name: "GATE 2027", date: "2027-02-06" };
  const mockId = nowMs - 4000;
  team.exams[mockId] = { id: mockId, name: "Full-length mock #4", date: addDays(today, 9) };

  /* ----- taunts & feed */
  const taunts = [
    ["Aryan", PT, "Main aage hoon 😎", 26],
    ["Rahul", ME, "Kahan hai tu? 👀", 20],
    ["Aryan", PT, "Ek aur LC kar le 🧠", 3],
  ];
  for (const [from, fromUid, msg, hoursAgo] of taunts) {
    team.taunts[key("x")] = { from, fromUid, msg, time: nowMs - hoursAgo * 3600000 };
  }
  const feed = [
    [PT, "task", "completed “DBMS: Transactions”", 0.6],
    [PT, "focus", "finished a 25-min focus session", 2],
    [ME, "task", "completed “Binary Trees — complete topic”", 2.5],
    [ME, "problem", "solved “Binary Tree Level Order Traversal” (Trees & BST)", 3],
    [PT, "task", "completed “Graph BFS/DFS practice”", 3.5],
    [PT, "focus", "finished a 50-min focus session — CN subnetting", 4],
    [ME, "topic", "studied OS: Virtual memory", 5],
    [ME, "task", "completed “Solve 2 LeetCode mediums”", 6],
    [PT, "challenge", "issued a challenge: “Focus marathon”", 20],
  ];
  for (const [uid, type, text, hoursAgo] of feed) {
    team.feed[key("e")] = { uid, type, text, time: nowMs - hoursAgo * 3600000 };
  }

  /* ----- challenges */
  team.challenges[key("h")] = {
    from: PT, to: ME, metric: "lc", target: 20, title: "First to 20 problems", stake: "Loser buys chai ☕",
    status: "active", start: addDays(today, -3), end: addDays(today, 3), days: 7, createdAt: nowMs - 86400000 * 3,
  };
  team.challenges[key("h")] = {
    from: PT, to: ME, metric: "focus", target: 600, title: "Focus marathon", stake: "Winner picks the movie 🎬",
    status: "pending", start: today, end: addDays(today, 6), days: 7, createdAt: nowMs - 20 * 3600000,
  };
  team.challenges[key("h")] = {
    from: ME, to: PT, metric: "tasks", target: 30, title: "Task sprint", stake: "Loser does the dishes",
    status: "done", winner: ME, start: addDays(today, -16), end: addDays(today, -10), days: 7, createdAt: nowMs - 86400000 * 16, resolvedAt: nowMs - 86400000 * 11,
  };

  /* ----- partner presence */
  team.status[PT] = { state: "focus", tag: "GATE", label: "TOC: DFA minimization", endsAt: nowMs + 14 * 60000, lastSeen: nowMs, online: true };

  return {
    meta: { seededOn: today, version: 1 },
    usernames: { rahul: ME, aryan: PT },
    users: {
      [ME]: { username: "rahul", email: DEMO_USER.email, teamId: DEMO_TEAM },
      [PT]: { username: "aryan", email: "aryan@demo.studyduel.app", teamId: DEMO_TEAM },
    },
    teams: { [DEMO_TEAM]: team },
  };
}
