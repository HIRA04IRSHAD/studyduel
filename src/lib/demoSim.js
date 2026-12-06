// Demo mode only: a lightweight "partner" bot so the duel feels alive.
// Every so often Aryan finishes a task, solves a problem, runs a focus
// session, studies a GATE topic, accepts your challenges or sends a taunt.

import { demoStore, DEMO_PARTNER_UID, DEMO_TEAM } from "./demoStore";
import * as A from "./actions";
import { todayKey } from "./dates";
import { TAUNTS, CHEERS, GATE_SUBJECTS, DSA_TOPICS } from "./constants";
import { toList } from "./selectors";

const ctx = { teamId: DEMO_TEAM, uid: DEMO_PARTNER_UID, name: "Aryan" };
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const TODAY_TASKS = [
  ["Striver sheet: 5 array problems", "DSA"],
  ["OS: Paging numericals", "GATE"],
  ["DBMS: SQL joins practice", "GATE"],
  ["Aptitude: 20 questions practice", "Aptitude"],
  ["Revise CN formulas", "Revision"],
];

const PROBLEM_NAMES = [
  ["Group Anagrams", "hashing", "M"],
  ["Rotting Oranges", "graphs", "M"],
  ["House Robber", "dp", "M"],
  ["Min Stack", "stackqueue", "M"],
  ["Maximum Depth of Binary Tree", "trees", "E"],
  ["Find Minimum in Rotated Sorted Array", "binarysearch", "M"],
  ["Container With Most Water", "twopointers", "M"],
];

function team() {
  return demoStore.get(`teams/${DEMO_TEAM}`) || {};
}

function partnerTodayTasks(t) {
  const today = todayKey();
  return toList(t.tasks?.[DEMO_PARTNER_UID]).filter((x) => x.date === today).map((x) => ({ ...x, day: today }));
}

function ensureToday() {
  const t = team();
  if (partnerTodayTasks(t).length) return;
  TODAY_TASKS.forEach(([text, tag], i) => {
    const id = A.addTask(ctx, { text, tag, priority: i < 2 ? 1 : 2 });
    if (i < 2 && id) A.setTaskDone(ctx, { id, text, tag, day: todayKey() }, true);
  });
}

function act() {
  const t = team();
  const status = t.status?.[DEMO_PARTNER_UID] || {};
  const now = Date.now();

  // Wrap up a finished focus session first.
  if (status.state === "focus" && status.endsAt && status.endsAt <= now) {
    A.logFocusSession(ctx, { minutes: 25, tag: status.tag || "GATE", label: status.label || "" });
    A.setStatus(ctx, { state: "idle" });
    return;
  }

  // Accept challenges you sent.
  const pending = toList(t.challenges).find((c) => c.status === "pending" && c.to === DEMO_PARTNER_UID);
  if (pending && Math.random() < 0.6) {
    A.respondChallenge(ctx, pending, true);
    return;
  }

  const roll = Math.random();
  if (roll < 0.32) {
    const open = partnerTodayTasks(t).filter((x) => !x.done);
    if (open.length) return void A.setTaskDone(ctx, pick(open), true);
  }
  if (roll < 0.52) {
    const [name, topic, difficulty] = pick(PROBLEM_NAMES);
    return void A.logProblem(ctx, { name, topic, difficulty, platform: "LeetCode" });
  }
  if (roll < 0.7 && status.state !== "focus") {
    const subj = pick(GATE_SUBJECTS);
    return void A.setStatus(ctx, {
      state: "focus",
      tag: "GATE",
      label: `${subj.short}: ${pick(subj.topics).label}`,
      endsAt: now + 25 * 60000,
    });
  }
  if (roll < 0.82) {
    const subj = pick(GATE_SUBJECTS);
    const topic = pick(subj.topics);
    const prev = t.gate?.[DEMO_PARTNER_UID]?.syllabus?.[subj.id]?.[topic.id];
    if (!prev || prev.s < 2) return void A.setTopicStatus(ctx, subj.id, topic.id, (prev?.s || 0) + 1, prev);
  }
  if (roll < 0.9) {
    return void A.sendTaunt(ctx, Math.random() < 0.75 ? pick(TAUNTS) : pick(CHEERS));
  }
  const topic = pick(DSA_TOPICS);
  A.adjustTopic(ctx, topic.id, 1, Number(t.dsa?.[DEMO_PARTNER_UID]?.topics?.[topic.id]) || 0);
}

let running = null;

export function startDemoSim() {
  if (running) return running;
  ensureToday();
  A.heartbeat(ctx);
  const beat = setInterval(() => A.heartbeat(ctx), 60000);
  let timer;
  const loop = () => {
    timer = setTimeout(() => {
      try {
        act();
      } catch (e) {
        console.warn("[demo sim]", e);
      }
      loop();
    }, 35000 + Math.random() * 45000);
  };
  loop();
  running = () => {
    clearInterval(beat);
    clearTimeout(timer);
    running = null;
  };
  return running;
}
