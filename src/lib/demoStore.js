// In-browser stand-in for the Firebase Realtime Database used by demo mode.
// A JSON tree kept in memory, persisted to localStorage, with path listeners
// that fire just like `onValue` (immediately, then on every change under or
// above the listened path). Changes made in another tab are picked up too.

import { buildDemoSeed } from "./demoSeed";
export { DEMO_USER, DEMO_PARTNER_UID, DEMO_TEAM } from "./demoIds";

const STORAGE_KEY = "sd_demo_db_v1";

class Inc {
  constructor(n) {
    this.n = n;
  }
}

const segs = (path) => String(path).split("/").filter(Boolean);
const clone = (v) => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)));

/** Firebase semantics: nulls are deletions and empty objects don't exist. */
function clean(v) {
  if (v === null || v === undefined) return undefined;
  if (Array.isArray(v)) {
    const out = v.map(clean);
    return out.some((x) => x !== undefined) ? out.map((x) => (x === undefined ? null : x)) : undefined;
  }
  if (typeof v === "object") {
    const out = {};
    for (const [k, val] of Object.entries(v)) {
      const c = clean(val);
      if (c !== undefined) out[k] = c;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return v;
}

let tree = null;
let saveTimer = null;
const listeners = new Map(); // pathString -> Set<cb>
let pending = new Set();
let flushScheduled = false;
let counter = 0;

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* corrupted — reseed */
  }
  return null;
}

function root() {
  if (!tree) {
    tree = load();
    if (!tree) {
      tree = buildDemoSeed();
      persistNow();
    }
  }
  return tree;
}

function persistNow() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tree));
  } catch (e) {
    console.warn("[demo] could not persist", e);
  }
}

function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistNow, 250);
}

function getAt(parts) {
  let node = root();
  for (const p of parts) {
    if (node == null || typeof node !== "object") return null;
    node = node[p];
  }
  return node === undefined ? null : node;
}

function setAt(parts, value) {
  const v = clean(value);
  if (!parts.length) {
    tree = v || {};
    return;
  }
  let node = root();
  const stack = [];
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (node[p] == null || typeof node[p] !== "object") {
      if (v === undefined) return; // deleting something that doesn't exist
      node[p] = {};
    }
    stack.push([node, p]);
    node = node[p];
  }
  const last = parts[parts.length - 1];
  if (v === undefined) delete node[last];
  else node[last] = v;
  // prune empty parents
  for (let i = stack.length - 1; i >= 0; i--) {
    const [parent, key] = stack[i];
    const child = parent[key];
    if (child && typeof child === "object" && Object.keys(child).length === 0) delete parent[key];
    else break;
  }
}

function isPrefix(a, b) {
  if (a.length > b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function markChanged(parts) {
  for (const key of listeners.keys()) {
    const lp = segs(key);
    if (isPrefix(lp, parts) || isPrefix(parts, lp)) pending.add(key);
  }
  if (!flushScheduled) {
    flushScheduled = true;
    queueMicrotask(flush);
  }
}

function flush() {
  flushScheduled = false;
  const keys = pending;
  pending = new Set();
  for (const key of keys) {
    const set = listeners.get(key);
    if (!set) continue;
    const val = getAt(segs(key));
    for (const cb of [...set]) {
      try {
        cb(clone(val));
      } catch (e) {
        console.error("[demo] listener error", e);
      }
    }
  }
}

function notifyAll() {
  for (const key of listeners.keys()) pending.add(key);
  if (!flushScheduled) {
    flushScheduled = true;
    queueMicrotask(flush);
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    try {
      tree = JSON.parse(e.newValue);
      notifyAll();
    } catch {
      /* ignore */
    }
  });
}

export const demoStore = {
  listen(path, cb) {
    const key = segs(path).join("/");
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key).add(cb);
    queueMicrotask(() => {
      if (listeners.get(key)?.has(cb)) cb(clone(getAt(segs(key))));
    });
    return () => {
      const set = listeners.get(key);
      if (!set) return;
      set.delete(cb);
      if (!set.size) listeners.delete(key);
    };
  },
  get(path) {
    return clone(getAt(segs(path)));
  },
  set(path, value) {
    const parts = segs(path);
    setAt(parts, clone(value));
    persist();
    markChanged(parts);
  },
  update(updates) {
    for (const [path, value] of Object.entries(updates)) {
      const parts = segs(path);
      if (value instanceof Inc) {
        const cur = Number(getAt(parts)) || 0;
        setAt(parts, cur + value.n);
      } else {
        setAt(parts, clone(value));
      }
      markChanged(parts);
    }
    persist();
  },
  push(path, value) {
    const key = this.newKey();
    if (value !== undefined) this.set(`${path}/${key}`, value);
    return key;
  },
  newKey() {
    counter = (counter + 1) % 1296;
    return (
      "-" +
      Date.now().toString(36) +
      counter.toString(36).padStart(2, "0") +
      Math.random().toString(36).slice(2, 7)
    );
  },
  inc(n) {
    return new Inc(n);
  },
  /** Wipe and regenerate demo data. */
  reset() {
    tree = buildDemoSeed();
    persistNow();
    notifyAll();
  },
};
