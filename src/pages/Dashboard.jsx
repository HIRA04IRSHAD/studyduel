// Dashboard ("/") — at-a-glance duel status and what to do next.
import { useCallback, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BookOpen,
  Brain,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  Code2,
  Copy,
  CornerDownLeft,
  Crown,
  Flame,
  GraduationCap,
  History,
  Hourglass,
  Link2,
  ListChecks,
  Megaphone,
  Play,
  Plus,
  Radio,
  Send,
  Share2,
  Swords,
  Timer,
  Trash2,
  TrendingUp,
  UserPlus,
} from "lucide-react";
import { useTeam } from "../context/TeamContext";
import { useFocus } from "../context/FocusContext";
import { useToast, useConfirm } from "../context/FeedbackContext";
import {
  Avatar,
  Button,
  Card,
  Checkbox,
  Chip,
  DualBar,
  DuelBars,
  EmptyState,
  Field,
  Heatmap,
  IconButton,
  Input,
  Legend,
  Modal,
  PageHeader,
  ProgressBar,
  Ring,
  Segmented,
  Select,
  Tag,
  cx,
} from "../components/ui";
import { addTask, setTaskDone, carryOver, sendTaunt, addExam, removeExam } from "../lib/actions";
import { weeklyDuel, heatmapDays, isOnline, focusingNow } from "../lib/selectors";
import { TAGS, TAG_IDS, TAUNTS, CHEERS, POINTS, tagColor } from "../lib/constants";
import {
  todayKey,
  dayKey,
  toDayKey,
  lastNDays,
  weekdayIndex,
  formatDay,
  formatLongDate,
  formatMinutes,
  formatClock,
  timeAgo,
  greeting,
  WEEKDAY_SHORT,
} from "../lib/dates";
import { useNow, useCopy, useHotkey, useLocalState, inviteLink } from "../lib/hooks";
import "./Dashboard.css";

/* ================================================================ helpers */

const TAG_OPTIONS = TAGS.map((t) => ({ value: t.id, label: t.label }));

const FEED_EMOJI = {
  task: "✅",
  problem: "🧩",
  topic: "📘",
  target: "🎯",
  focus: "⏱️",
  resource: "🔗",
  challenge: "⚔️",
};

const EXAM_SUGGESTIONS = ["Mock test", "Mid-sem", "Placement OA", "End-sem"];

const pct = (v) => Math.round((v || 0) * 100);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Fire-and-forget a write, surfacing failures as a toast. */
function guard(p, toast) {
  Promise.resolve(p).catch(() =>
    toast({ title: "Couldn't save that", description: "Check your connection and try again.", tone: "danger" })
  );
}

/** The next GATE edition worth suggesting (GATE is held in February). */
function suggestedGate() {
  const [y, m] = todayKey().split("-").map(Number);
  return `GATE ${m >= 3 ? y + 1 : y}`;
}

function urgency(days) {
  if (days <= 7) return { color: "var(--danger)", label: days === 0 ? "Exam day" : "Final week" };
  if (days <= 30) return { color: "var(--danger)", label: "Crunch time" };
  if (days <= 90) return { color: "var(--warn)", label: "Home stretch" };
  return { color: "var(--you)", label: "Building up" };
}

function motivation(days) {
  if (days === 0) return "It's exam day. Breathe, trust the prep, and go take it. 🎯";
  if (days <= 7) return "Final week — light revision, solid sleep, zero new topics.";
  if (days <= 30) return "Crunch time. Full mocks and PYQs every single day.";
  if (days <= 90) return "Every topic you close today is one less surprise on the paper.";
  if (days <= 180) return "The gap is built now — small daily wins compound fast.";
  return "Plenty of runway. Build the habit and the marks will follow.";
}

/** Saturdays from `fromKey` (inclusive) within the next `days` days. */
function weekendsWithin(fromKey, days) {
  const offset = (5 - weekdayIndex(fromKey) + 7) % 7;
  return days > offset ? Math.floor((days - 1 - offset) / 7) + 1 : 0;
}

function daysLabel(d) {
  if (d === 0) return "today";
  if (d === 1) return "tomorrow";
  if (d > 1) return `in ${d} days`;
  if (d === -1) return "yesterday";
  return `${-d} days ago`;
}

function nudgeFor(me, meSum) {
  const { streak, today, focusToday } = meSum;
  const goalTasks = me.goals.dailyTasks;
  const goalFocus = me.goals.dailyFocus;
  if (!streak.activeToday && streak.current > 0)
    return { emoji: "🔥", text: `Score any points today to keep your ${streak.current}-day streak alive.` };
  if (!streak.activeToday) return { emoji: "⚡", text: "Fresh day, fresh duel — your first task sets the tone." };
  if (goalTasks && today.tasksDone < goalTasks) {
    const n = goalTasks - today.tasksDone;
    return { emoji: "🎯", text: `${plural(n, "more task")} to hit today's goal.` };
  }
  if (goalFocus && focusToday < goalFocus)
    return { emoji: "⏱️", text: `${formatMinutes(goalFocus - focusToday)} of focus left to hit today's goal.` };
  return { emoji: "🏆", text: "Every daily goal hit — anything more is pure bonus." };
}

/** Rough tag guess for a schedule cell, used for its colour stripe. */
function guessTag(text) {
  const t = String(text || "").toLowerCase();
  if (/dsa|\blc\b|leet|code|problem/.test(t)) return "DSA";
  if (/math/.test(t)) return "Math";
  if (/apt/.test(t)) return "Aptitude";
  if (/revis|review/.test(t)) return "Revision";
  if (/gate|subj|mock|pyq|toc|\bos\b|dbms|\bcn\b|coa|compiler/.test(t)) return "GATE";
  return "Other";
}

const SLOT_RE = /(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:[–—-]|to)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?/i;

/** Parse "6–8 PM", "9:30–1:30", "10am-12pm" → { start, end } in minutes after midnight. */
function parseSlot(text) {
  const m = SLOT_RE.exec(text || "");
  if (!m) return null;
  const [, h1s, m1s, ap1raw, h2s, m2s, ap2raw] = m;
  const h1 = Number(h1s);
  const h2 = Number(h2s);
  if (h1 > 24 || h2 > 24) return null;
  const ap1 = ap1raw?.toLowerCase();
  const ap2 = ap2raw?.toLowerCase();
  const conv = (h, ap) => (ap ? (h % 12) + (ap === "pm" ? 12 : 0) : h);
  let start;
  let end;
  if (ap1 || ap2) {
    end = conv(h2, ap2 || ap1);
    if (ap1) start = conv(h1, ap1);
    else {
      start = conv(h1, ap2);
      if (start > end) start = conv(h1, ap2 === "pm" ? "am" : "pm");
    }
  } else {
    start = h1;
    end = h2;
    // Nobody schedules study at 1–6 AM: "6–8" means evening.
    if (start >= 1 && start <= 6 && end <= 12) {
      start += 12;
      end += 12;
    } else if (end <= start && end <= 12) end += 12;
  }
  const s = start * 60 + Number(m1s || 0);
  const e = end * 60 + Number(m2s || 0);
  return e > s ? { start: s, end: e } : null;
}

function monthLabels(days) {
  const cols = Math.ceil(days.length / 7);
  const labels = Array.from({ length: cols }, (_, c) => {
    const first = days.slice(c * 7, c * 7 + 7).find((d) => d.day.endsWith("-01"));
    return first ? formatDay(first.day, { month: "short" }) : "";
  });
  if (cols && !labels[0] && !labels[1] && !labels[2]) labels[0] = formatDay(days[0].day, { month: "short" });
  return labels;
}

/* ========================================================== header action */

function FocusAction() {
  const f = useFocus();
  const navigate = useNavigate();
  if (f.isActive) {
    const label = f.phase === "focus" ? (f.running ? "Focusing" : "Paused") : "On break";
    return (
      <Button variant="primary" icon={Timer} onClick={() => navigate("/focus")} className={cx("dash-focus-btn", f.running && "live")}>
        {label} · <span className="num">{formatClock(f.remainingSec)}</span>
      </Button>
    );
  }
  return (
    <Button
      variant="primary"
      icon={Play}
      onClick={() => {
        f.start();
        navigate("/focus");
      }}
    >
      Start focus
    </Button>
  );
}

/* ============================================================ exam hero */

function ExamHero({ exams, onManage, onAdd }) {
  const upcoming = exams.filter((e) => e.daysLeft >= 0);
  const next = upcoming[0];

  if (!next) {
    const hadExams = exams.length > 0;
    const gate = suggestedGate();
    return (
      <section className="card roomy dash-hero dash-hero-empty">
        <div className="dash-hero-top">
          <span className="section-label dash-hero-kicker">
            <Hourglass size={13} /> Exam countdown
          </span>
          {hadExams && (
            <Button variant="ghost" size="sm" icon={CalendarClock} onClick={onManage}>
              Manage
            </Button>
          )}
        </div>
        <div>
          <h2 className="dash-hero-title">{hadExams ? "All your exams are behind you 🎉" : "No exam on the radar yet"}</h2>
          <p className="muted mt-4">
            {hadExams
              ? "Add the next one and the countdown picks up where it left off."
              : "Add your exam date and StudyDuel counts down the days for both of you — so every day on the clock feels real."}
          </p>
        </div>
        <div className="row wrap">
          <Button variant="primary" icon={CalendarPlus} onClick={() => onAdd(gate)}>
            Add {gate}
          </Button>
          <Button icon={Plus} onClick={() => onAdd("")}>
            Another exam
          </Button>
        </div>
      </section>
    );
  }

  const d = next.daysLeft;
  const u = urgency(d);
  const weeks = Math.floor(d / 7);
  const rem = d % 7;
  const weekends = weekendsWithin(todayKey(), d);
  const others = upcoming.slice(1);
  const key = toDayKey(next.date);

  return (
    <section className="card roomy dash-hero" style={{ "--urg": u.color }}>
      <div className="dash-hero-top">
        <span className="section-label dash-hero-kicker">
          <Hourglass size={13} /> Next exam
        </span>
        <Button variant="ghost" size="sm" icon={CalendarClock} onClick={onManage}>
          Manage
        </Button>
      </div>

      <div className="dash-hero-main">
        <div className="dash-hero-count" aria-label={`${d} days left`}>
          <span className="dash-hero-days num">{d}</span>
          <span className="dash-hero-unit">{d === 0 ? "it's today" : d === 1 ? "day left" : "days left"}</span>
        </div>
        <div className="dash-hero-info">
          <h2 className="dash-hero-title truncate" title={next.name}>
            {next.name || "Exam"}
          </h2>
          <div className="muted small">{formatDay(key, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
          <div className="dash-hero-facts">
            <Tag color="var(--urg)" dot>
              {u.label}
            </Tag>
            {d >= 7 && (
              <span className="dash-hero-fact">
                <b className="num">{weeks}</b>w <b className="num">{rem}</b>d
              </span>
            )}
            {d > 0 && (
              <span className="dash-hero-fact">
                <b className="num">{weekends}</b> {weekends === 1 ? "weekend" : "weekends"}
              </span>
            )}
          </div>
        </div>
      </div>

      <p className="dash-hero-line">{motivation(d)}</p>

      {others.length > 0 && (
        <div className="dash-hero-chips">
          <span className="xs faint">Also coming up</span>
          {others.slice(0, 3).map((e) => (
            <button key={e.id} type="button" className="dash-exam-chip" onClick={onManage} title={formatDay(toDayKey(e.date))}>
              <span className="truncate">{e.name || "Exam"}</span>
              <b className="num">{e.daysLeft === 0 ? "today" : `${e.daysLeft}d`}</b>
            </button>
          ))}
          {others.length > 3 && (
            <button type="button" className="dash-exam-chip" onClick={onManage}>
              +{others.length - 3} more
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function ExamsModal({ onClose, exams, ctx, initialName, partnerName }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [name, setName] = useState(initialName || "");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const today = todayKey();
  const upcoming = exams.filter((e) => e.daysLeft >= 0);
  const past = exams.filter((e) => e.daysLeft < 0).reverse();
  const pastDate = !!date && date < today;
  const canAdd = !!name.trim() && !!date && !pastDate && !busy;

  async function submit(e) {
    e.preventDefault();
    if (!canAdd) return;
    const n = name.trim();
    setBusy(true);
    try {
      await addExam(ctx, { name: n, date });
      toast({ title: "Countdown started", description: `${n} · ${formatDay(date)}`, tone: "success", emoji: "⏳" });
      setName("");
      setDate("");
    } catch {
      toast({ title: "Couldn't add the exam", description: "Check your connection and try again.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  async function remove(exam) {
    const ok = await confirm({
      title: `Remove “${exam.name || "this exam"}”?`,
      body: partnerName ? `The countdown disappears for both you and ${partnerName}.` : "The countdown will be removed.",
      confirmText: "Remove",
      danger: true,
    });
    if (!ok) return;
    try {
      await removeExam(ctx, exam.id);
      toast({ title: "Exam removed", description: exam.name || undefined, tone: "success", emoji: "🗑️", duration: 2200 });
    } catch {
      toast({ title: "Couldn't remove the exam", description: "Check your connection and try again.", tone: "danger" });
    }
  }

  const renderRow = (e) => {
    const isPast = e.daysLeft < 0;
    return (
      <li key={e.id} className={cx("dash-exam-row", isPast && "past")}>
        <span className="dash-exam-days num" style={{ "--urg": isPast ? "var(--text-3)" : urgency(e.daysLeft).color }}>
          {isPast ? "✓" : e.daysLeft}
          {!isPast && <small>d</small>}
        </span>
        <div className="grow">
          <div className="bold truncate">{e.name || "Exam"}</div>
          <div className="xs faint">
            {formatDay(toDayKey(e.date), { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · {daysLabel(e.daysLeft)}
          </div>
        </div>
        <IconButton icon={Trash2} label={`Remove ${e.name || "exam"}`} danger onClick={() => remove(e)} />
      </li>
    );
  };

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title="Exam countdowns"
      desc={partnerName ? `Shared with ${partnerName} — you both see the same dates.` : "Shared with your team — your partner will see these too."}
      footer={
        <Button variant="ghost" onClick={onClose}>
          Done
        </Button>
      }
    >
      {exams.length === 0 ? (
        <EmptyState compact emoji="🗓️" title="No exams yet" text="Add one below to start the countdown." />
      ) : (
        <div className="stack tight">
          {upcoming.length > 0 && (
            <>
              <span className="section-label">Upcoming</span>
              <ul className="dash-exam-list">{upcoming.map(renderRow)}</ul>
            </>
          )}
          {past.length > 0 && (
            <>
              <span className="section-label mt-8">Past</span>
              <ul className="dash-exam-list">{past.map(renderRow)}</ul>
            </>
          )}
        </div>
      )}

      <div className="dash-exam-add">
        <span className="section-label">Add an exam</span>
        <form className="dash-exam-form" onSubmit={submit}>
          <Field label="Name">
            {(id) => (
              <Input
                id={id}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={`e.g. ${suggestedGate()}`}
                maxLength={60}
                autoFocus={!initialName}
              />
            )}
          </Field>
          <Field label="Date" error={pastDate ? "Pick a future date" : undefined}>
            {(id) => (
              <Input
                id={id}
                type="date"
                min={today}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                invalid={pastDate}
                autoFocus={!!initialName}
              />
            )}
          </Field>
          <Button type="submit" variant="primary" icon={Plus} disabled={!canAdd} loading={busy} className="dash-exam-submit">
            Add
          </Button>
        </form>
        <div className="dash-chips">
          {[suggestedGate(), ...EXAM_SUGGESTIONS].map((s) => (
            <Chip key={s} active={name === s} onClick={() => setName(s)}>
              {s}
            </Chip>
          ))}
        </div>
      </div>
    </Modal>
  );
}

/* ============================================================ duel card */

function DuelCard({ me, partner, meSum, partnerSum, onTaunt }) {
  const a = meSum.today;
  const b = partnerSum.today;
  const lead = a.points > b.points ? "me" : b.points > a.points ? "partner" : "tie";
  const diff = Math.abs(a.points - b.points);

  const rows = [
    { id: "tasks", label: "Tasks", icon: ListChecks, a: a.tasksDone, b: b.tasksDone, fa: `${a.tasksDone}/${a.tasksTotal}`, fb: `${b.tasksDone}/${b.tasksTotal}` },
    { id: "lc", label: "Problems", icon: Code2, a: a.lc, b: b.lc },
    { id: "focus", label: "Focus", icon: Timer, a: a.focus, b: b.focus, fa: formatMinutes(a.focus), fb: formatMinutes(b.focus) },
    { id: "topics", label: "GATE topics", icon: GraduationCap, a: a.topics, b: b.topics, optional: true },
    { id: "pyq", label: "PYQs", icon: BookOpen, a: a.pyq, b: b.pyq, optional: true },
    { id: "rev", label: "Reviews", icon: Brain, a: a.rev, b: b.rev, optional: true },
  ].filter((r) => !r.optional || r.a + r.b > 0);

  let leadText;
  if (!a.points && !b.points) leadText = <span className="muted">No points on the board yet — first to score takes the lead.</span>;
  else if (lead === "me") leadText = <span className="text-you">You lead by {plural(diff, "pt")} 👑</span>;
  else if (lead === "partner")
    leadText = (
      <span className="text-partner">
        {partner.name} leads by {plural(diff, "pt")} — strike back
      </span>
    );
  else leadText = <span className="muted">Dead even at {plural(a.points, "pt")} each</span>;

  return (
    <section className={cx("card dash-duel", lead === "me" && a.points > 0 && "glow-you", lead === "partner" && "glow-partner")}>
      <div className="dash-card-head">
        <span className="section-label dash-live">
          <span className="dash-live-dot" /> Today's duel
        </span>
        <Link to="/battle" className="xs muted dash-link">
          Battle details <ArrowRight size={12} />
        </Link>
      </div>

      <div className="dash-arena">
        <div className="dash-side">
          <div className="dash-side-who">
            <span className="dash-avatar-wrap">
              <Avatar user={me} size="lg" />
              {lead === "me" && a.points > 0 && <Crown className="dash-crown" aria-label="Leading" />}
            </span>
            <div className="dash-side-meta">
              <div className="bold truncate">{me.name}</div>
              <div className="xs faint">🔥 {meSum.streak.current} · you</div>
            </div>
          </div>
          <div className="dash-pts text-you num">
            {a.points}
            <small>pts</small>
          </div>
        </div>

        <span className="vs-badge dash-vs">VS</span>

        <div className="dash-side partner">
          <div className="dash-side-who">
            <span className="dash-avatar-wrap">
              <Avatar user={partner} partner size="lg" />
              {lead === "partner" && <Crown className="dash-crown" aria-label="Leading" />}
            </span>
            <div className="dash-side-meta">
              <div className="bold truncate">{partner.name}</div>
              <div className="xs faint">🔥 {partnerSum.streak.current}</div>
            </div>
          </div>
          <div className="dash-pts text-partner num">
            {b.points}
            <small>pts</small>
          </div>
        </div>
      </div>

      <DualBar me={a.points} partner={b.points} />
      <p className="dash-lead">{leadText}</p>

      <div className="dash-duel-table">
        {rows.map((r) => {
          const Icon = r.icon;
          return (
            <div className="dash-duel-row" key={r.id}>
              <span className={cx("dash-duel-val num", r.a > r.b && "win-me")}>{r.fa ?? r.a}</span>
              <span className="dash-duel-label">
                <Icon size={13} />
                {r.label}
              </span>
              <span className={cx("dash-duel-val num right", r.b > r.a && "win-partner")}>{r.fb ?? r.b}</span>
            </div>
          );
        })}
      </div>

      <div className="dash-duel-actions">
        <Button variant="partner" icon={Megaphone} onClick={onTaunt}>
          <span className="truncate">Taunt {partner.name}</span>
        </Button>
        <Link to="/battle" className="btn btn-secondary">
          <Swords /> Open battle
        </Link>
      </div>
    </section>
  );
}

function InviteCard({ me, meSum, teamId }) {
  const copy = useCopy();
  const toast = useToast();
  const link = inviteLink(teamId);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const code = String(teamId || "");

  const share = () => {
    navigator
      .share({ title: "StudyDuel", text: `Duel me on StudyDuel! Join my team with code ${code}.`, url: link })
      .catch((err) => {
        if (err?.name !== "AbortError") toast({ title: "Couldn't open sharing", description: "Copy the link instead.", tone: "warn" });
      });
  };

  return (
    <section className="card dash-duel dash-invite">
      <div className="dash-card-head">
        <span className="section-label">Today's duel</span>
        <span className="xs faint num">You · {plural(meSum.today.points, "pt")}</span>
      </div>
      <div className="dash-invite-arena">
        <Avatar user={me} size="lg" />
        <span className="vs-badge">VS</span>
        <span className="dash-ghost-avatar" aria-hidden="true">
          <UserPlus size={20} />
        </span>
      </div>
      <div className="center">
        <h3 className="dash-invite-title">Invite your study partner</h3>
        <p className="muted small mt-4">
          Duels need two. Share your team code — the moment they join, today's scoreboard goes live.
        </p>
      </div>
      <div className="dash-code" aria-label={`Team code ${code}`}>
        {code.split("").map((ch, i) => (
          <span key={i}>{ch}</span>
        ))}
        <IconButton icon={Copy} label="Copy team code" onClick={() => copy(code, "Team code copied")} />
      </div>
      <div className="dash-duel-actions">
        <Button icon={Link2} onClick={() => copy(link, "Invite link copied")}>
          Copy invite link
        </Button>
        {canShare && (
          <Button variant="primary" icon={Share2} onClick={share}>
            Share
          </Button>
        )}
      </div>
    </section>
  );
}

function TauntModal({ onClose, me, partner, ctx, taunts, uid }) {
  const toast = useToast();
  const [msg, setMsg] = useState("");

  const send = (text) => {
    const m = String(text || "").trim();
    if (!m) return;
    guard(sendTaunt(ctx, m), toast);
    toast({ title: `Sent to ${partner.name}`, description: m, tone: "you", emoji: "💬", duration: 2600 });
    onClose();
  };

  const recent = taunts.slice(0, 4);

  return (
    <Modal open onClose={onClose} title={`Message ${partner.name}`} desc="They see it instantly — as a toast, plus a notification if they enabled them.">
      <div className="stack tight">
        <span className="section-label">Taunts</span>
        <div className="dash-chips">
          {TAUNTS.map((t) => (
            <Chip key={t} onClick={() => send(t)}>
              {t}
            </Chip>
          ))}
        </div>
      </div>
      <div className="stack tight">
        <span className="section-label">Cheers</span>
        <div className="dash-chips">
          {CHEERS.map((t) => (
            <Chip key={t} onClick={() => send(t)}>
              {t}
            </Chip>
          ))}
        </div>
      </div>
      <form
        className="dash-taunt-form"
        onSubmit={(e) => {
          e.preventDefault();
          send(msg);
        }}
      >
        <Input value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={140} placeholder="Or write your own…" aria-label="Custom message" autoFocus />
        <Button type="submit" variant="partner" icon={Send} disabled={!msg.trim()}>
          Send
        </Button>
      </form>
      {msg.length > 100 && <div className="xs faint right num">{msg.length}/140</div>}
      {recent.length > 0 && (
        <div className="dash-banter">
          <span className="section-label">Recent banter</span>
          {recent.map((t) => {
            const mine = t.fromUid === uid || (!t.fromUid && t.from === me.name);
            return (
              <div key={t.id} className={cx("dash-banter-item", mine && "mine")}>
                <Avatar user={mine ? me : partner} partner={!mine} size="xs" />
                <div className="dash-bubble">
                  <div>{t.msg}</div>
                  <div className="xs faint">{timeAgo(t.time)}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}

/* ============================================================ stat tiles */

function StatTile({ to, color, label, icon: Icon, visual, value, unit, sub, children, vs, partner }) {
  return (
    <Link to={to} className="card tight interactive dash-stat" style={{ "--c": color }}>
      <div className="dash-stat-head">
        <span className="dash-stat-label">{label}</span>
        {visual || (
          <span className="dash-stat-icon">
            <Icon />
          </span>
        )}
      </div>
      <div className="dash-stat-value num">
        {value}
        {unit && <small>{unit}</small>}
      </div>
      {sub && <div className="dash-stat-sub">{sub}</div>}
      <div className="dash-stat-foot">
        {children}
        {partner && vs != null && (
          <div className="dash-stat-vs">
            <Avatar user={partner} partner size="xs" />
            <span className="truncate">{partner.name}</span>
            <span className="text-partner bold num">{vs}</span>
          </div>
        )}
      </div>
    </Link>
  );
}

function StatTiles({ me, meSum, partner, partnerSum }) {
  const { streak, today, dsa, week, goalProgress, focusToday } = meSum;
  const remaining = Math.max(0, today.tasksTotal - today.tasksDone);
  const last7 = lastNDays(7);
  const tKey = todayKey();

  let streakSub;
  if (!streak.activeToday && streak.current > 0) streakSub = <span className="text-warn">Study today to keep it alive</span>;
  else if (streak.current > 0 && streak.current >= streak.best) streakSub = <span>Personal best 🏆</span>;
  else streakSub = <span>Personal best {streak.best}</span>;

  return (
    <div className="dash-stats">
      <StatTile
        to="/battle"
        color="var(--warn)"
        label="Streak"
        icon={Flame}
        visual={
          <span className="dash-stat-icon">
            <Flame className={streak.activeToday ? "flame" : undefined} />
          </span>
        }
        value={streak.current}
        unit={streak.current === 1 ? "day" : "days"}
        sub={streakSub}
        partner={partner}
        vs={partnerSum ? `🔥 ${partnerSum.streak.current}` : null}
      >
        <div className="dash-streak-dots" aria-label="Last 7 days">
          {last7.map((day) => (
            <i
              key={day}
              className={cx((meSum.stats[day]?.points || 0) > 0 && "on", day === tKey && "today")}
              title={`${formatDay(day)} · ${meSum.stats[day]?.points || 0} pts`}
            />
          ))}
        </div>
      </StatTile>

      <StatTile
        to="/tasks"
        color="var(--you)"
        label="Tasks today"
        visual={
          <Ring value={goalProgress.tasks} size={42} stroke={5}>
            <span className="dash-ring-label num">{pct(goalProgress.tasks)}%</span>
          </Ring>
        }
        value={today.tasksDone}
        unit={`/${today.tasksTotal}`}
        sub={
          today.tasksTotal === 0 ? (
            <span>Nothing planned yet</span>
          ) : remaining > 0 ? (
            <span>{remaining} remaining · goal {me.goals.dailyTasks}</span>
          ) : (
            <span className="text-you">All done 🎉</span>
          )
        }
        partner={partner}
        vs={partnerSum ? `${partnerSum.today.tasksDone}/${partnerSum.today.tasksTotal}` : null}
      />

      <StatTile
        to="/dsa"
        color="var(--tag-dsa)"
        label="DSA solved"
        icon={Code2}
        value={dsa.solved}
        sub={
          <span className={week.lc > 0 ? "text-you" : undefined}>
            <TrendingUp size={13} className="dash-inline-icon" /> +{week.lc} this week
          </span>
        }
        partner={partner}
        vs={partnerSum ? partnerSum.dsa.solved : null}
      >
        <div className="dash-stat-goal">
          <ProgressBar value={goalProgress.lc} thin color="var(--tag-dsa)" />
          <span className="xs faint num">
            {week.lc}/{me.goals.weeklyLC} weekly goal
          </span>
        </div>
      </StatTile>

      <StatTile
        to="/focus"
        color="var(--info)"
        label="Focus today"
        icon={Timer}
        value={formatMinutes(focusToday)}
        sub={<span>of {formatMinutes(me.goals.dailyFocus)} goal</span>}
        partner={partner}
        vs={partnerSum ? formatMinutes(partnerSum.focusToday) : null}
      >
        <div className="dash-stat-goal">
          <ProgressBar value={goalProgress.focus} thin color="var(--info)" />
          <span className="xs faint num">{pct(goalProgress.focus)}% of daily goal</span>
        </div>
      </StatTile>
    </div>
  );
}

/* ============================================================ tasks card */

function TasksCard({ me, meSum, ctx, inputRef, className }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [storedTag, setTag] = useLocalState("sd_dash_quick_tag", "DSA");
  const tag = TAG_IDS.includes(storedTag) ? storedTag : "DSA";
  const tasks = meSum.todayTasks;
  const shown = tasks.slice(0, 6);
  const extra = tasks.length - shown.length;
  const done = meSum.today.tasksDone;
  const overdue = meSum.overdue;

  const toggle = (task, value) => {
    guard(setTaskDone(ctx, task, value), toast);
    if (value) toast({ title: `+${POINTS.task} duel points`, description: `“${task.text}” done`, tone: "success", emoji: "✅", duration: 1800 });
  };

  const submit = (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    guard(addTask(ctx, { text: t, tag }), toast);
    setText("");
  };

  const moveOverdue = () => {
    const n = overdue.length;
    guard(carryOver(ctx, overdue), toast);
    toast({ title: `Moved ${plural(n, "task")} to today`, tone: "success", emoji: "📦", duration: 2400 });
  };

  return (
    <Card
      className={cx("dash-tasks-card", className)}
      title="Today's tasks"
      icon={ListChecks}
      sub={tasks.length ? `${done} of ${tasks.length} done · daily goal ${me.goals.dailyTasks}` : "Plan your day and start scoring"}
      actions={
        <Link to="/tasks" className="btn btn-ghost btn-sm">
          View all <ArrowRight />
        </Link>
      }
    >
      {tasks.length > 0 && <ProgressBar value={tasks.length ? done / tasks.length : 0} thin className="mb-12" />}

      {overdue.length > 0 && (
        <div className="dash-overdue">
          <History size={16} />
          <span className="grow">
            <b>{overdue.length}</b> unfinished from earlier
          </span>
          <Button size="sm" variant="ghost" onClick={moveOverdue}>
            Move to today
          </Button>
        </div>
      )}

      {tasks.length === 0 ? (
        <EmptyState compact emoji="📝" title="Nothing planned for today" text={`Add a task below — every one you finish is worth ${POINTS.task} duel points.`} />
      ) : (
        <ul className="dash-tasks">
          {shown.map((t) => (
            <li key={t.id} className={cx("dash-task", t.done && "done")}>
              <Checkbox checked={t.done} onChange={(v) => toggle(t, v)} label={t.done ? `Mark “${t.text}” as not done` : `Complete “${t.text}”`} />
              {t.priority === 1 && !t.done && <span className="dash-prio" title="High priority" />}
              <span className="dash-task-text" title={t.text}>
                {t.text}
              </span>
              {t.est > 0 && <span className="xs faint num hide-narrow">{formatMinutes(t.est)}</span>}
              <Tag tag={t.tag} />
            </li>
          ))}
        </ul>
      )}
      {extra > 0 && (
        <Link to="/tasks" className="dash-more">
          +{extra} more in Daily Tasks <ArrowRight size={13} />
        </Link>
      )}

      <form className="dash-quick" onSubmit={submit}>
        <Input
          ref={inputRef}
          icon={Plus}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a task for today…"
          aria-label="New task"
          maxLength={200}
        />
        <Select value={tag} onChange={(e) => setTag(e.target.value)} options={TAG_OPTIONS} aria-label="Tag" className="dash-quick-tag" />
        <Button type="submit" variant="primary" icon={CornerDownLeft} aria-label="Add task" disabled={!text.trim()} />
      </form>
      <p className="xs faint mt-8 dash-hint">
        <span className="kbd">Enter</span> to add · <span className="kbd">N</span> to jump here from anywhere on the dashboard
      </p>
    </Card>
  );
}

/* ========================================================= progress card */

function PersonProgress({ user, sum, rival, isPartner }) {
  const metrics = [
    { id: "dsa", label: "DSA", value: sum.dsa.percent, rival: rival?.dsa.percent, detail: `${sum.dsa.solved} solved · ${pct(sum.dsa.percent)}% of targets` },
    { id: "gate", label: "GATE CS", value: sum.gate.percent, rival: rival?.gate.percent, detail: `${sum.gate.studied}/${sum.gate.total} topics` },
  ];
  return (
    <div className={cx("dash-prog-person", isPartner && "partner")}>
      <div className="row">
        <Avatar user={user} partner={isPartner} size="sm" />
        <span className="bold truncate">{user.name}</span>
        {!isPartner && <span className="xs faint">you</span>}
      </div>
      <div className="dash-prog-metrics">
        {metrics.map((m) => {
          const leads = m.rival != null && m.value > m.rival;
          return (
            <div key={m.id} className="dash-prog-metric">
              <div className="row between">
                <span className="small muted">{m.label}</span>
                <span className={cx("bold num dash-prog-pct", isPartner ? "text-partner" : "text-you")}>
                  {leads && <Crown size={12} className="dash-mini-crown" aria-label="Ahead" />}
                  {pct(m.value)}%
                </span>
              </div>
              <ProgressBar value={m.value} partner={isPartner} />
              <span className="xs faint truncate">{m.detail}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ProgressCard({ me, partner, meSum, partnerSum, className }) {
  return (
    <Card
      className={className}
      title="Overall progress"
      icon={TrendingUp}
      sub="DSA topic targets & GATE syllabus coverage"
      actions={
        <>
          <Link to="/dsa" className="btn btn-ghost btn-sm">
            DSA
          </Link>
          <Link to="/gate" className="btn btn-ghost btn-sm">
            GATE
          </Link>
        </>
      }
    >
      <div className="dash-prog">
        <PersonProgress user={me} sum={meSum} rival={partnerSum} />
        {partner && partnerSum ? (
          <PersonProgress user={partner} sum={partnerSum} rival={meSum} isPartner />
        ) : (
          <div className="dash-prog-ghost">
            <UserPlus size={16} />
            <span>Your partner's progress shows up here side-by-side once they join.</span>
          </div>
        )}
      </div>
    </Card>
  );
}

/* ============================================================ week chart */

function WeekCard({ partner, meSum, partnerSum, className }) {
  const duel = weeklyDuel(meSum.stats, partnerSum?.stats, todayKey());
  const cols = duel.days.map((d, i) => ({ key: d.day, label: WEEKDAY_SHORT[i], me: d.me, partner: d.partner, isToday: d.isToday }));
  const legend = [{ label: "You", color: "var(--you)" }];
  if (partner) legend.push({ label: partner.name, color: "var(--partner)" });
  const best = duel.days.reduce((m, d) => (d.me > m.me ? d : m), duel.days[0]);

  let sub;
  if (partner) {
    sub = (
      <>
        Days won: <span className="text-you bold">You {duel.wins.me}</span> – <span className="text-partner bold">{duel.wins.partner} {partner.name}</span>
        {duel.wins.ties > 0 && ` · ${plural(duel.wins.ties, "tie")}`}
      </>
    );
  } else sub = "Your duel points per day";

  const winnerTitle = (d) => {
    if (d.future) return `${formatDay(d.day)} · upcoming`;
    if (!d.winner) return `${formatDay(d.day)} · no points`;
    if (d.winner === "tie") return `${formatDay(d.day)} · tied`;
    return `${formatDay(d.day)} · ${d.winner === "me" ? "you won" : `${partner.name} won`}`;
  };

  return (
    <Card className={className} title="This week" icon={CalendarDays} sub={sub} actions={<Legend items={legend} />}>
      <DuelBars cols={cols} height={150} showPartner={!!partner} format={(v) => `${v} pts`} />
      {partner && (
        <div className="dash-week-winners" aria-label="Daily winners">
          {duel.days.map((d) => (
            <span key={d.day} title={winnerTitle(d)}>
              {d.winner === "me" || d.winner === "partner" ? (
                <Crown size={12} className={d.winner === "me" ? "text-you" : "text-partner"} />
              ) : (
                <i className={cx("dash-win", d.winner === "tie" && "tie", d.future && "future")} />
              )}
            </span>
          ))}
        </div>
      )}
      <div className="dash-week-foot">
        {partner ? (
          <>
            <span className="muted">
              Points <b className="text-you num">{duel.totals.me}</b> vs <b className="text-partner num">{duel.totals.partner}</b>
            </span>
            <span className={cx("bold", duel.leader === "me" && "text-you", duel.leader === "partner" && "text-partner")}>
              {duel.leader === "me" ? "You're winning the week 👑" : duel.leader === "partner" ? `${partner.name} is winning the week` : "The week is level"}
            </span>
          </>
        ) : (
          <>
            <span className="muted">
              Week total <b className="text-you num">{duel.totals.me}</b> pts
            </span>
            {best && best.me > 0 && <span className="muted">Best day: {formatDay(best.day, { weekday: "long" })}</span>}
          </>
        )}
      </div>
    </Card>
  );
}

/* =============================================================== heatmap */

const HEAT_WEEKS = 18;
const WEEKDAY_ROW_LABELS = ["Mon", "", "Wed", "", "Fri", "", ""];

function HeatmapCard({ partner, meSum, partnerSum, className }) {
  const [who, setWho] = useState("me");
  const showPartner = who === "partner" && !!partner && !!partnerSum;
  const sum = showPartner ? partnerSum : meSum;
  const days = useMemo(() => heatmapDays(sum.stats, HEAT_WEEKS), [sum.stats]);
  const months = useMemo(() => monthLabels(days), [days]);

  const past = days.filter((d) => !d.future);
  const active = past.filter((d) => d.points > 0);
  const total = active.reduce((a, d) => a + d.points, 0);
  const best = active.reduce((m, d) => (!m || d.points > m.points ? d : m), null);

  return (
    <Card
      className={className}
      title="Activity"
      icon={Activity}
      sub={`${plural(active.length, "active day")} in the last ${HEAT_WEEKS} weeks`}
      actions={
        partner ? (
          <Segmented
            value={showPartner ? "partner" : "me"}
            onChange={setWho}
            options={[
              { value: "me", label: "You" },
              { value: "partner", label: partner.name.length > 10 ? "Partner" : partner.name },
            ]}
          />
        ) : null
      }
    >
      <div className="dash-heat">
        <div className="dash-heat-wrap">
          <div className={cx("dash-heat-grid", showPartner && "partner")}>
            <span />
            <div className="dash-heat-months" aria-hidden="true">
              {months.map((m, i) => (
                <span key={i}>{m}</span>
              ))}
            </div>
            <div className="dash-heat-days" aria-hidden="true">
              {WEEKDAY_ROW_LABELS.map((l, i) => (
                <span key={i}>{l}</span>
              ))}
            </div>
            <Heatmap days={days} partner={showPartner} />
          </div>
          <div className={cx("dash-heat-legend", showPartner && "partner")} aria-hidden="true">
            Less
            {[0, 1, 2, 3, 4].map((l) => (
              <i key={l} className={`l${l}`} />
            ))}
            More
          </div>
        </div>
        <div className="dash-heat-stats">
          <div>
            <b className={cx("num", showPartner ? "text-partner" : "text-you")}>{active.length}</b>
            <span>
              active of {past.length} days
            </span>
          </div>
          <div>
            <b className="num">{total.toLocaleString("en-IN")}</b>
            <span>points earned</span>
          </div>
          <div>
            <b className="num">{best ? best.points : 0}</b>
            <span>{best ? `best day · ${formatDay(best.day, { day: "numeric", month: "short" })}` : "best day"}</span>
          </div>
          <div>
            <b className="num">{sum.streak.best}</b>
            <span>longest streak</span>
          </div>
        </div>
      </div>
    </Card>
  );
}

/* ======================================================== partner live */

function PartnerLiveCard({ partner, partnerSum, onTaunt, className }) {
  const now = useNow(1000);
  const focus = useFocus();
  const navigate = useNavigate();
  const st = partner.status || {};
  const focusing = focusingNow(st);
  const onBreak = !focusing && st.state === "break" && !!st.endsAt && st.endsAt > now;
  const online = isOnline(st);
  const presence = focusing ? "focus" : online ? "online" : null;
  const remaining = focusing || onBreak ? Math.max(0, (st.endsAt - now) / 1000) : 0;
  const t = partnerSum.today;
  const nextTask = partnerSum.todayTasks.find((x) => !x.done);

  const statusText = focusing
    ? "Focusing now"
    : onBreak
    ? "On a break"
    : online
    ? "Online now"
    : st.lastSeen
    ? `Last active ${timeAgo(st.lastSeen)}`
    : "Hasn't been online yet";
  const statusClass = focusing ? "focus" : onBreak ? "break" : online ? "online" : "away";

  const join = () => {
    // Log the session under the same subject they are working on.
    if (st.tag) focus.setTag(st.tag);
    focus.start();
    navigate("/focus");
  };

  return (
    <Card
      className={cx("dash-pl", focusing && "is-focusing", className)}
      title="Partner live"
      icon={Radio}
      actions={
        <Button size="sm" variant="ghost" icon={Megaphone} onClick={onTaunt}>
          Taunt
        </Button>
      }
    >
      <div className="dash-pl-head">
        <Avatar user={partner} partner size="lg" presence={presence} />
        <div className="grow">
          <div className="bold truncate">{partner.name}</div>
          <div className={cx("dash-pl-status", statusClass)}>
            <i />
            {statusText}
          </div>
        </div>
        <div className="right">
          <div className="dash-pl-pts num text-partner">{t.points}</div>
          <div className="xs faint">pts today</div>
        </div>
      </div>

      {(focusing || onBreak) && (
        <div className={cx("dash-pl-timer", onBreak && "break")}>
          <div className="grow">
            <div className="xs faint">{focusing ? "Working on" : "Back at it in"}</div>
            <div className="row gap-4 mt-4">
              {focusing && st.tag && <Tag tag={st.tag} />}
              <span className="truncate small bold">{focusing ? st.label || st.tag || "Deep work" : "Recharging ☕"}</span>
            </div>
          </div>
          <div className="dash-pl-clock num" aria-label="Time remaining">
            {formatClock(remaining)}
          </div>
        </div>
      )}

      <div className="dash-pl-stats">
        <div className="dash-pl-stat">
          <b className="num">
            {t.tasksDone}/{t.tasksTotal}
          </b>
          <span>Tasks</span>
        </div>
        <div className="dash-pl-stat">
          <b className="num">{t.lc}</b>
          <span>Problems</span>
        </div>
        <div className="dash-pl-stat">
          <b className="num">{formatMinutes(t.focus)}</b>
          <span>Focus</span>
        </div>
        <div className="dash-pl-stat">
          <b className="num">{partnerSum.streak.current}</b>
          <span>Streak</span>
        </div>
      </div>

      {nextTask && (
        <div className="dash-pl-next">
          <span className="xs faint">Up next for {partner.name}</span>
          <div className="row mt-4">
            <Tag tag={nextTask.tag} />
            <span className="truncate small">{nextTask.text}</span>
          </div>
        </div>
      )}

      {focusing && !focus.isActive && (
        <Button variant="partner" icon={Timer} block className="mt-12" onClick={join}>
          Focus alongside {partner.name}
        </Button>
      )}
    </Card>
  );
}

function SoloLiveCard({ teamId, className }) {
  const copy = useCopy();
  return (
    <Card className={className} title="Partner live" icon={Radio}>
      <EmptyState
        compact
        icon={UserPlus}
        title="No partner yet"
        text="Once they join you'll see when they're online, what they're focusing on and how their day is going."
        action={
          <Button size="sm" icon={Link2} onClick={() => copy(inviteLink(teamId), "Invite link copied")}>
            Copy invite link
          </Button>
        }
      />
    </Card>
  );
}

/* ============================================================== revision */

function RevisionCard({ meSum, className }) {
  const due = meSum.dueCards;
  const n = due.length;
  return (
    <Link to="/revision" className={cx("card tight interactive dash-rev", n > 0 && "has-due", className)}>
      <span className="dash-rev-icon">
        <Brain />
        {n > 0 && <span className="badge dash-rev-badge">{n > 99 ? "99+" : n}</span>}
      </span>
      <div className="grow">
        <div className="bold">{n ? `${plural(n, "card")} due for revision` : "Revision all caught up ✨"}</div>
        <div className="xs faint truncate">
          {n ? `+${n * POINTS.review} pts waiting · ${due.slice(0, 3).map((c) => c.title).join(" · ")}` : "Cards show up here on the day they're due."}
        </div>
      </div>
      <span className="dash-rev-cta">
        {n ? "Review" : "Open"} <ArrowRight size={14} />
      </span>
    </Link>
  );
}

/* ========================================================== today's plan */

function PlanCard({ me, className }) {
  const now = useNow(60000);
  const date = new Date(now);
  const wd = weekdayIndex(dayKey(date));
  const nowMin = date.getHours() * 60 + date.getMinutes();

  const items = me.schedule
    .map((r) => ({ id: r.id, label: r.label, what: String(r.cells[wd] || "").trim() }))
    .filter((r) => r.what)
    .map((r) => {
      const slot = parseSlot(r.label) || parseSlot(r.what);
      const state = slot ? (nowMin >= slot.end ? "past" : nowMin >= slot.start ? "now" : "upcoming") : null;
      return { ...r, state };
    });
  const hasNow = items.some((i) => i.state === "now");
  const nextId = hasNow ? null : items.find((i) => i.state === "upcoming")?.id;

  return (
    <Card
      className={className}
      title={`Today's plan · ${WEEKDAY_SHORT[wd]}`}
      icon={CalendarClock}
      actions={
        <Link to="/schedule" className="btn btn-ghost btn-sm">
          Edit
        </Link>
      }
    >
      {items.length === 0 ? (
        <EmptyState
          compact
          emoji="🗓️"
          title={`Nothing scheduled for ${WEEKDAY_SHORT[wd]}`}
          text="Fill in your weekly timetable and today's slots show up here."
          action={
            <Link to="/schedule" className="btn btn-secondary btn-sm">
              Open schedule
            </Link>
          }
        />
      ) : (
        <ul className="dash-plan">
          {items.map((r) => (
            <li key={r.id} className={cx("dash-plan-row", r.state === "past" && "past", r.state === "now" && "now")} style={{ "--c": tagColor(guessTag(r.what)) }}>
              <span className="dash-plan-bar" />
              <span className="dash-plan-time truncate" title={r.label}>
                {r.label || "—"}
              </span>
              <span className="dash-plan-what truncate" title={r.what}>
                {r.what}
              </span>
              {r.state === "now" && <span className="badge you">Now</span>}
              {r.id === nextId && <span className="xs faint">Next</span>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ============================================================== activity */

function ActivityCard({ feed, me, partner, uid, className }) {
  useNow(60000); // keep the relative times fresh
  const items = feed.slice(0, 6);
  return (
    <Card
      className={className}
      title="Recent activity"
      icon={History}
      actions={
        <Link to="/battle" className="btn btn-ghost btn-sm">
          Battle <ArrowRight />
        </Link>
      }
    >
      {items.length === 0 ? (
        <EmptyState compact emoji="🌱" title="No activity yet" text="Finish a task, log a problem or run a focus session — it shows up here for both of you." />
      ) : (
        <ul className="dash-feed">
          {items.map((f) => {
            const mine = f.uid === uid;
            const who = mine ? me : f.uid === partner?.uid ? partner : null;
            return (
              <li key={f.id} className="dash-feed-item">
                <Avatar user={who || { name: "?" }} partner={!mine} size="sm" />
                <div className="grow">
                  <div className="dash-feed-text">
                    <b className={mine ? "text-you" : "text-partner"}>{mine ? "You" : who?.name || "Former partner"}</b> {f.text}
                  </div>
                  <div className="dash-feed-meta">
                    <span>{FEED_EMOJI[f.type] || "•"}</span>
                    <span>{timeAgo(f.time)}</span>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/* ================================================================== page */

export default function Dashboard() {
  const { me, partner, meSum, partnerSum, ctx, teamId, uid, exams, feed, taunts } = useTeam();
  const now = useNow(60000);
  const [examModal, setExamModal] = useState(null); // null | { name }
  const [tauntOpen, setTauntOpen] = useState(false);
  const inputRef = useRef(null);

  const focusQuickAdd = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.focus({ preventScroll: true });
  }, []);
  useHotkey("n", focusQuickAdd, !examModal && !tauntOpen);

  const openExams = useCallback((name = "") => setExamModal({ name }), []);
  const openTaunt = useCallback(() => setTauntOpen(true), []);

  if (!me || !meSum) return null;

  const nudge = nudgeFor(me, meSum);

  return (
    <div className="page dash">
      <PageHeader
        title={
          <>
            {greeting(new Date(now))}, <span className="text-you">{me.name}</span>
          </>
        }
        sub={formatLongDate()}
        actions={
          <>
            <Button icon={Plus} onClick={focusQuickAdd}>
              Add task
            </Button>
            <FocusAction />
          </>
        }
      >
        <p className="dash-nudge">
          <span aria-hidden="true">{nudge.emoji}</span>
          {nudge.text}
        </p>
      </PageHeader>

      <div className="dash-body">
        <div className="dash-top">
          <ExamHero exams={exams} onManage={() => openExams("")} onAdd={openExams} />
          {partner && partnerSum ? (
            <DuelCard me={me} partner={partner} meSum={meSum} partnerSum={partnerSum} onTaunt={openTaunt} />
          ) : (
            <InviteCard me={me} meSum={meSum} teamId={teamId} />
          )}
        </div>

        <StatTiles me={me} meSum={meSum} partner={partner} partnerSum={partnerSum} />

        <div className="dash-cols">
          <div className="dash-col">
            <TasksCard className="dash-o1" me={me} meSum={meSum} ctx={ctx} inputRef={inputRef} />
            <WeekCard className="dash-o3" partner={partner} meSum={meSum} partnerSum={partnerSum} />
            <HeatmapCard className="dash-o7" partner={partner} meSum={meSum} partnerSum={partnerSum} />
          </div>
          <div className="dash-col">
            {partner && partnerSum ? (
              <PartnerLiveCard className="dash-o2" partner={partner} partnerSum={partnerSum} onTaunt={openTaunt} />
            ) : (
              <SoloLiveCard className="dash-o2" teamId={teamId} />
            )}
            <ProgressCard className="dash-o4" me={me} partner={partner} meSum={meSum} partnerSum={partnerSum} />
            <RevisionCard className="dash-o5" meSum={meSum} />
            <PlanCard className="dash-o6" me={me} />
            <ActivityCard className="dash-o8" feed={feed} me={me} partner={partner} uid={uid} />
          </div>
        </div>
      </div>

      {examModal && (
        <ExamsModal
          onClose={() => setExamModal(null)}
          exams={exams}
          ctx={ctx}
          initialName={examModal.name}
          partnerName={partner?.name}
        />
      )}
      {tauntOpen && partner && (
        <TauntModal onClose={() => setTauntOpen(false)} me={me} partner={partner} ctx={ctx} taunts={taunts} uid={uid} />
      )}
    </div>
  );
}
