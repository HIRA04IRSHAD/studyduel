// Small shared hooks.
import { useCallback, useEffect, useState } from "react";
import { useToast } from "../context/FeedbackContext";

/** Current timestamp, re-rendering every `ms` milliseconds (for live countdowns). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(iv);
  }, [ms]);
  return now;
}

/** useState persisted to localStorage under `key` (JSON). */
export function useLocalState(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? initial : JSON.parse(raw);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore quota */
    }
  }, [key, value]);
  return [value, setValue];
}

/** Returns copy(text, label?) → copies to the clipboard and shows a toast. */
export function useCopy() {
  const toast = useToast();
  return useCallback(
    async (text, label = "Copied to clipboard") => {
      try {
        await navigator.clipboard.writeText(text);
        toast({ title: label, tone: "success", emoji: "📋", duration: 2200 });
      } catch {
        toast({ title: "Couldn't copy", description: text, tone: "warn" });
      }
    },
    [toast]
  );
}

/**
 * Keyboard shortcut. Ignored while typing in inputs/textareas/selects.
 * useHotkey(" ", handler) / useHotkey("n", handler)
 */
export function useHotkey(key, handler, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e) => {
      const t = e.target;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === key.toLowerCase()) {
        e.preventDefault();
        handler(e);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [key, handler, enabled]);
}

/** Origin-aware invite link for a team code. */
export function inviteLink(teamId) {
  return `${window.location.origin}/join/${teamId}`;
}
