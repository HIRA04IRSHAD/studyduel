import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Users, UserPlus, ArrowRight, LogOut, Swords } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/FeedbackContext";
import { Button, Input, Callout, Card } from "../components/ui";
import Splash from "../components/Splash";
import VerifyEmail from "./VerifyEmail";

export default function TeamSetup() {
  const { user, loading, teamId, needsVerification, username, createTeam, joinTeam, signOut } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [code, setCode] = useState(() => sessionStorage.getItem("sd_join_code") || "");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  if (loading) return <Splash />;
  if (!user) return <Navigate to="/login" replace state={{ from: "/team" }} />;
  if (needsVerification) return <VerifyEmail />;
  if (teamId) return <Navigate to="/" replace />;

  async function onCreate() {
    setBusy("create");
    setError("");
    try {
      const c = await createTeam();
      sessionStorage.removeItem("sd_join_code");
      toast({ title: `Team ${c} created`, description: "Share the code with your partner from the dashboard.", tone: "success", emoji: "🎉" });
      navigate("/");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }

  async function onJoin(e) {
    e?.preventDefault();
    setBusy("join");
    setError("");
    try {
      const c = await joinTeam(code);
      sessionStorage.removeItem("sd_join_code");
      toast({ title: `Joined team ${c}`, description: "Let the duel begin ⚔️", tone: "success", emoji: "🤝" });
      navigate("/");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="splash" style={{ padding: 24 }}>
      <div style={{ width: "100%", maxWidth: 760 }} className="animate-in">
        <div className="center mb-16">
          <div className="brand-mark" style={{ width: 48, height: 48, borderRadius: 14, margin: "0 auto 14px" }}>
            <Swords style={{ width: 24, height: 24 }} />
          </div>
          <h1 className="auth-title">Find your study partner</h1>
          <p className="muted mt-4">
            Hi <b className="text-you">@{username}</b> — create a team and share the code, or join your partner's team.
          </p>
        </div>

        {error && (
          <Callout tone="danger" className="mb-16">
            {error}
          </Callout>
        )}

        <div className="grid grid-2">
          <Card title="Start a new team" icon={UserPlus} sub="You'll get a 6-character code to share.">
            <div className="stack">
              <p className="small muted">
                Perfect if you're setting things up first. You can start tracking immediately — your partner can join any time.
              </p>
              <Button variant="primary" size="lg" block loading={busy === "create"} onClick={onCreate} iconRight={ArrowRight}>
                Create team
              </Button>
            </div>
          </Card>

          <Card title="Join your partner" icon={Users} sub="Ask them for their team code.">
            <form className="stack" onSubmit={onJoin}>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
                placeholder="ABC123"
                maxLength={6}
                aria-label="Team code"
                className="mono center"
                style={{ height: 52, fontSize: 24, letterSpacing: "0.4em", fontWeight: 700 }}
                autoFocus={!!code}
              />
              <Button type="submit" size="lg" block loading={busy === "join"} disabled={code.length !== 6}>
                Join team
              </Button>
            </form>
          </Card>
        </div>

        <p className="center xs faint mt-24 row" style={{ justifyContent: "center" }}>
          Signed in as {user.email} ·
          <button className="text-danger row gap-4" onClick={signOut}>
            <LogOut size={12} /> Sign out
          </button>
        </p>
      </div>
    </div>
  );
}
