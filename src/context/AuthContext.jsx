/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { authApi, db, mode, isDemo, liveAvailable, enterDemo, exitDemo, friendlyAuthError } from "../lib/backend";
import { P } from "../lib/paths";
import { DEFAULT_GOALS } from "../lib/constants";

const AuthContext = createContext(null);

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no O/0/I/1 confusion
function generateCode() {
  return Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
}

export const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = still resolving
  const [account, setAccount] = useState(null); // users/{uid}
  const [accountUid, setAccountUid] = useState(null);

  useEffect(() => authApi.onChange((u) => setUser(u)), []);

  useEffect(() => {
    if (!user?.uid) return;
    return db.listen(P.user(user.uid), (v) => {
      setAccount(v || {});
      setAccountUid(user.uid);
    });
  }, [user?.uid]);

  const accountReady = !user || accountUid === user.uid;
  const loading = user === undefined || !accountReady;
  const teamId = user && accountReady ? account?.teamId || null : null;
  const username = (user && accountReady && account?.username) || user?.email?.split("@")[0] || "";
  const needsVerification = mode === "live" && !!user && !user.emailVerified;

  /* ------------------------------------------------------------ auth */
  const signIn = useCallback(async (email, password) => {
    try {
      return await authApi.signIn(email.trim(), password);
    } catch (e) {
      throw new Error(friendlyAuthError(e));
    }
  }, []);

  const signUp = useCallback(async ({ username: name, email, password }) => {
    const uname = String(name || "").trim();
    if (!USERNAME_RE.test(uname)) throw new Error("Username must be 3–20 characters: letters, numbers or _");
    const taken = await db.get(P.username(uname));
    if (taken) throw new Error("That username is taken — try another.");
    let u;
    try {
      u = await authApi.signUp(email.trim(), password);
    } catch (e) {
      throw new Error(friendlyAuthError(e));
    }
    await db.update({
      [P.username(uname)]: u.uid,
      [`${P.user(u.uid)}/username`]: uname,
      [`${P.user(u.uid)}/email`]: email.trim(),
    });
    try {
      await authApi.sendVerification();
    } catch (e) {
      console.warn("verification email failed", e);
    }
    return u;
  }, []);

  const signOut = useCallback(() => authApi.signOut(), []);

  const resendVerification = useCallback(async () => {
    try {
      await authApi.sendVerification();
    } catch (e) {
      throw new Error(friendlyAuthError(e));
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const u = await authApi.refresh();
    if (u) setUser(u);
    return u;
  }, []);

  const resetPassword = useCallback(async (email) => {
    try {
      await authApi.resetPassword(email.trim());
    } catch (e) {
      throw new Error(friendlyAuthError(e));
    }
  }, []);

  /* ------------------------------------------------------------ teams */
  const membershipWrites = useCallback(
    (code) => ({
      [P.member(code, user.uid)]: user.email || "",
      [`${P.profile(code, user.uid)}/username`]: username,
      [`${P.profile(code, user.uid)}/joinedAt`]: Date.now(),
      [`${P.profile(code, user.uid)}/goals`]: DEFAULT_GOALS,
      [`${P.user(user.uid)}/teamId`]: code,
    }),
    [user, username]
  );

  const createTeam = useCallback(async () => {
    let code = generateCode();
    for (let i = 0; i < 6; i++) {
      const exists = await db.get(P.members(code));
      if (!exists) break;
      code = generateCode();
    }
    await db.update(membershipWrites(code));
    return code;
  }, [membershipWrites]);

  const joinTeam = useCallback(
    async (raw) => {
      const code = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (code.length !== 6) throw new Error("Team codes are 6 characters long.");
      const members = await db.get(P.members(code));
      if (!members) throw new Error("No team found with that code — double-check it with your partner.");
      const ids = Object.keys(members);
      if (!ids.includes(user.uid) && ids.length >= 2) throw new Error("That team already has two members.");
      const updates = membershipWrites(code);
      // Don't reset an existing profile when re-joining.
      const existing = await db.get(P.profile(code, user.uid));
      if (existing?.goals) delete updates[`${P.profile(code, user.uid)}/goals`];
      if (existing?.joinedAt) delete updates[`${P.profile(code, user.uid)}/joinedAt`];
      await db.update(updates);
      return code;
    },
    [membershipWrites, user]
  );

  const leaveTeam = useCallback(async () => {
    if (!teamId) return;
    await db.update({
      [P.member(teamId, user.uid)]: null,
      [`${P.user(user.uid)}/teamId`]: null,
    });
  }, [teamId, user]);

  const value = useMemo(
    () => ({
      mode,
      isDemo,
      liveAvailable,
      user,
      loading,
      account,
      username,
      teamId,
      needsVerification,
      signIn,
      signUp,
      signOut,
      resendVerification,
      refreshUser,
      resetPassword,
      createTeam,
      joinTeam,
      leaveTeam,
      enterDemo,
      exitDemo,
    }),
    [user, loading, account, username, teamId, needsVerification, signIn, signUp, signOut, resendVerification, refreshUser, resetPassword, createTeam, joinTeam, leaveTeam]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
