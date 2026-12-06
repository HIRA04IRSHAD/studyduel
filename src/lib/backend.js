// Unified data + auth API.
//
// Two interchangeable implementations:
//   • "live"  — Firebase Auth + Realtime Database (production)
//   • "demo"  — an in-browser JSON tree persisted to localStorage, pre-seeded
//               with a simulated partner. Lets anyone try the app with no
//               account, and works even when no .env is present.
//
// Every page/action goes through `db` and `authApi` below, never through the
// Firebase SDK directly, so both modes behave identically.

import { auth as fbAuth, db as fbDb, firebaseConfigured } from "../firebase";
import {
  ref,
  onValue,
  get as fbGet,
  set as fbSet,
  update as fbUpdate,
  push as fbPush,
  remove as fbRemove,
  increment as fbIncrement,
  onDisconnect,
} from "firebase/database";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut as fbSignOut,
  reload,
} from "firebase/auth";
import { demoStore, DEMO_USER } from "./demoStore";

const MODE_KEY = "sd_mode";

export const liveAvailable = firebaseConfigured;
export const mode =
  localStorage.getItem(MODE_KEY) === "demo" || !firebaseConfigured ? "demo" : "live";
/** True only when the user explicitly opted into demo mode. */
export const demoActive = localStorage.getItem(MODE_KEY) === "demo";
export const isDemo = mode === "demo";

export function enterDemo() {
  localStorage.setItem(MODE_KEY, "demo");
  window.location.assign("/");
}

export function exitDemo() {
  localStorage.removeItem(MODE_KEY);
  window.location.assign("/login");
}

/* ===================================================================== DB */

const liveDb = {
  listen(path, cb, onError) {
    return onValue(
      ref(fbDb, path),
      (snap) => cb(snap.val()),
      (err) => {
        console.error("[db] listen failed", path, err);
        onError?.(err);
      }
    );
  },
  async get(path) {
    const snap = await fbGet(ref(fbDb, path));
    return snap.val();
  },
  set(path, value) {
    return fbSet(ref(fbDb, path), value);
  },
  /** Multi-path update: { "abs/path": value | null | inc(n) } */
  update(updates) {
    return fbUpdate(ref(fbDb), updates);
  },
  push(path, value) {
    const r = fbPush(ref(fbDb, path));
    if (value !== undefined) fbSet(r, value).catch((e) => console.error("[db] push failed", e));
    return r.key;
  },
  newKey(path = "keys") {
    return fbPush(ref(fbDb, path)).key;
  },
  remove(path) {
    return fbRemove(ref(fbDb, path));
  },
  increment(path, n = 1) {
    return fbSet(ref(fbDb, path), fbIncrement(n));
  },
  /** Sentinel usable inside update() values. */
  inc(n = 1) {
    return fbIncrement(n);
  },
  onDisconnectSet(path, value) {
    try {
      onDisconnect(ref(fbDb, path)).set(value);
    } catch (e) {
      console.warn("[db] onDisconnect failed", e);
    }
  },
};

const demoDb = {
  listen: (path, cb) => demoStore.listen(path, cb),
  get: async (path) => demoStore.get(path),
  set: async (path, value) => demoStore.set(path, value),
  update: async (updates) => demoStore.update(updates),
  push: (path, value) => demoStore.push(path, value),
  newKey: () => demoStore.newKey(),
  remove: async (path) => demoStore.set(path, null),
  increment: async (path, n = 1) => demoStore.update({ [path]: demoStore.inc(n) }),
  inc: (n = 1) => demoStore.inc(n),
  onDisconnectSet: () => {},
};

export const db = isDemo ? demoDb : liveDb;

/* =================================================================== AUTH */

function plainUser(u) {
  if (!u) return null;
  return { uid: u.uid, email: u.email, emailVerified: u.emailVerified };
}

const liveAuth = {
  onChange(cb) {
    return onAuthStateChanged(fbAuth, (u) => cb(plainUser(u)));
  },
  async signIn(email, password) {
    const cred = await signInWithEmailAndPassword(fbAuth, email, password);
    return plainUser(cred.user);
  },
  async signUp(email, password) {
    const cred = await createUserWithEmailAndPassword(fbAuth, email, password);
    return plainUser(cred.user);
  },
  async sendVerification() {
    if (fbAuth.currentUser) await sendEmailVerification(fbAuth.currentUser);
  },
  resetPassword(email) {
    return sendPasswordResetEmail(fbAuth, email);
  },
  /** Re-fetch the user (e.g. after they verified their email). */
  async refresh() {
    if (!fbAuth.currentUser) return null;
    await reload(fbAuth.currentUser);
    return plainUser(fbAuth.currentUser);
  },
  signOut() {
    return fbSignOut(fbAuth);
  },
};

const demoAuth = {
  onChange(cb) {
    // Demo user is always signed in when demo mode is active.
    const t = setTimeout(() => cb(demoActive ? { ...DEMO_USER } : null), 0);
    return () => clearTimeout(t);
  },
  async signIn() {
    throw new Error("Demo mode — sign-in is disabled. Exit the demo to use your account.");
  },
  async signUp() {
    throw new Error("Demo mode — sign-up is disabled. Exit the demo to create an account.");
  },
  async sendVerification() {},
  async resetPassword() {},
  async refresh() {
    return { ...DEMO_USER };
  },
  async signOut() {
    exitDemo();
  },
};

export const authApi = isDemo ? demoAuth : liveAuth;

/** Turn Firebase auth error codes into friendly sentences. */
export function friendlyAuthError(err) {
  const code = err?.code || "";
  const map = {
    "auth/invalid-credential": "Wrong email or password.",
    "auth/wrong-password": "Wrong email or password.",
    "auth/user-not-found": "No account found with that email.",
    "auth/invalid-email": "That email address looks invalid.",
    "auth/email-already-in-use": "An account with this email already exists — try logging in.",
    "auth/weak-password": "Password should be at least 6 characters.",
    "auth/too-many-requests": "Too many attempts. Please wait a minute and try again.",
    "auth/network-request-failed": "Network error — check your connection.",
    "auth/missing-email": "Enter your email first.",
  };
  return map[code] || err?.message?.replace("Firebase: ", "") || "Something went wrong.";
}
