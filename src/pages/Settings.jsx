// Settings — profile, goals, appearance, notifications, team & exams, data and account.
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  User,
  Target,
  Palette,
  Bell,
  BellOff,
  Users,
  Download,
  LogOut,
  Info,
  Moon,
  Sun,
  Copy,
  Share2,
  Link2,
  CalendarClock,
  Trash2,
  KeyRound,
  Volume2,
  Repeat,
  Database,
  RotateCcw,
  DoorOpen,
  Mail,
  AtSign,
  Check,
  Timer,
  Flame,
  Trophy,
  Plus,
  Save,
  UserPlus,
  Hourglass,
  ShieldAlert,
  ListChecks,
  Code2,
  Swords,
  Gamepad2,
} from "lucide-react";
import { useTeam, notificationsEnabled, setNotificationsEnabled } from "../context/TeamContext";
import { useAuth } from "../context/AuthContext";
import { useFocus } from "../context/FocusContext";
import { useToast, useConfirm, useTheme } from "../context/FeedbackContext";
import { updateProfile, updateGoals, addExam, removeExam } from "../lib/actions";
import { AVATAR_EMOJIS, POINTS, DEFAULT_GOALS } from "../lib/constants";
import { dayKey, todayKey, formatDay, formatMinutes } from "../lib/dates";
import { useCopy, useNow, inviteLink } from "../lib/hooks";
import { demoStore } from "../lib/demoStore";
import {
  Avatar,
  Button,
  Callout,
  Card,
  EmptyState,
  Field,
  IconButton,
  Input,
  PageHeader,
  ProgressBar,
  Segmented,
  Switch,
  cx,
} from "../components/ui";
import "./Settings.css";

const APP_VERSION = "2.0";
const NAME_MAX = 24;

/* ---------------------------------------------------------------- helpers */

function dateOf(ts) {
  if (!ts) return null;
  return formatDay(dayKey(new Date(ts)), { day: "numeric", month: "short", year: "numeric" });
}

function daysLeftLabel(n) {
  if (n == null) return "";
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n < 0) return `${-n}d ago`;
  return `${n} days`;
}

function notifySupport() {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission; // "default" | "granted" | "denied"
}

/** One labelled row inside a settings card: text on the left, control on the right. */
function SettingRow({ icon: Icon, title, desc, children, stacked }) {
  return (
    <div className={cx("set-row", stacked && "stacked")}>
      <div className="set-row-text">
        <div className="set-row-title">
          {Icon && <Icon size={15} />}
          {title}
        </div>
        {desc && <div className="set-row-desc">{desc}</div>}
      </div>
      <div className="set-row-control">{children}</div>
    </div>
  );
}

/* ================================================================ profile */

function ProfileCard({ me, meSum, email, ctx }) {
  const toast = useToast();
  const [name, setName] = useState(null); // null = untouched (show stored value)
  const [saving, setSaving] = useState(false);
  const stored = me.profile?.displayName || "";
  const value = name ?? stored;
  const dirty = name !== null && name.trim() !== stored;
  const preview = { ...me, name: value.trim() || me.username };

  async function saveName(e) {
    e?.preventDefault();
    if (!dirty || saving) return;
    setSaving(true);
    try {
      await updateProfile(ctx, { displayName: value.trim().slice(0, NAME_MAX) });
      setName(null);
      toast({
        title: value.trim() ? "Display name updated" : "Using your username again",
        description: value.trim() ? `You'll show up as “${value.trim()}”.` : `You'll show up as @${me.username}.`,
        tone: "success",
        emoji: "✏️",
        duration: 2600,
      });
    } catch (err) {
      toast({ title: "Couldn't save your name", description: err?.message || "Please try again.", tone: "danger" });
    } finally {
      setSaving(false);
    }
  }

  async function pickEmoji(emoji) {
    if (emoji === (me.emoji || "")) return;
    try {
      await updateProfile(ctx, { emoji });
      toast({ title: emoji ? `Avatar set to ${emoji}` : "Avatar set to your initials", tone: "success", duration: 2000 });
    } catch (err) {
      toast({ title: "Couldn't update avatar", description: err?.message || "Please try again.", tone: "danger" });
    }
  }

  const joined = dateOf(me.joinedAt);

  return (
    <Card title="Profile" icon={User} sub="How your partner sees you across StudyDuel" className="set-card">
      <div className="set-hero">
        <Avatar user={preview} size="xl" className="set-hero-avatar" />
        <div className="set-hero-text">
          <div className="set-hero-name truncate">{preview.name}</div>
          <div className="set-hero-handle">@{me.username}</div>
          <div className="set-hero-chips">
            <span className="set-chip">
              <Flame size={13} />
              <b className="num">{meSum?.streak?.current || 0}</b> day streak
            </span>
            <span className="set-chip">
              <Trophy size={13} />
              <b className="num">{(meSum?.totals?.points || 0).toLocaleString("en-IN")}</b> pts
            </span>
            {joined && <span className="set-chip faint-chip">Since {joined}</span>}
          </div>
        </div>
      </div>

      <form className="set-inline-form" onSubmit={saveName}>
        <Field label="Display name" hint={`Leave empty to use @${me.username}. Max ${NAME_MAX} characters.`}>
          {(id) => (
            <Input
              id={id}
              value={value}
              maxLength={NAME_MAX}
              placeholder={me.username}
              autoComplete="nickname"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setName(null);
              }}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" icon={Save} loading={saving} disabled={!dirty}>
          Save
        </Button>
      </form>

      <div className="set-subhead">
        <span className="section-label">Avatar</span>
        <button type="button" className={cx("set-initials", !me.emoji && "active")} onClick={() => pickEmoji("")} aria-pressed={!me.emoji}>
          <Avatar user={{ name: preview.name }} size="xs" />
          Use initials
        </button>
      </div>
      <div className="set-emoji-grid" role="group" aria-label="Choose an emoji avatar">
        {AVATAR_EMOJIS.map((e) => (
          <button
            key={e}
            type="button"
            className={cx("set-emoji", me.emoji === e && "active")}
            aria-label={`Use ${e} as avatar`}
            aria-pressed={me.emoji === e}
            onClick={() => pickEmoji(e)}
          >
            {e}
          </button>
        ))}
      </div>

      <div className="set-readonly">
        <div className="set-readonly-item">
          <AtSign size={14} />
          <span className="faint">Username</span>
          <span className="mono truncate">{me.username}</span>
        </div>
        <div className="set-readonly-item">
          <Mail size={14} />
          <span className="faint">Email</span>
          <span className="truncate">{email || "—"}</span>
        </div>
      </div>
    </Card>
  );
}

/* ================================================================== goals */

const GOAL_FIELDS = [
  { key: "dailyTasks", label: "Daily tasks", unit: "tasks / day", icon: ListChecks, min: 1, max: 50, step: 1 },
  { key: "dailyFocus", label: "Daily focus", unit: "min / day", icon: Timer, min: 5, max: 960, step: 5 },
  { key: "weeklyLC", label: "Weekly DSA problems", unit: "problems / week", icon: Code2, min: 1, max: 300, step: 1 },
];

function GoalsCard({ me, meSum, partner, ctx }) {
  const toast = useToast();
  const [draft, setDraft] = useState(null); // null = show saved goals
  const [saving, setSaving] = useState(false);
  const values = draft || me.goals;

  const progress = {
    dailyTasks: { now: meSum?.today?.tasksDone || 0, pct: meSum?.goalProgress?.tasks || 0, fmt: (v) => v, when: "today" },
    dailyFocus: { now: meSum?.today?.focus || 0, pct: meSum?.goalProgress?.focus || 0, fmt: formatMinutes, when: "today" },
    weeklyLC: { now: meSum?.week?.lc || 0, pct: meSum?.goalProgress?.lc || 0, fmt: (v) => v, when: "this week" },
  };

  const invalid = GOAL_FIELDS.find((f) => {
    const n = Number(values[f.key]);
    return !Number.isFinite(n) || n < f.min || n > f.max;
  });
  const dirty = !!draft && GOAL_FIELDS.some((f) => Number(draft[f.key]) !== Number(me.goals[f.key]));

  async function save(e) {
    e?.preventDefault();
    if (!dirty || saving) return;
    if (invalid) {
      toast({ title: `Check “${invalid.label}”`, description: `Use a number between ${invalid.min} and ${invalid.max}.`, tone: "warn" });
      return;
    }
    setSaving(true);
    try {
      await updateGoals(ctx, {
        dailyTasks: Math.round(Number(values.dailyTasks)),
        dailyFocus: Math.round(Number(values.dailyFocus)),
        weeklyLC: Math.round(Number(values.weeklyLC)),
      });
      setDraft(null);
      toast({ title: "Goals updated", description: "Your rings and progress bars use the new targets.", tone: "success", emoji: "🎯" });
    } catch (err) {
      toast({ title: "Couldn't save goals", description: err?.message || "Please try again.", tone: "danger" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card
      title="Goals"
      icon={Target}
      sub="Targets that drive your daily rings"
      className="set-card"
      actions={
        <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => setDraft({ ...DEFAULT_GOALS })} title="Fill in the recommended defaults">
          Defaults
        </Button>
      }
    >
      <form onSubmit={save} className="stack gap-16">
        {GOAL_FIELDS.map((f) => {
          const p = progress[f.key];
          const v = values[f.key];
          const bad = invalid?.key === f.key && draft;
          return (
            <div key={f.key} className="set-goal">
              <Field label={f.label} error={bad ? `Between ${f.min} and ${f.max}` : undefined}>
                {(id) => (
                  <Input
                    id={id}
                    type="number"
                    inputMode="numeric"
                    min={f.min}
                    max={f.max}
                    step={f.step}
                    icon={f.icon}
                    suffix={<span className="xs faint">{f.unit}</span>}
                    value={v ?? ""}
                    invalid={!!bad}
                    onChange={(e) => setDraft({ ...values, [f.key]: e.target.value })}
                  />
                )}
              </Field>
              <div className="set-goal-progress">
                <ProgressBar value={p.pct} thin />
                <span className="xs faint">
                  <b className="text-you num">{p.fmt(p.now)}</b> {p.when}
                  {partner && (
                    <>
                      {" · "}
                      <span className="text-partner">{partner.name}</span> aims for {f.key === "dailyFocus" ? formatMinutes(partner.goals[f.key]) : partner.goals[f.key]}
                    </>
                  )}
                </span>
              </div>
            </div>
          );
        })}
        <div className="row between wrap gap-12">
          <span className="xs faint">{dirty ? "Unsaved changes" : "Saved goals are live everywhere."}</span>
          <div className="row gap-4">
            {draft && (
              <Button variant="ghost" onClick={() => setDraft(null)}>
                Discard
              </Button>
            )}
            <Button type="submit" variant="primary" icon={Save} loading={saving} disabled={!dirty}>
              Save goals
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}

/* =========================================================== preferences */

function PreferencesCard() {
  const toast = useToast();
  const { theme, setTheme } = useTheme();
  const focus = useFocus();
  const [notifOn, setNotifOn] = useState(() => notificationsEnabled());
  const [perm, setPerm] = useState(() => notifySupport());
  const [asking, setAsking] = useState(false);

  async function toggleNotifications(on) {
    if (asking) return;
    setAsking(true);
    try {
      const ok = await setNotificationsEnabled(on);
      setNotifOn(ok);
      setPerm(notifySupport());
      if (on && ok) toast({ title: "Notifications on", description: "You'll hear about taunts and challenges while the tab is hidden.", tone: "success", emoji: "🔔" });
      else if (on && !ok) toast({ title: "Notifications blocked", description: "Allow them in your browser's site settings, then try again.", tone: "warn" });
      else toast({ title: "Notifications off", duration: 2000 });
    } finally {
      setAsking(false);
    }
  }

  return (
    <>
      <Card title="Appearance" icon={Palette} sub="Pick what's easiest on your eyes at 1 AM" className="set-card">
        <div className="set-theme-pick" role="radiogroup" aria-label="Theme">
          {[
            { value: "dark", label: "Dark", icon: Moon },
            { value: "light", label: "Light", icon: Sun },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={theme === t.value}
                className={cx("set-theme", `set-theme-${t.value}`, theme === t.value && "active")}
                onClick={() => setTheme(t.value)}
              >
                <span className="set-theme-preview" aria-hidden="true">
                  <i className="a" />
                  <i className="b" />
                  <i className="c" />
                </span>
                <span className="set-theme-label">
                  <Icon size={14} />
                  {t.label}
                  {theme === t.value && <Check size={14} className="set-theme-check" />}
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      <Card title="Notifications & sounds" icon={Bell} sub="Stay in the loop without the noise" className="set-card">
        <SettingRow
          icon={notifOn ? Bell : BellOff}
          title="Browser notifications"
          desc="Taunts and new challenges from your partner, while StudyDuel is in a background tab."
        >
          <Switch checked={notifOn} onChange={toggleNotifications} label="Browser notifications" />
        </SettingRow>
        {perm === "unsupported" && (
          <Callout tone="warn" className="set-callout">
            This browser doesn't support notifications. In-app toasts still work.
          </Callout>
        )}
        {perm === "denied" && (
          <Callout tone="warn" className="set-callout">
            Notifications are blocked for this site. Allow them from the lock icon in your address bar, then flip the switch again.
          </Callout>
        )}
        <SettingRow icon={Volume2} title="Focus timer chime" desc="Play a soft sound when a focus session or break ends.">
          <Switch checked={!!focus?.sound} onChange={(v) => focus?.setSound(v)} label="Focus timer chime" />
        </SettingRow>
        <SettingRow icon={Repeat} title="Auto-start next phase" desc="Roll straight from focus into the break (and back) without clicking Start.">
          <Switch checked={!!focus?.autoStart} onChange={(v) => focus?.setAutoStart(v)} label="Auto-start next focus phase" />
        </SettingRow>
        {focus?.presets?.length > 0 && (
          <SettingRow
            icon={Timer}
            title="Timer preset"
            desc={focus.isActive ? "Finish or stop the running session to switch presets." : `${focus.durations?.focus || 25} min focus · ${focus.durations?.short || 5} min break`}
            stacked
          >
            <div className={cx(focus.isActive && "set-disabled")} aria-disabled={focus.isActive || undefined}>
              <Segmented
                value={focus.presetId}
                onChange={(id) => {
                  if (focus.isActive) return;
                  focus.setPreset(id);
                }}
                options={focus.presets.map((p) => ({ value: p.id, label: `${p.label} ${p.focus}′` }))}
              />
            </div>
          </SettingRow>
        )}
      </Card>
    </>
  );
}

/* =================================================================== team */

function TeamCard({ teamId: rawTeamId, partner, isDemo }) {
  const teamId = String(rawTeamId || "");
  const copy = useCopy();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { leaveTeam } = useAuth();
  const now = useNow(60000);
  const [leaving, setLeaving] = useState(false);
  const link = inviteLink(teamId);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const online = !!partner?.status?.lastSeen && now - partner.status.lastSeen < 3 * 60 * 1000 && partner.status.online !== false;

  async function share() {
    try {
      await navigator.share({ title: "Join my StudyDuel team", text: `Duel me on StudyDuel — team code ${teamId}`, url: link });
    } catch (err) {
      if (err?.name !== "AbortError") copy(link, "Invite link copied");
    }
  }

  async function leave() {
    const ok = await confirm({
      title: "Leave this team?",
      body: partner
        ? `You'll stop dueling ${partner.name} and lose access to the shared feed, challenges and resources. Rejoin any time with code ${teamId}.`
        : `You'll leave team ${teamId}. You can rejoin later with the same code.`,
      confirmText: "Leave team",
      danger: true,
    });
    if (!ok) return;
    setLeaving(true);
    try {
      await leaveTeam();
      toast({ title: "You left the team", description: "Create a new team or join one with a code.", emoji: "👋" });
      navigate("/team");
    } catch (err) {
      setLeaving(false);
      toast({ title: "Couldn't leave the team", description: err?.message || "Please try again.", tone: "danger" });
    }
  }

  return (
    <Card title="Team" icon={Users} sub="Your duel squad of two" className="set-card">
      <div className="set-code">
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="section-label">Team code</div>
          <div className="set-code-value" aria-label={`Team code ${teamId.split("").join(" ")}`}>
            {teamId.split("").map((ch, i) => (
              <span key={i}>{ch}</span>
            ))}
          </div>
        </div>
        <IconButton icon={Copy} label="Copy team code" onClick={() => copy(teamId, "Team code copied")} />
      </div>

      <div className="set-invite">
        <Link2 size={14} className="faint" />
        <span className="set-invite-url truncate mono">{link.replace(/^https?:\/\//, "")}</span>
        <div className="row gap-4">
          <Button size="sm" icon={Copy} onClick={() => copy(link, "Invite link copied")}>
            Copy link
          </Button>
          {canShare && <IconButton icon={Share2} label="Share invite link" size="sm" onClick={share} />}
        </div>
      </div>

      <div className="set-duo">
        <div className="set-duo-label section-label">Your rival</div>
        {partner ? (
          <div className="set-partner">
            <Avatar user={partner} partner size="lg" presence={online ? "online" : null} />
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="bold truncate text-partner set-partner-name">{partner.name}</div>
              <div className="xs faint truncate">
                @{partner.username}
                {partner.joinedAt ? ` · joined ${dateOf(partner.joinedAt)}` : ""}
              </div>
            </div>
            <span className={cx("set-presence", online && "on")}>{online ? "Online" : "Offline"}</span>
          </div>
        ) : (
          <div className="set-waiting">
            <span className="set-waiting-icon">
              <UserPlus size={18} />
            </span>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="bold">Waiting for your partner</div>
              <div className="xs faint">Send them the code or invite link — the duel starts the moment they join.</div>
            </div>
          </div>
        )}
      </div>

      <div className="set-danger">
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="set-danger-title">
            <ShieldAlert size={15} />
            Danger zone
          </div>
          <div className="xs faint">
            {isDemo ? "Leaving is disabled in the demo — use “Exit demo” below instead." : "Leave the team. Your history stays in the team if you rejoin."}
          </div>
        </div>
        <Button variant="danger" size="sm" icon={DoorOpen} onClick={leave} disabled={isDemo} loading={leaving}>
          Leave team
        </Button>
      </div>
    </Card>
  );
}

/* ================================================================== exams */

function ExamsCard({ exams, ctx }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [tried, setTried] = useState(false);
  const min = todayKey();

  async function add(e) {
    e?.preventDefault();
    setTried(true);
    if (!name.trim() || !date) return;
    if (date < min) {
      toast({ title: "That date has passed", description: "Pick today or a future date for the countdown.", tone: "warn" });
      return;
    }
    try {
      await addExam(ctx, { name: name.trim(), date });
      toast({ title: "Exam added", description: `${name.trim()} · ${formatDay(date, { day: "numeric", month: "short", year: "numeric" })}`, tone: "success", emoji: "📅" });
      setName("");
      setDate("");
      setTried(false);
    } catch (err) {
      toast({ title: "Couldn't add exam", description: err?.message || "Please try again.", tone: "danger" });
    }
  }

  async function remove(exam) {
    const ok = await confirm({
      title: `Remove “${exam.name}”?`,
      body: "The countdown disappears for both of you.",
      confirmText: "Remove",
      danger: true,
    });
    if (!ok) return;
    try {
      await removeExam(ctx, exam.id);
      toast({ title: "Exam removed", duration: 2000 });
    } catch (err) {
      toast({ title: "Couldn't remove exam", description: err?.message || "Please try again.", tone: "danger" });
    }
  }

  return (
    <Card title="Exams & deadlines" icon={CalendarClock} sub="Shared countdowns shown on your dashboard" className="set-card">
      {exams.length === 0 ? (
        <EmptyState compact icon={Hourglass} title="No exams yet" text="Add GATE, placement drives or mocks to get a shared countdown." />
      ) : (
        <ul className="list set-exams">
          {exams.map((x) => {
            const past = x.daysLeft != null && x.daysLeft < 0;
            const soon = x.daysLeft != null && x.daysLeft >= 0 && x.daysLeft <= 30;
            return (
              <li key={x.id} className={cx("list-item", past && "set-exam-past")}>
                <span className={cx("set-exam-days", soon && "soon", past && "past")}>
                  <b className="num">{past ? "✓" : x.daysLeft}</b>
                  <small>{past ? "done" : x.daysLeft === 1 ? "day" : "days"}</small>
                </span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="bold truncate">{x.name}</div>
                  <div className="xs faint">
                    {formatDay(x.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · {daysLeftLabel(x.daysLeft)}
                  </div>
                </div>
                <IconButton icon={Trash2} label={`Remove ${x.name}`} size="sm" danger onClick={() => remove(x)} />
              </li>
            );
          })}
        </ul>
      )}
      <form className="set-exam-form" onSubmit={add} noValidate>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. GATE CSE 2027"
          aria-label="Exam name"
          maxLength={60}
          invalid={tried && !name.trim()}
        />
        <Input type="date" value={date} min={min} onChange={(e) => setDate(e.target.value)} aria-label="Exam date" invalid={tried && (!date || date < min)} />
        <Button type="submit" variant="primary" icon={Plus}>
          Add
        </Button>
      </form>
    </Card>
  );
}

/* =================================================================== data */

function DataCard({ me, meSum, exams, resources, uid, teamId, isDemo }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { exitDemo } = useAuth();
  const myResources = useMemo(() => resources.filter((r) => r.uid === uid), [resources, uid]);

  function exportData() {
    try {
      const payload = {
        app: "StudyDuel",
        version: APP_VERSION,
        exportedAt: new Date().toISOString(),
        teamId,
        profile: me,
        totals: meSum?.totals || null,
        streak: meSum?.streak || null,
        exams,
        resources: myResources,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `studyduel-${me.username}-${todayKey()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast({ title: "Export ready", description: "Your data was downloaded as JSON.", tone: "success", emoji: "💾" });
    } catch (err) {
      toast({ title: "Export failed", description: err?.message || "Please try again.", tone: "danger" });
    }
  }

  async function resetDemo() {
    const ok = await confirm({
      title: "Reset the demo?",
      body: "All demo changes are wiped and a fresh set of sample history is generated. This can't be undone.",
      confirmText: "Reset demo data",
      danger: true,
    });
    if (!ok) return;
    demoStore.reset();
    toast({ title: "Demo data reset", description: "Fresh sample history loaded.", tone: "success", emoji: "✨" });
  }

  async function leaveDemo() {
    const ok = await confirm({ title: "Exit the demo?", body: "You'll go back to the sign-in page. Demo data stays on this device.", confirmText: "Exit demo" });
    if (ok) exitDemo();
  }

  const counts = [
    { label: "tasks", value: me.tasks.length },
    { label: "problems", value: me.dsa.problems.length },
    { label: "focus sessions", value: me.focus.length },
    { label: "cards", value: me.revision.length },
    { label: "links", value: myResources.length },
  ];

  return (
    <Card title="Your data" icon={Database} sub="It's yours — take it anywhere" className="set-card">
      <div className="set-data-counts">
        {counts.map((c) => (
          <span key={c.label} className="set-chip">
            <b className="num">{c.value}</b> {c.label}
          </span>
        ))}
      </div>
      <SettingRow icon={Download} title="Export my data" desc="Profile, tasks, DSA log, GATE progress, focus history, totals, exams and the links you shared — as JSON.">
        <Button icon={Download} onClick={exportData}>
          Export
        </Button>
      </SettingRow>
      {isDemo && (
        <>
          <SettingRow icon={RotateCcw} title="Reset demo data" desc="Start the demo over with freshly generated history.">
            <Button variant="danger" icon={RotateCcw} onClick={resetDemo}>
              Reset
            </Button>
          </SettingRow>
          <SettingRow icon={Gamepad2} title="Exit demo" desc="Leave demo mode and sign in or create a real account.">
            <Button icon={LogOut} onClick={leaveDemo}>
              Exit demo
            </Button>
          </SettingRow>
        </>
      )}
    </Card>
  );
}

/* ================================================================ account */

function AccountCard({ email, isDemo }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { signOut, resetPassword } = useAuth();
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  async function sendReset() {
    if (!email || sending) return;
    setSending(true);
    try {
      await resetPassword(email);
      setSent(true);
      toast({ title: "Reset email sent", description: `Check ${email} for a link to set a new password.`, tone: "success", emoji: "📧" });
    } catch (err) {
      toast({ title: "Couldn't send reset email", description: err?.message || "Please try again.", tone: "danger" });
    } finally {
      setSending(false);
    }
  }

  async function doSignOut() {
    const ok = await confirm({ title: "Sign out?", body: "Your progress is saved — sign back in any time.", confirmText: "Sign out" });
    if (!ok) return;
    try {
      await signOut();
    } catch (err) {
      toast({ title: "Couldn't sign out", description: err?.message || "Please try again.", tone: "danger" });
    }
  }

  return (
    <Card title="Account" icon={KeyRound} sub={isDemo ? "Demo account" : email || "Signed in"} className="set-card">
      {!isDemo && (
        <SettingRow icon={KeyRound} title="Password" desc={sent ? "Email sent — the link expires in about an hour." : "We'll email you a secure link to set a new password."}>
          <Button icon={Mail} onClick={sendReset} loading={sending} disabled={!email}>
            {sent ? "Send again" : "Send reset email"}
          </Button>
        </SettingRow>
      )}
      <SettingRow icon={LogOut} title="Sign out" desc="Sign out of StudyDuel on this device.">
        <Button variant="ghost" icon={LogOut} onClick={doSignOut}>
          Sign out
        </Button>
      </SettingRow>
    </Card>
  );
}

/* ================================================================== about */

const POINT_ROWS = [
  { label: "Task completed", value: POINTS.task, unit: "pts" },
  { label: "DSA problem solved", value: POINTS.lc, unit: "pts" },
  { label: "GATE topic studied / revised", value: POINTS.topic, unit: "pts" },
  { label: "Focus time", value: Math.round(POINTS.focusPerMin * 25), unit: "pts / 25 min" },
  { label: "Revision card reviewed", value: POINTS.review, unit: "pts" },
  { label: "GATE PYQ practised", value: POINTS.pyq, unit: "pts" },
];

function AboutCard() {
  const max = Math.max(...POINT_ROWS.map((r) => r.value));
  return (
    <Card title="How duel points work" icon={Info} sub={`StudyDuel v${APP_VERSION}`} className="set-card">
      <ul className="set-points">
        {POINT_ROWS.map((r) => (
          <li key={r.label}>
            <span className="truncate">{r.label}</span>
            <span className="set-points-bar" aria-hidden="true">
              <i style={{ width: `${(r.value / max) * 100}%` }} />
            </span>
            <b className="num">+{r.value}</b>
            <span className="xs faint set-points-unit">{r.unit}</span>
          </li>
        ))}
      </ul>
      <div className="set-about-foot">
        <Swords size={14} />
        <span>
          Any day with points keeps your streak alive. Each day, the higher score wins the daily duel — most daily wins takes the week.
        </span>
      </div>
    </Card>
  );
}

/* =================================================================== page */

export default function Settings() {
  const { me, meSum, partner, ctx, teamId, uid, exams, resources, isDemo } = useTeam();
  const { user } = useAuth();

  if (!me) return null;
  const email = user?.email || me.email;

  return (
    <div className="page set-page">
      <PageHeader title="Settings" sub="Tune your profile, goals and duel setup." />
      {isDemo && (
        <Callout tone="info" className="mb-16">
          You're exploring the demo — changes are saved only on this device. Use <b>Your data → Reset</b> to start over.
        </Callout>
      )}
      <div className="set-grid">
        <div className="set-col">
          <ProfileCard me={me} meSum={meSum} email={email} ctx={ctx} />
          <GoalsCard me={me} meSum={meSum} partner={partner} ctx={ctx} />
          <PreferencesCard />
        </div>
        <div className="set-col">
          <TeamCard teamId={teamId} partner={partner} isDemo={isDemo} />
          <ExamsCard exams={exams} ctx={ctx} />
          <DataCard me={me} meSum={meSum} exams={exams} resources={resources} uid={uid} teamId={teamId} isDemo={isDemo} />
          <AccountCard email={email} isDemo={isDemo} />
          <AboutCard />
        </div>
      </div>
    </div>
  );
}
