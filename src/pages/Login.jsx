import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Mail, Lock, User, Eye, EyeOff, Swords, Flame, Timer, Trophy, Sparkles, ArrowRight } from "lucide-react";
import { useAuth, USERNAME_RE } from "../context/AuthContext";
import { useToast } from "../context/FeedbackContext";
import { Button, Input, Field, Callout, Avatar, DualBar } from "../components/ui";

function Hero() {
  return (
    <div className="auth-hero">
      <div className="row gap-12">
        <div className="brand-mark">
          <Swords />
        </div>
        <div className="brand-name">
          Study<span>Duel</span>
        </div>
      </div>

      <div className="stack loose" style={{ maxWidth: 480 }}>
        <h1 className="display" style={{ fontSize: 44, lineHeight: 1.05, fontWeight: 700 }}>
          Study together.
          <br />
          <span className="text-you">Compete</span> <span className="text-partner">daily.</span>
        </h1>
        <p className="muted" style={{ fontSize: 16 }}>
          A head-to-head study tracker for two. Plan your day, log DSA problems and GATE syllabus, run focus sessions — and win the daily
          duel against your study partner.
        </p>

        <div className="card" style={{ background: "var(--surface-glass)" }}>
          <div className="row between mb-12">
            <span className="section-label">Today's duel</span>
            <span className="xs faint">live</span>
          </div>
          <div className="row between">
            <div className="row">
              <Avatar user={{ name: "Rahul", emoji: "🦁" }} />
              <div>
                <div className="bold">Rahul</div>
                <div className="xs faint">7 tasks · 3 problems</div>
              </div>
            </div>
            <div className="display num text-you" style={{ fontSize: 28, fontWeight: 700 }}>
              145
            </div>
          </div>
          <DualBar me={145} partner={110} className="mt-12 mb-12" />
          <div className="row between">
            <div className="row">
              <Avatar user={{ name: "Aryan", emoji: "🐺" }} partner />
              <div>
                <div className="bold">Aryan</div>
                <div className="xs faint">5 tasks · 2 problems</div>
              </div>
            </div>
            <div className="display num text-partner" style={{ fontSize: 28, fontWeight: 700 }}>
              110
            </div>
          </div>
        </div>

        <div className="grid grid-2" style={{ gap: 10 }}>
          {[
            [Flame, "Streaks & heatmaps"],
            [Timer, "Shared focus timer"],
            [Trophy, "Challenges & badges"],
            [Sparkles, "GATE syllabus + DSA log"],
          ].map(([Icon, label]) => (
            <div key={label} className="row small muted">
              <Icon size={16} className="text-you" /> {label}
            </div>
          ))}
        </div>
      </div>

      <p className="xs faint">Built for GATE + DSA prep partners.</p>
    </div>
  );
}

export default function Login() {
  const { user, loading, signIn, signUp, resetPassword, liveAvailable, enterDemo, isDemo } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState("login"); // login | signup | forgot
  const [form, setForm] = useState({ username: "", email: "", password: "" });
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  if (!loading && user) return <Navigate to={location.state?.from || "/"} replace />;

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const switchMode = (m) => {
    setMode(m);
    setError("");
    setInfo("");
  };

  async function onSubmit(e) {
    e.preventDefault();
    setError("");
    setInfo("");
    if (!liveAvailable) {
      setError("This build has no Firebase config — try the demo instead.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signup") {
        if (!USERNAME_RE.test(form.username.trim())) throw new Error("Username must be 3–20 characters: letters, numbers or _");
        if (form.password.length < 6) throw new Error("Password should be at least 6 characters.");
        await signUp(form);
        toast({ title: "Account created!", description: "We sent a verification link to your email.", tone: "success", emoji: "📬" });
        navigate("/");
      } else if (mode === "forgot") {
        await resetPassword(form.email);
        setInfo("If an account exists for that email, a reset link is on its way. Check your inbox (and spam).");
      } else {
        await signIn(form.email, form.password);
        navigate(location.state?.from || "/");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "signup" ? "Create your account" : mode === "forgot" ? "Reset your password" : "Welcome back";
  const sub =
    mode === "signup"
      ? "Pick a username your partner will recognise."
      : mode === "forgot"
      ? "We'll email you a link to set a new password."
      : "Log in to continue your duel.";

  return (
    <div className="auth-wrap">
      <Hero />
      <div className="auth-panel">
        <div className="auth-card">
          <div className="row gap-12 mb-16 only-mobile">
            <div className="brand-mark">
              <Swords />
            </div>
            <div className="brand-name">
              Study<span>Duel</span>
            </div>
          </div>
          <h2 className="auth-title">{title}</h2>
          <p className="muted mt-4 mb-16">{sub}</p>

          {!liveAvailable && (
            <Callout tone="warn" className="mb-16">
              Firebase isn't configured for this build (no <code>.env</code>), so accounts are disabled. You can still explore everything in the
              demo.
            </Callout>
          )}
          {isDemo && liveAvailable && (
            <Callout className="mb-16">You're in demo mode. Log in below to switch to your real account.</Callout>
          )}
          {error && (
            <Callout tone="danger" className="mb-16">
              {error}
            </Callout>
          )}
          {info && (
            <Callout tone="success" className="mb-16">
              {info}
            </Callout>
          )}

          <form className="stack" onSubmit={onSubmit} noValidate>
            {mode === "signup" && (
              <Field label="Username" hint="3–20 characters · letters, numbers, underscore">
                <Input icon={User} value={form.username} onChange={set("username")} placeholder="e.g. rahul_gate" autoComplete="username" required />
              </Field>
            )}
            <Field label="Email">
              <Input icon={Mail} type="email" value={form.email} onChange={set("email")} placeholder="you@example.com" autoComplete="email" required />
            </Field>
            {mode !== "forgot" && (
              <Field label="Password">
                <Input
                  icon={Lock}
                  type={showPw ? "text" : "password"}
                  value={form.password}
                  onChange={set("password")}
                  placeholder={mode === "signup" ? "At least 6 characters" : "Your password"}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  required
                  suffix={
                    <button type="button" className="icon-btn sm" aria-label={showPw ? "Hide password" : "Show password"} onClick={() => setShowPw((s) => !s)}>
                      {showPw ? <EyeOff /> : <Eye />}
                    </button>
                  }
                />
              </Field>
            )}
            {mode === "login" && (
              <button type="button" className="xs muted right" style={{ marginTop: -4 }} onClick={() => switchMode("forgot")}>
                Forgot password?
              </button>
            )}
            <Button type="submit" variant="primary" size="lg" block loading={busy} iconRight={ArrowRight}>
              {mode === "signup" ? "Create account" : mode === "forgot" ? "Send reset link" : "Log in"}
            </Button>
          </form>

          <p className="small muted center mt-16">
            {mode === "login" ? (
              <>
                New here?{" "}
                <button className="text-you bold" onClick={() => switchMode("signup")}>
                  Create an account
                </button>
              </>
            ) : (
              <>
                {mode === "signup" ? "Already have an account? " : "Remembered it? "}
                <button className="text-you bold" onClick={() => switchMode("login")}>
                  Log in
                </button>
              </>
            )}
          </p>

          <div className="divider-text">or</div>
          <Button block variant="secondary" icon={Sparkles} onClick={enterDemo}>
            Explore the live demo
          </Button>
          <p className="xs faint center mt-8">No account needed — you'll duel a simulated partner. Data stays in your browser.</p>
        </div>
      </div>
    </div>
  );
}
