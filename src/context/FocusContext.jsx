// Global Pomodoro timer. Survives navigation and reloads (state in
// localStorage, timestamps not ticks), syncs across tabs, logs completed focus
// sessions (→ duel points) and broadcasts your status to your partner.
/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTeam } from "./TeamContext";
import { useToast } from "./FeedbackContext";
import * as A from "../lib/actions";
import { FOCUS_PRESETS } from "../lib/constants";
import { formatClock } from "../lib/dates";

const FocusContext = createContext(null);

const DEFAULT_STATE = {
  presetId: "classic",
  durations: { focus: 25, short: 5, long: 15 }, // minutes
  longEvery: 4,
  autoStart: false,
  sound: true,
  tag: "DSA",
  label: "",
  phase: "idle", // idle | focus | short | long
  running: false,
  endsAt: null, // ms timestamp while running
  remainingMs: null, // while paused
  phaseMs: 25 * 60000,
  phaseStartedAt: null,
  completedInSet: 0,
};

function chime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ac = new Ctx();
    [0, 0.18, 0.36].forEach((t, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "sine";
      o.frequency.value = [660, 880, 1046][i];
      g.gain.setValueAtTime(0.0001, ac.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ac.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.35);
      o.connect(g).connect(ac.destination);
      o.start(ac.currentTime + t);
      o.stop(ac.currentTime + t + 0.4);
    });
    setTimeout(() => ac.close(), 1200);
  } catch {
    /* audio unavailable */
  }
}

export function FocusProvider({ children }) {
  const { ctx, uid } = useTeam();
  const toast = useToast();
  const storageKey = `sd_focus_${uid}`;
  const [state, setState] = useState(() => {
    try {
      return { ...DEFAULT_STATE, ...(JSON.parse(localStorage.getItem(storageKey)) || {}) };
    } catch {
      return DEFAULT_STATE;
    }
  });
  const [now, setNow] = useState(Date.now());
  const stateRef = useRef(state);
  stateRef.current = state;

  // persist + cross-tab sync
  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(state));
  }, [state, storageKey]);
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== storageKey || !e.newValue) return;
      try {
        setState(JSON.parse(e.newValue));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [storageKey]);

  const durMs = useCallback((phase, s = stateRef.current) => (s.durations[phase] || 25) * 60000, []);

  const broadcast = useCallback(
    (s) => {
      if (!ctx?.teamId) return;
      if (s.running && s.phase === "focus") A.setStatus(ctx, { state: "focus", tag: s.tag, label: s.label, endsAt: s.endsAt });
      else if (s.running && s.phase !== "idle") A.setStatus(ctx, { state: "break", endsAt: s.endsAt });
      else A.setStatus(ctx, { state: "idle" });
    },
    [ctx]
  );

  const update = useCallback(
    (fn, { sync = false } = {}) => {
      setState((prev) => {
        const next = typeof fn === "function" ? fn(prev) : { ...prev, ...fn };
        if (sync) queueMicrotask(() => broadcast(next));
        return next;
      });
    },
    [broadcast]
  );

  /* -------------------------------------------------------------- actions */
  const start = useCallback(
    (phase = "focus") => {
      update(
        (s) => {
          const ms = durMs(phase, s);
          return { ...s, phase, running: true, phaseMs: ms, endsAt: Date.now() + ms, remainingMs: null, phaseStartedAt: Date.now() };
        },
        { sync: true }
      );
    },
    [update, durMs]
  );

  const pause = useCallback(() => {
    update((s) => (s.running ? { ...s, running: false, remainingMs: Math.max(0, s.endsAt - Date.now()), endsAt: null } : s), { sync: true });
  }, [update]);

  const resume = useCallback(() => {
    update(
      (s) =>
        !s.running && s.phase !== "idle"
          ? { ...s, running: true, endsAt: Date.now() + (s.remainingMs ?? s.phaseMs), remainingMs: null, phaseStartedAt: s.phaseStartedAt || Date.now() }
          : s,
      { sync: true }
    );
  }, [update]);

  const elapsedMinutes = (s) => {
    const remaining = s.running ? s.endsAt - Date.now() : s.remainingMs ?? s.phaseMs;
    return Math.max(0, (s.phaseMs - remaining) / 60000);
  };

  /** Stop and reset. If in a focus phase and save=true, log the minutes done so far. */
  const stop = useCallback(
    ({ save = true } = {}) => {
      const s = stateRef.current;
      if (s.phase === "focus" && save) {
        const m = Math.floor(elapsedMinutes(s));
        if (m >= 1) {
          A.logFocusSession(ctx, { minutes: m, tag: s.tag, label: s.label, start: s.phaseStartedAt || Date.now() - m * 60000 });
          toast({ title: `Saved ${m} min of focus`, tone: "success", emoji: "⏱️" });
        }
      }
      update((p) => ({ ...p, phase: "idle", running: false, endsAt: null, remainingMs: null, phaseMs: durMs("focus", p), phaseStartedAt: null }), { sync: true });
    },
    [ctx, update, durMs, toast]
  );

  const completePhase = useCallback(
    (s, { skipped = false } = {}) => {
      // Guard against two tabs completing the same phase.
      const lockKey = `sd_focus_done_${s.phase}_${s.phaseStartedAt || s.endsAt}`;
      if (!skipped && localStorage.getItem(lockKey)) return;
      if (!skipped) {
        localStorage.setItem(lockKey, "1");
        setTimeout(() => localStorage.removeItem(lockKey), 120000);
      }

      let completedInSet = s.completedInSet;
      let next = "focus";
      if (s.phase === "focus") {
        const minutes = skipped ? Math.floor(elapsedMinutes(s)) : Math.round(s.phaseMs / 60000);
        if (minutes >= 1) A.logFocusSession(ctx, { minutes, tag: s.tag, label: s.label, start: s.phaseStartedAt || Date.now() - minutes * 60000 });
        completedInSet = s.completedInSet + 1;
        next = completedInSet % s.longEvery === 0 ? "long" : "short";
        if (!skipped) {
          toast({ title: "Focus session complete!", description: `+${Math.round(minutes * 0.4)} duel points. Take a ${next === "long" ? "long" : "short"} break.`, tone: "success", emoji: "🎯" });
          if (s.sound) chime();
          if ("Notification" in window && Notification.permission === "granted" && document.hidden) {
            try {
              new Notification("Focus session complete 🎯", { body: `Time for a ${next} break.`, icon: "/favicon.svg" });
            } catch {
              /* ignore */
            }
          }
        }
      } else if (!skipped) {
        toast({ title: "Break's over", description: "Back to the grind 💪", tone: "you", emoji: "⏰" });
        if (s.sound) chime();
      }
      const ms = (s.durations[next] || 25) * 60000;
      const auto = s.autoStart;
      const nextState = {
        ...s,
        completedInSet,
        phase: next,
        running: auto,
        phaseMs: ms,
        endsAt: auto ? Date.now() + ms : null,
        remainingMs: auto ? null : ms,
        phaseStartedAt: auto ? Date.now() : null,
      };
      setState(nextState);
      broadcast(nextState);
    },
    [ctx, toast, broadcast]
  );

  const skip = useCallback(() => {
    const s = stateRef.current;
    if (s.phase === "idle") return;
    completePhase(s, { skipped: true });
  }, [completePhase]);

  /* ---------------------------------------------------------------- ticking */
  useEffect(() => {
    if (!state.running) return;
    const iv = setInterval(() => {
      const t = Date.now();
      setNow(t);
      const s = stateRef.current;
      if (s.running && s.endsAt && t >= s.endsAt) completePhase(s);
    }, 500);
    return () => clearInterval(iv);
  }, [state.running, completePhase]);

  // A session that ended while the tab was closed completes on load.
  useEffect(() => {
    const s = stateRef.current;
    if (s.running && s.endsAt && Date.now() >= s.endsAt) completePhase(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* -------------------------------------------------------------- settings */
  const setPreset = useCallback(
    (presetId) => {
      const p = FOCUS_PRESETS.find((x) => x.id === presetId);
      if (!p) return;
      update((s) => {
        const durations = { focus: p.focus, short: p.short, long: p.long };
        const idle = s.phase === "idle" || !s.running;
        return { ...s, presetId, durations, ...(idle && s.phase === "idle" ? { phaseMs: durations.focus * 60000 } : {}) };
      });
    },
    [update]
  );
  const setDurations = useCallback(
    (d) =>
      update((s) => {
        const durations = { ...s.durations, ...d };
        return { ...s, presetId: "custom", durations, ...(s.phase === "idle" ? { phaseMs: durations.focus * 60000 } : {}) };
      }),
    [update]
  );
  const setTag = useCallback((tag) => update({ tag }, { sync: stateRef.current.running }), [update]);
  const setLabel = useCallback((label) => update({ label }), [update]);
  const setAutoStart = useCallback((autoStart) => update({ autoStart }), [update]);
  const setSound = useCallback((sound) => update({ sound }), [update]);
  const setLongEvery = useCallback((longEvery) => update({ longEvery: Math.max(2, Number(longEvery) || 4) }), [update]);

  /* ---------------------------------------------------------------- derived */
  const remainingMs = state.running ? Math.max(0, state.endsAt - now) : state.phase === "idle" ? state.durations.focus * 60000 : state.remainingMs ?? state.phaseMs;
  const totalMs = state.phase === "idle" ? state.durations.focus * 60000 : state.phaseMs;
  const remainingSec = remainingMs / 1000;
  const progress = totalMs ? 1 - remainingMs / totalMs : 0;

  // Show the countdown in the tab title while running.
  useEffect(() => {
    const base = "StudyDuel";
    if (state.phase !== "idle" && state.running) {
      document.title = `${formatClock(remainingSec)} · ${state.phase === "focus" ? "Focus" : "Break"} — ${base}`;
    } else document.title = base;
  }, [remainingSec, state.phase, state.running]);

  const value = useMemo(
    () => ({
      ...state,
      remainingSec,
      totalSec: totalMs / 1000,
      progress,
      isActive: state.phase !== "idle",
      // A phase that is queued up (e.g. the break after a finished session) but not started yet.
      notStarted: state.phase !== "idle" && !state.running && (state.remainingMs ?? state.phaseMs) === state.phaseMs,
      start,
      pause,
      resume,
      stop,
      skip,
      setPreset,
      setDurations,
      setTag,
      setLabel,
      setAutoStart,
      setSound,
      setLongEvery,
      presets: FOCUS_PRESETS,
    }),
    [state, remainingSec, totalMs, progress, start, pause, resume, stop, skip, setPreset, setDurations, setTag, setLabel, setAutoStart, setSound, setLongEvery]
  );

  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>;
}

/**
 * useFocus() → {
 *   phase: "idle"|"focus"|"short"|"long", running, isActive, notStarted, remainingSec, totalSec, progress (0..1),
 *   tag, label, presetId, durations:{focus,short,long}, longEvery, completedInSet, autoStart, sound,
 *   start(phase="focus"), pause(), resume(), stop({save}), skip(),
 *   setPreset(id), setDurations({focus,short,long}), setTag, setLabel, setAutoStart, setSound, setLongEvery, presets
 * }
 */
export function useFocus() {
  return useContext(FocusContext);
}
