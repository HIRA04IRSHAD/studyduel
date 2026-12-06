import { useState } from "react";
import { MailCheck, RefreshCw, LogOut } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/FeedbackContext";
import { Button, Callout } from "../components/ui";

export default function VerifyEmail() {
  const { user, resendVerification, refreshUser, signOut } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function check() {
    setBusy("check");
    setError("");
    try {
      const u = await refreshUser();
      if (!u?.emailVerified) setError("Not verified yet — open the link in the email we sent, then try again.");
      else toast({ title: "Email verified!", tone: "success", emoji: "✅" });
    } finally {
      setBusy("");
    }
  }

  async function resend() {
    setBusy("resend");
    setError("");
    try {
      await resendVerification();
      toast({ title: "Verification email sent", description: user?.email, tone: "success", emoji: "📬" });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="splash" style={{ padding: 24 }}>
      <div className="card roomy auth-card center">
        <div className="empty-icon" style={{ margin: "0 auto 12px", width: 56, height: 56, color: "var(--you)" }}>
          <MailCheck size={26} />
        </div>
        <h2 className="auth-title">Verify your email</h2>
        <p className="muted mt-8">
          We sent a link to <b>{user?.email}</b>. Click it to activate your account, then come back here.
        </p>
        {error && (
          <Callout tone="warn" className="mt-16" >
            {error}
          </Callout>
        )}
        <div className="stack mt-24">
          <Button variant="primary" size="lg" block icon={RefreshCw} loading={busy === "check"} onClick={check}>
            I've verified — continue
          </Button>
          <Button block loading={busy === "resend"} onClick={resend}>
            Resend email
          </Button>
          <Button variant="ghost" block icon={LogOut} onClick={signOut}>
            Use a different account
          </Button>
        </div>
      </div>
    </div>
  );
}
