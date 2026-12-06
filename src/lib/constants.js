// Static domain data for StudyDuel.

/* ---------------------------------------------------------------- Tags */
// Task/focus/revision tags. `color` is a CSS var defined in styles/tokens.css
export const TAGS = [
  { id: "DSA", label: "DSA", color: "var(--tag-dsa)" },
  { id: "GATE", label: "GATE", color: "var(--tag-gate)" },
  { id: "Math", label: "Math", color: "var(--tag-math)" },
  { id: "Aptitude", label: "Aptitude", color: "var(--tag-apt)" },
  { id: "Revision", label: "Revision", color: "var(--tag-rev)" },
  { id: "Other", label: "Other", color: "var(--tag-other)" },
];
export const TAG_IDS = TAGS.map((t) => t.id);
export function tagColor(tag) {
  return (TAGS.find((t) => t.id === tag) || TAGS[TAGS.length - 1]).color;
}

export const PRIORITIES = [
  { id: 1, label: "High", color: "var(--danger)" },
  { id: 2, label: "Medium", color: "var(--warn)" },
  { id: 3, label: "Low", color: "var(--text-3)" },
];

/* ------------------------------------------------------------ DSA topics */
// `legacy` = the key the pre-redesign app used (topic label, written raw into
// RTDB). New writes use `id`. Read with dsaTopicCount() from lib/selectors.
export const DSA_TOPICS = [
  { id: "arrays", label: "Arrays & Strings", legacy: "Arrays & Strings", target: 50 },
  { id: "linkedlist", label: "Linked Lists", legacy: "Linked Lists", target: 30 },
  { id: "stackqueue", label: "Stacks & Queues", legacy: "Stacks & Queues", target: 25 },
  { id: "trees", label: "Trees & BST", legacy: "Trees", target: 50 },
  { id: "graphs", label: "Graphs", legacy: "Graphs", target: 50 },
  { id: "dp", label: "Dynamic Programming", legacy: "Dynamic Programming", target: 60 },
  { id: "greedy", label: "Greedy", legacy: "Greedy", target: 20 },
  { id: "backtracking", label: "Backtracking", legacy: "Backtracking", target: 20 },
  { id: "binarysearch", label: "Binary Search", legacy: "Binary Search", target: 30 },
  { id: "heap", label: "Heap / Priority Queue", legacy: "Heap / Priority Queue", target: 20 },
  { id: "hashing", label: "Hashing", legacy: "Hashing", target: 20 },
  { id: "twopointers", label: "Two Pointers", legacy: "Two Pointers", target: 20 },
  { id: "slidingwindow", label: "Sliding Window", target: 15 },
  { id: "recursion", label: "Recursion", target: 10 },
  { id: "tries", label: "Tries", target: 8 },
  { id: "bits", label: "Bit Manipulation", target: 10 },
  { id: "math", label: "Math & Number Theory", target: 7 },
  { id: "sorting", label: "Sorting", target: 5 },
];
export const DSA_TOTAL_TARGET = DSA_TOPICS.reduce((a, t) => a + t.target, 0); // 450

export const DIFFICULTIES = [
  { id: "E", label: "Easy", color: "var(--easy)" },
  { id: "M", label: "Medium", color: "var(--medium)" },
  { id: "H", label: "Hard", color: "var(--hard)" },
];

export const PLATFORMS = ["LeetCode", "GFG", "Codeforces", "CodeStudio", "InterviewBit", "Other"];

/* ---------------------------------------------------- GATE CSE syllabus */
// Topic ids are stable keys for RTDB: gate/{uid}/syllabus/{subjectId}/{topicId}
export const GATE_SUBJECTS = [
  {
    id: "em", label: "Engineering Mathematics", short: "EM", weight: 13,
    topics: [
      ["la", "Linear Algebra: matrices, determinants, linear equations"],
      ["eigen", "Eigenvalues, eigenvectors, LU decomposition"],
      ["calc", "Calculus: limits, continuity, differentiability"],
      ["calc2", "Maxima/minima, mean value theorem, integration"],
      ["prob", "Probability: conditional probability, Bayes theorem"],
      ["rv", "Random variables & distributions"],
      ["stats", "Mean, median, mode, standard deviation"],
    ],
  },
  {
    id: "dm", label: "Discrete Mathematics", short: "DM", legacy: "Discrete Mathematics", weight: 8,
    topics: [
      ["logic", "Propositional & first-order logic"],
      ["sets", "Sets, relations, functions"],
      ["posets", "Partial orders & lattices"],
      ["groups", "Monoids & groups"],
      ["graphs", "Graphs: connectivity, matching, colouring"],
      ["counting", "Combinatorics: counting"],
      ["recurrence", "Recurrence relations & generating functions"],
    ],
  },
  {
    id: "dl", label: "Digital Logic", short: "DL", legacy: "Digital Logic", weight: 5,
    topics: [
      ["boolean", "Boolean algebra"],
      ["minimization", "Minimization (K-maps)"],
      ["comb", "Combinational circuits"],
      ["seq", "Sequential circuits"],
      ["numrep", "Number representation & computer arithmetic"],
    ],
  },
  {
    id: "coa", label: "Computer Organization & Architecture", short: "COA", legacy: "COA", weight: 9,
    topics: [
      ["isa", "Machine instructions & addressing modes"],
      ["datapath", "ALU, data-path & control unit"],
      ["pipeline", "Instruction pipelining & hazards"],
      ["cache", "Memory hierarchy: cache"],
      ["memory", "Main memory & secondary storage"],
      ["io", "I/O interface: interrupts & DMA"],
    ],
  },
  {
    id: "pds", label: "Programming & Data Structures", short: "PDS", legacy: "Data Structures", weight: 10,
    topics: [
      ["c", "Programming in C"],
      ["recursion", "Recursion"],
      ["linear", "Arrays, stacks, queues, linked lists"],
      ["trees", "Trees & binary search trees"],
      ["heaps", "Binary heaps"],
      ["graphs", "Graphs"],
    ],
  },
  {
    id: "algo", label: "Algorithms", short: "Algo", legacy: "Algorithms", weight: 8,
    topics: [
      ["search", "Searching, sorting & hashing"],
      ["complexity", "Asymptotic time & space complexity"],
      ["greedy", "Greedy algorithms"],
      ["dp", "Dynamic programming"],
      ["dnc", "Divide and conquer"],
      ["graph", "Graph traversals, MST, shortest paths"],
    ],
  },
  {
    id: "toc", label: "Theory of Computation", short: "TOC", legacy: "TOC", weight: 8,
    topics: [
      ["regex", "Regular expressions & finite automata"],
      ["cfg", "Context-free grammars & PDA"],
      ["langs", "Regular & CFLs, pumping lemma"],
      ["tm", "Turing machines & undecidability"],
    ],
  },
  {
    id: "cd", label: "Compiler Design", short: "CD", legacy: "Compiler Design", weight: 5,
    topics: [
      ["lexical", "Lexical analysis"],
      ["parsing", "Parsing"],
      ["sdt", "Syntax-directed translation"],
      ["runtime", "Runtime environments"],
      ["icg", "Intermediate code generation"],
      ["opt", "Local optimisation"],
      ["dfa", "Data-flow analysis: constant propagation, liveness, CSE"],
    ],
  },
  {
    id: "os", label: "Operating Systems", short: "OS", legacy: "Operating Systems", weight: 9,
    topics: [
      ["syscalls", "System calls, processes & threads"],
      ["ipc", "Inter-process communication"],
      ["sync", "Concurrency & synchronization"],
      ["deadlock", "Deadlock"],
      ["sched", "CPU & I/O scheduling"],
      ["memory", "Memory management"],
      ["vm", "Virtual memory"],
      ["fs", "File systems"],
    ],
  },
  {
    id: "dbms", label: "Databases", short: "DBMS", legacy: "DBMS", weight: 8,
    topics: [
      ["er", "ER model"],
      ["ra", "Relational algebra & tuple calculus"],
      ["sql", "SQL"],
      ["normal", "Integrity constraints & normal forms"],
      ["indexing", "File organization & indexing (B/B+ trees)"],
      ["txn", "Transactions & concurrency control"],
    ],
  },
  {
    id: "cn", label: "Computer Networks", short: "CN", legacy: "Computer Networks", weight: 9,
    topics: [
      ["layering", "Layering: OSI & TCP/IP stacks"],
      ["switching", "Packet, circuit & virtual-circuit switching"],
      ["dll", "Data link layer: framing, error detection, MAC, Ethernet"],
      ["routing", "Routing: shortest path, flooding, DV, LS"],
      ["ip", "IPv4, CIDR, fragmentation, ARP/DHCP/ICMP, NAT"],
      ["transport", "Transport: flow & congestion control, UDP, TCP, sockets"],
      ["app", "Application layer: DNS, SMTP, HTTP, FTP, Email"],
    ],
  },
  {
    id: "ga", label: "General Aptitude", short: "GA", weight: 15,
    topics: [
      ["verbal", "Verbal aptitude"],
      ["quant", "Quantitative aptitude"],
      ["analytical", "Analytical aptitude"],
      ["spatial", "Spatial aptitude"],
    ],
  },
].map((s) => ({ ...s, topics: s.topics.map(([id, label]) => ({ id, label })) }));

export const GATE_TOTAL_TOPICS = GATE_SUBJECTS.reduce((a, s) => a + s.topics.length, 0);

// Syllabus topic status values
export const TOPIC_STATUS = {
  NONE: 0,
  STUDIED: 1,
  REVISED: 2,
};

/* -------------------------------------------------------------- Resources */
export const RESOURCE_CATEGORIES = [
  { id: "DSA", color: "var(--tag-dsa)" },
  { id: "GATE", color: "var(--tag-gate)" },
  { id: "YouTube", color: "var(--danger)" },
  { id: "Articles", color: "var(--tag-math)" },
  { id: "Notes", color: "var(--tag-rev)" },
  { id: "Practice", color: "var(--tag-apt)" },
  { id: "Other", color: "var(--tag-other)" },
];
export function resourceColor(cat) {
  return (RESOURCE_CATEGORIES.find((c) => c.id === cat) || RESOURCE_CATEGORIES.at(-1)).color;
}

/* --------------------------------------------------------------- Scoring */
// Duel points awarded per unit of activity on a given day.
export const POINTS = {
  task: 10, // per completed task
  lc: 15, // per DSA problem solved
  focusPerMin: 0.4, // 25-min pomodoro = 10 pts
  topic: 20, // per GATE syllabus topic studied/revised
  pyq: 2, // per GATE PYQ practised
  review: 5, // per revision card reviewed
};

/* ----------------------------------------------------------------- Taunts */
export const TAUNTS = [
  "Soja mat! 😴",
  "GG bhai 💀",
  "Kahan hai tu? 👀",
  "Main aage hoon 😎",
  "Uth ja yaar! ⚡",
  "Ek aur LC kar le 🧠",
  "Streak tootne wali hai 🔥",
  "Chai break khatam? ☕",
];
export const CHEERS = ["Well played 👏", "Let's gooo 🚀", "Proud of you 💚", "Respect 🫡"];

/* ----------------------------------------------------- Spaced repetition */
// Days until next review after each successful review (stage index).
export const REVIEW_INTERVALS = [1, 3, 7, 15, 30, 60];

/* ------------------------------------------------------------ Challenges */
export const CHALLENGE_METRICS = [
  { id: "tasks", label: "Tasks completed", unit: "tasks" },
  { id: "lc", label: "DSA problems solved", unit: "problems" },
  { id: "focus", label: "Focus minutes", unit: "min" },
  { id: "topics", label: "GATE topics covered", unit: "topics" },
  { id: "points", label: "Duel points", unit: "pts" },
];

/* --------------------------------------------------------------- Defaults */
export const DEFAULT_GOALS = {
  dailyTasks: 6,
  dailyFocus: 120, // minutes
  weeklyLC: 15,
};

export const FOCUS_PRESETS = [
  { id: "classic", label: "Pomodoro", focus: 25, short: 5, long: 15 },
  { id: "deep", label: "Deep work", focus: 50, short: 10, long: 20 },
  { id: "sprint", label: "Sprint", focus: 15, short: 3, long: 10 },
];

export const AVATAR_EMOJIS = ["🦁", "🐯", "🦊", "🐼", "🐺", "🦅", "🐉", "🦈", "⚡", "🔥", "🚀", "🧠", "👑", "🎯", "🥷", "🤖"];

export const DEFAULT_SCHEDULE_ROWS = [
  { id: "college", label: "College", cells: ["9:30–1:30", "8:50–4:50", "9:30–1:30", "9:30–1:30", "Free", "9:30–1:30", "Free"] },
  { id: "eve", label: "6–8 PM", cells: ["DSA + LC", "Rest", "DSA + LC", "GATE Subj", "DSA + LC", "GATE Subj", "Mock test"] },
  { id: "night", label: "8–10 PM", cells: ["GATE Subj", "GATE Subj", "Math/Apt", "DSA + LC", "GATE Subj", "Math/Apt", "GATE Subj"] },
  { id: "late", label: "10–11 PM", cells: ["Revision", "Revision", "Revision", "Revision", "Revision", "Revision", "Weekly review"] },
];
