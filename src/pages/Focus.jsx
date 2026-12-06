// Focus — the global Pomodoro timer (state lives in useFocus), partner presence,
// today's focus goal, the weekly focus duel and a session log.
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import {
  Play,
  Pause,
  Square,
  SkipForward,
  Coffee,
  Settings2,
  Plus,
  Trash2,
  Target,
  Crown,
  History,
  Volume2,
  VolumeX,
  Eye,
  UserPlus,
  Users,
  Swords,
  ChartColumn,
  BellRing,
  Check,
  ListChecks,
} from "lucide-react";
import { useTeam } from "../context/TeamContext";
import { useFocus } from "../context/FocusContext";
import { useToast, useConfirm } from "../context/FeedbackContext";
import * as A from "../lib/actions";
import { TAGS, POINTS, FOCUS_PRESETS, tagColor } from "../lib/constants";
import {
  todayKey,
  toDayKey,
  weekDays,
  WEEKDAY_SHORT,
  formatClock,
  formatMinutes,
  formatTime,
  formatDay,
  relativeDayLabel,
  timeAgo,
} from "../lib/dates";
import { isOnline, statFor } from "../lib/selectors";
import { useNow, useHotkey, useCopy, inviteLink } from "../lib/hooks";
import {
  Button,
  IconButton,
  Card,
  PageHeader,
  Field,
  Input,
  Select,
  Switch,
  Segmented,
  Chip,
  Tag,
  Ring,
  Avatar,
  DualBar,
  DuelBars,
  EmptyState,
  Modal,
  Legend,
  cx,
} from "../components/ui";
import "./Focus.css";

/* --------------------------------------------------------------- helpers */

const EMPTY = [];
const TAG_OPTIONS = TAGS.map((t) => ({ value: t.id, label: t.label }));
const QUICK_MINUTES = [15, 25, 45, 60, 90];
const BREAK_TIPS = [
  "Stand up, stretch and refill your water 💧",
  "Look at something 20 ft away for 20 seconds 👀",
  "Quick walk — leave the phone on the desk 🚶",
  "Breathe. The next block is yours 🧘",
];
const PHASE_META = {
  idle: { label: "Ready", color: "var(--you)" },
  focus: { label: "Focus", color: "var(--you)" },
  short: { label: "Short break", color: "var(--info)" },
  long: { label: "Long break", color: "var(--info)" },
};

const ptsFor = (min) => Math.round((Number(min) || 0) * POINTS.focusPerMin);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/* Compact layout flag (phones) — drives the timer ring size. */
const COMPACT_MQ = "(max-width: 560px)";
function subscribeCompact(cb) {
  const mq = window.matchMedia(COMPACT_MQ);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const getCompact = () => window.matchMedia(COMPACT_MQ).matches;
const getCompactServer = () => false;
function useCompact() {
  return useSyncExternalStore(subscribeCompact, getCompact, getCompactServer);
}

/* ----------------------------------------------------------- timer card */

function SessionDots({ completed, every, phase }) {
  const n = Math.min(Math.max(2, Number(every) || 4), 12);
  let filled = (completed || 0) % n;
  if (phase === "long" && filled === 0 && completed > 0) filled = n;
  return (
    <div className="focus-dots" role="img" aria-label={`${filled} of ${n} sessions done before the long break`}>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={cx("focus-dot", i < filled && "done", phase === "focus" && i === filled && "current")} />
      ))}
    </div>
  );
}

function ControlButton({ icon: Icon, label, main, danger, onClick, title }) {
  return (
    <button type="button" className={cx("focus-ctrl", main && "main", danger && "danger")} onClick={onClick} title={title || label}>
      <span className="focus-ctrl-btn">
        <Icon />
      </span>
      <span className="focus-ctrl-label">{label}</span>
    </button>
  );
}

function TimerCard({ f, compact, ctx, partnerName, openTasks, onOpenSettings }) {
  const toast = useToast();
  const isBreak = f.phase === "short" || f.phase === "long";
  const meta = PHASE_META[f.phase] || PHASE_META.idle;
  const paused = f.isActive && !f.running;
  const fresh = f.notStarted ?? (paused && f.progress < 0.001);
  const elapsedMin = Math.floor(Math.max(0, f.totalSec - f.remainingSec) / 60);
  const sessionMin = Math.round(f.totalSec / 60);
  const label = f.label || "";

  let status;
  if (!f.isActive) status = { text: "Ready when you are", cls: "idle" };
  else if (fresh) status = { text: `Up next · ${meta.label}`, cls: "next" };
  else if (paused) status = { text: "Paused", cls: "paused" };
  else if (isBreak) status = { text: "On a break", cls: "break" };
  else status = { text: "Focusing", cls: "live" };

  let ringSub;
  if (!f.isActive) ringSub = `${f.durations.focus} min session`;
  else if (f.running && f.endsAt) ringSub = `Ends at ${formatTime(f.endsAt)}`;
  else if (fresh) ringSub = `${sessionMin} min ${isBreak ? "break" : "focus"}`;
  else ringSub = `${elapsedMin} of ${sessionMin} min done`;

  /* Push the current label/tag to the partner's view while a focus block runs. */
  const syncStatus = () => {
    if (f.running && f.phase === "focus" && ctx?.teamId) {
      A.setStatus(ctx, { state: "focus", tag: f.tag, label: label.trim(), endsAt: f.endsAt });
    }
  };

  const handleStop = () => {
    const wasFocus = f.phase === "focus";
    f.stop({ save: true });
    if (!wasFocus) toast({ title: "Break ended", description: "Timer reset — start focusing when you're ready.", emoji: "☕", duration: 2600 });
    else if (elapsedMin < 1) toast({ title: "Timer stopped", description: "Sessions under a minute aren't logged.", tone: "warn", emoji: "⏹️" });
  };

  const handleSkip = () => {
    if (f.phase === "focus") {
      const next = (f.completedInSet + 1) % f.longEvery === 0 ? "long break" : "short break";
      toast({
        title: `Skipped to your ${next}`,
        description: elapsedMin >= 1 ? `Logged ${elapsedMin} min · +${ptsFor(elapsedMin)} duel points` : "Under a minute in — nothing logged.",
        emoji: "⏭️",
      });
    } else {
      toast({ title: "Break skipped", description: "Straight back to focus 💪", emoji: "⏭️", duration: 2600 });
    }
    f.skip();
  };

  const onLabelKey = (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (!f.isActive) f.start();
    else syncStatus();
    e.currentTarget.blur();
  };

  const pickTask = (e) => {
    const task = openTasks.find((t) => t.id === e.target.value);
    if (!task) return;
    f.setLabel(task.text.slice(0, 80));
    // setTag re-broadcasts (with the new label) while the timer runs.
    f.setTag(TAGS.some((t) => t.id === task.tag) ? task.tag : f.tag);
    toast({ title: "Locked in on", description: task.text, emoji: "🎯", duration: 2200 });
  };

  const presetOptions = f.presets.map((p) => ({ value: p.id, label: compact ? p.label : `${p.label} · ${p.focus}m` }));
  if (f.presetId === "custom") presetOptions.push({ value: "custom", label: `Custom · ${f.durations.focus}m` });

  const note = isBreak ? (
    BREAK_TIPS[(f.completedInSet || 0) % BREAK_TIPS.length]
  ) : (
    <>
      Finish this session for <b className="text-you">+{ptsFor(f.isActive ? sessionMin : f.durations.focus)} duel points</b>
    </>
  );

  return (
    <Card
      className={cx(
        "focus-timer",
        isBreak && "is-break",
        f.running && "is-running",
        paused && !fresh && "is-paused"
      )}
    >
      <div className="focus-timer-top">
        <div className="focus-presets">
          <Segmented value={f.presetId} onChange={(v) => (v === "custom" ? onOpenSettings() : f.setPreset(v))} options={presetOptions} />
        </div>
        <div className="row gap-4">
          <IconButton icon={f.sound ? Volume2 : VolumeX} label={f.sound ? "Mute the end-of-phase chime" : "Turn the chime on"} onClick={() => f.setSound(!f.sound)} />
          <IconButton icon={Settings2} label="Timer settings" onClick={onOpenSettings} />
        </div>
      </div>

      <span className={cx("focus-status", status.cls)}>
        <i />
        {status.text}
      </span>

      <div className="focus-ring-wrap">
        <Ring value={f.progress} size={compact ? 232 : 288} stroke={compact ? 11 : 13} color={meta.color} className="focus-ring">
          <span className="focus-phase">{meta.label}</span>
          <span className="focus-clock" aria-live="off">
            {formatClock(f.remainingSec)}
          </span>
          <span className="focus-ring-sub">{ringSub}</span>
          <SessionDots completed={f.completedInSet} every={f.longEvery} phase={f.phase} />
        </Ring>
      </div>

      {!f.isActive ? (
        <div className="focus-controls">
          <Button variant="primary" size="lg" icon={Play} onClick={() => f.start()}>
            Start focus
          </Button>
          <Button variant="secondary" size="lg" icon={Coffee} onClick={() => f.start("short")}>
            Start break
          </Button>
        </div>
      ) : (
        <div className="focus-controls">
          <ControlButton icon={Square} label="Stop" danger onClick={handleStop} title={f.phase === "focus" ? "Stop and save the minutes so far" : "End the break"} />
          <ControlButton
            icon={f.running ? Pause : Play}
            label={f.running ? "Pause" : fresh ? `Start ${isBreak ? "break" : "focus"}` : "Resume"}
            main
            onClick={() => (f.running ? f.pause() : f.resume())}
          />
          <ControlButton icon={SkipForward} label="Skip" onClick={handleSkip} title={isBreak ? "Skip the break" : "Skip to the break (logs minutes so far)"} />
        </div>
      )}

      <div className="stack tight center">
        <p className="focus-note">{note}</p>
        <p className="focus-hint">
          <span className="kbd">Space</span> to {f.running ? "pause" : f.isActive && !fresh ? "resume" : "start"} ·{" "}
          {f.durations.focus}m focus · {f.durations.short}m / {f.durations.long}m breaks · long break every {f.longEvery}
        </p>
      </div>

      <div className="focus-intent">
        <div className="row between wrap">
          <span className="section-label">What are you working on?</span>
          {partnerName && f.phase === "focus" && f.running && (
            <span className="xs faint row gap-4">
              <Eye size={12} /> {partnerName} can see this
            </span>
          )}
        </div>
        <div className="focus-intent-grid">
          <div className="focus-tag-select" style={{ "--c": tagColor(f.tag) }}>
            <Select aria-label="Session tag" value={f.tag} onChange={(e) => f.setTag(e.target.value)} options={TAG_OPTIONS} />
          </div>
          <Input
            aria-label="Session label"
            placeholder={f.isActive ? "e.g. Graphs — Dijkstra practice" : "e.g. OS deadlocks — press Enter to start"}
            value={label}
            maxLength={80}
            onChange={(e) => f.setLabel(e.target.value)}
            onKeyDown={onLabelKey}
            onBlur={syncStatus}
          />
        </div>
        <div className="focus-task-pick">
          <ListChecks size={15} />
          <Select
            aria-label="Pick from today's tasks"
            value=""
            onChange={pickTask}
            disabled={!openTasks.length}
            options={[
              { value: "", label: openTasks.length ? `Pick from today's tasks (${openTasks.length} open)` : "No open tasks for today" },
              ...openTasks.map((t) => ({ value: t.id, label: `${t.tag} · ${t.text}` })),
            ]}
          />
        </div>
      </div>
    </Card>
  );
}

/* ----------------------------------------------------------- buddy card */

function BuddyCard({ partner, myToday, theirToday, teamId, canJoin, onJoin }) {
  const now = useNow(1000);
  const copy = useCopy();

  if (!partner) {
    return (
      <Card title="Focus buddy" icon={Users}>
        <EmptyState
          emoji="🤝"
          title="Focus side by side"
          text="Invite your study partner to see when they're locked in — and race them for focus minutes every day."
          action={
            <Button variant="soft" icon={UserPlus} onClick={() => copy(inviteLink(teamId), "Invite link copied")}>
              Copy invite link
            </Button>
          }
        />
      </Card>
    );
  }

  const st = partner.status || {};
  const live = !!st.endsAt && st.endsAt > now;
  const focusing = st.state === "focus" && live;
  const onBreak = st.state === "break" && live;
  const online = isOnline(st);
  const presence = focusing ? "focus" : online ? "online" : null;

  let statusText;
  if (focusing) {
    statusText = st.label ? (
      <>
        Focusing on <b>{st.label}</b>
      </>
    ) : (
      "In a focus session"
    );
  } else if (onBreak) statusText = "On a break";
  else if (online) statusText = "Online · not focusing";
  else statusText = st.lastSeen ? `Idle · last active ${timeAgo(st.lastSeen)}` : "Hasn't been online yet";

  const diff = myToday - theirToday;
  const leader = diff > 0 ? "me" : diff < 0 ? "partner" : null;
  let leadText;
  if (!myToday && !theirToday) leadText = "No focus logged yet today — first to start sets the pace.";
  else if (leader === "me") leadText = `You're ${formatMinutes(diff)} ahead today. Keep the gap.`;
  else if (leader === "partner") leadText = `${partner.name} leads by ${formatMinutes(-diff)} — time to lock in.`;
  else leadText = "Dead even. The next session takes the lead.";

  return (
    <Card title="Focus buddy" icon={Users} className={cx("focus-buddy", focusing && "is-live")}>
      <div className="focus-buddy-head">
        <Avatar user={partner} partner size="lg" presence={presence} />
        <div className="grow">
          <div className="bold truncate">{partner.name}</div>
          <div className="small muted focus-buddy-status">{statusText}</div>
        </div>
        {(focusing || onBreak) && (
          <div className={cx("focus-buddy-clock", onBreak && "break")}>
            <span className="num">{formatClock((st.endsAt - now) / 1000)}</span>
            <span className="xs faint">left</span>
          </div>
        )}
      </div>

      {focusing && (st.tag || canJoin) && (
        <div className="row between wrap mt-12">
          {st.tag ? <Tag tag={st.tag} dot /> : <span />}
          {canJoin && (
            <Button size="sm" variant="soft" icon={Swords} onClick={onJoin}>
              Focus with {partner.name}
            </Button>
          )}
        </div>
      )}

      <div className="focus-buddy-duel">
        <span className="section-label">Focus today</span>
        <div className="focus-buddy-scores">
          <span className="focus-buddy-score text-you">
            {leader === "me" && <Crown size={14} className="focus-crown" aria-label="Leading" />}
            You <b className="num">{formatMinutes(myToday)}</b>
          </span>
          <span className="focus-vs">VS</span>
          <span className="focus-buddy-score text-partner right">
            <b className="num">{formatMinutes(theirToday)}</b> <span className="truncate">{partner.name}</span>
            {leader === "partner" && <Crown size={14} className="focus-crown" aria-label="Leading" />}
          </span>
        </div>
        <DualBar me={myToday} partner={theirToday} />
        <p className="xs faint">{leadText}</p>
      </div>
    </Card>
  );
}

/* ----------------------------------------------------------- today card */

function MiniStat({ label, value, tone }) {
  return (
    <div className={cx("focus-mini", tone)}>
      <span>{label}</span>
      <b className="num">{value}</b>
    </div>
  );
}

function TodayCard({ minutes, goal, sessions, sessionLength }) {
  const pct = goal ? Math.min(1, minutes / goal) : 0;
  const longest = sessions.reduce((a, s) => Math.max(a, Number(s.minutes) || 0), 0);
  const left = Math.max(0, goal - minutes);
  const more = Math.ceil(left / Math.max(1, sessionLength));

  return (
    <Card title="Today" icon={Target} sub={goal ? `Daily focus goal · ${formatMinutes(goal)}` : "No daily focus goal set"}>
      <div className="focus-today">
        <Ring value={pct} size={112} stroke={10}>
          <span className="focus-today-big num">{formatMinutes(minutes)}</span>
          <span className="xs faint">{goal ? `${Math.round(pct * 100)}% of goal` : "focused"}</span>
        </Ring>
        <div className="focus-today-stats">
          <MiniStat label="Sessions" value={sessions.length} />
          <MiniStat label="Duel points" value={`+${ptsFor(minutes)}`} tone="you" />
          <MiniStat label="Longest" value={longest ? formatMinutes(longest) : "—"} />
        </div>
      </div>
      <div className={cx("focus-today-note", goal && left === 0 && "done")}>
        {!goal ? (
          <>
            Set a daily focus goal in <Link to="/settings" className="text-you bold">Settings</Link> to track it here.
          </>
        ) : left > 0 ? (
          `${formatMinutes(left)} to go — about ${plural(more, "more session")}.`
        ) : (
          "Daily focus goal smashed 🎉 Anything extra is bonus points."
        )}
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------ week card */

function WeekCard({ meSum, partnerSum, partner, today }) {
  const days = weekDays(today);
  const cols = days.map((day, i) => ({
    key: day,
    label: WEEKDAY_SHORT[i],
    me: statFor(meSum.stats, day).focus,
    partner: partnerSum ? statFor(partnerSum.stats, day).focus : 0,
    isToday: day === today,
  }));
  const mine = meSum.week.focus;
  const theirs = partnerSum?.week.focus || 0;
  const elapsed = Math.max(1, days.filter((d) => d <= today).length);
  const best = cols.reduce((b, c) => (c.me > b.me ? c : b), cols[0]);
  const legend = [{ label: "You", color: "var(--you)" }];
  if (partner) legend.push({ label: partner.name, color: "var(--partner)" });

  return (
    <Card title="This week" icon={ChartColumn} sub="Focus minutes per day" actions={<Legend items={legend} />}>
      {partner ? (
        <div className="focus-week-duel">
          <div className="focus-week-side you">
            <span className="xs muted">You</span>
            <b className="num">
              {formatMinutes(mine)}
              {mine > theirs && <Crown size={16} className="focus-crown" aria-label="Leading" />}
            </b>
          </div>
          <span className="vs-badge">VS</span>
          <div className="focus-week-side partner">
            <span className="xs muted truncate">{partner.name}</span>
            <b className="num">
              {theirs > mine && <Crown size={16} className="focus-crown" aria-label="Leading" />}
              {formatMinutes(theirs)}
            </b>
          </div>
        </div>
      ) : (
        <div className="focus-week-solo">
          <MiniStat label="This week" value={formatMinutes(mine)} tone="you" />
          <MiniStat label="Daily avg" value={formatMinutes(mine / elapsed)} />
          <MiniStat label="Last week" value={formatMinutes(meSum.lastWeek.focus)} />
        </div>
      )}
      <DuelBars cols={cols} height={150} showPartner={!!partner} format={formatMinutes} />
      <div className="focus-week-foot xs faint">
        <span>Daily avg {formatMinutes(mine / elapsed)}</span>
        <span>Best day {best.me ? `${best.label} · ${formatMinutes(best.me)}` : "—"}</span>
        <span>Last week {formatMinutes(meSum.lastWeek.focus)}</span>
      </div>
    </Card>
  );
}

/* ---------------------------------------------------------- session log */

function SessionLog({ groups, totalMin, totalCount, visibleDays, onMore, onDelete, onLog }) {
  const shown = groups.slice(0, visibleDays);
  return (
    <Card
      title="Session log"
      icon={History}
      sub={totalCount ? `${plural(totalCount, "session")} · ${formatMinutes(totalMin)} all time` : "Every finished session lands here"}
      actions={
        <Button size="sm" variant="ghost" icon={Plus} onClick={onLog}>
          Log manually
        </Button>
      }
    >
      {groups.length === 0 ? (
        <EmptyState
          emoji="⏱️"
          title="No sessions yet"
          text="Start the timer or log a session you did offline — every minute counts toward today's duel."
          action={
            <Button size="sm" icon={Plus} onClick={onLog}>
              Log a session
            </Button>
          }
        />
      ) : (
        <div className="focus-log">
          {shown.map((g) => (
            <div key={g.day} className="focus-log-day">
              <div className="focus-log-head">
                <span className="bold small">{relativeDayLabel(g.day)}</span>
                <span className="xs faint num">
                  {plural(g.items.length, "session")} · {formatMinutes(g.total)} · +{ptsFor(g.total)} pts
                </span>
              </div>
              <div className="list">
                {g.items.map((s) => (
                  <div key={s.id} className="list-item hoverable focus-log-row">
                    <span className="focus-log-time">{s.start ? formatTime(s.start) : "—"}</span>
                    <span className="focus-log-min">{Number(s.minutes) || 0}m</span>
                    <Tag tag={s.tag || "Other"} />
                    <span className="grow truncate small">{s.label || <span className="faint">Untitled session</span>}</span>
                    <div className="actions">
                      <IconButton icon={Trash2} label="Delete session" danger size="sm" onClick={() => onDelete(s)} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {groups.length > visibleDays && (
            <Button variant="ghost" size="sm" block onClick={onMore}>
              Show older days ({groups.length - visibleDays} more)
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

/* --------------------------------------------------------------- modals */

function LogSessionModal({ ctx, defaultTag, onClose }) {
  const toast = useToast();
  const [minutes, setMinutes] = useState("25");
  const [tag, setTag] = useState(TAGS.some((t) => t.id === defaultTag) ? defaultTag : "DSA");
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const m = Math.round(Number(minutes));

  const submit = (e) => {
    e.preventDefault();
    if (!Number.isFinite(m) || m < 1) {
      setError("Enter at least 1 minute.");
      return;
    }
    if (m > 600) {
      setError("That's over 10 hours — log it as separate sessions.");
      return;
    }
    A.logFocusSession(ctx, { minutes: m, tag, label: label.trim() });
    toast({ title: `Logged ${m} min of focus`, description: `+${ptsFor(m)} duel points added to today`, tone: "success", emoji: "⏱️" });
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Log a focus session"
      desc="Studied away from the timer? Add it here — it counts toward today's duel."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="focus-log-form" icon={Check}>
            Log session
          </Button>
        </>
      }
    >
      <form id="focus-log-form" className="stack" onSubmit={submit} noValidate>
        <Field label="Minutes" error={error} hint={Number.isFinite(m) && m > 0 ? `Worth +${ptsFor(m)} duel points` : "How long did you focus?"}>
          {(id) => (
            <Input
              id={id}
              type="number"
              min={1}
              max={600}
              inputMode="numeric"
              autoFocus
              value={minutes}
              invalid={!!error}
              onChange={(e) => {
                setMinutes(e.target.value);
                setError("");
              }}
            />
          )}
        </Field>
        <div className="row wrap gap-4" role="group" aria-label="Quick durations">
          {QUICK_MINUTES.map((q) => (
            <Chip
              key={q}
              active={m === q}
              onClick={() => {
                setMinutes(String(q));
                setError("");
              }}
            >
              {q}m
            </Chip>
          ))}
        </div>
        <div className="focus-form-grid">
          <Field label="Tag">{(id) => <Select id={id} value={tag} onChange={(e) => setTag(e.target.value)} options={TAG_OPTIONS} />}</Field>
          <Field label="What did you work on?">
            {(id) => <Input id={id} value={label} maxLength={80} placeholder="e.g. CN — subnetting PYQs" onChange={(e) => setLabel(e.target.value)} />}
          </Field>
        </div>
      </form>
    </Modal>
  );
}

function SettingRow({ title, text, control }) {
  return (
    <div className="focus-setting">
      <div className="grow">
        <div className="bold small">{title}</div>
        <div className="xs faint">{text}</div>
      </div>
      {control}
    </div>
  );
}

const clampInt = (v, lo, hi, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(hi, Math.max(lo, n)) : fallback;
};

function SettingsModal({ f, onClose }) {
  const toast = useToast();
  const [form, setForm] = useState(() => ({
    focus: String(f.durations.focus),
    short: String(f.durations.short),
    long: String(f.durations.long),
    longEvery: String(f.longEvery),
  }));
  const [autoStart, setAutoStart] = useState(!!f.autoStart);
  const [sound, setSound] = useState(!!f.sound);
  const [perm, setPerm] = useState(() => (typeof Notification === "undefined" ? "unsupported" : Notification.permission));
  const set = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));

  const askPermission = async () => {
    try {
      const result = await Notification.requestPermission();
      setPerm(result);
      if (result === "granted") toast({ title: "Notifications on", description: "We'll ping you when a session ends.", tone: "success", emoji: "🔔" });
    } catch {
      setPerm("denied");
    }
  };

  const save = (e) => {
    e.preventDefault();
    const next = {
      focus: clampInt(form.focus, 1, 180, f.durations.focus),
      short: clampInt(form.short, 1, 60, f.durations.short),
      long: clampInt(form.long, 1, 90, f.durations.long),
    };
    const changed = next.focus !== f.durations.focus || next.short !== f.durations.short || next.long !== f.durations.long;
    if (changed) {
      const preset = FOCUS_PRESETS.find((p) => p.focus === next.focus && p.short === next.short && p.long === next.long);
      if (preset) f.setPreset(preset.id);
      else f.setDurations(next);
    }
    const every = clampInt(form.longEvery, 2, 12, f.longEvery);
    if (every !== f.longEvery) f.setLongEvery(every);
    if (autoStart !== !!f.autoStart) f.setAutoStart(autoStart);
    if (sound !== !!f.sound) f.setSound(sound);
    toast({ title: "Timer settings saved", description: f.isActive && changed ? "New durations apply from the next phase." : undefined, tone: "success", emoji: "⚙️", duration: 2600 });
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Timer settings"
      desc="Tune the rhythm. Every focused minute is worth 0.4 duel points."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="focus-settings-form" icon={Check}>
            Save settings
          </Button>
        </>
      }
    >
      <form id="focus-settings-form" className="stack" onSubmit={save} noValidate>
        <div className="row wrap gap-4" role="group" aria-label="Presets">
          {FOCUS_PRESETS.map((p) => (
            <Chip
              key={p.id}
              active={Number(form.focus) === p.focus && Number(form.short) === p.short && Number(form.long) === p.long}
              onClick={() => setForm((prev) => ({ ...prev, focus: String(p.focus), short: String(p.short), long: String(p.long) }))}
            >
              {p.label} · {p.focus}/{p.short}/{p.long}
            </Chip>
          ))}
        </div>
        <div className="focus-settings-grid">
          <Field label="Focus" hint={`min · +${ptsFor(clampInt(form.focus, 1, 180, 0))} pts`}>
            {(id) => <Input id={id} type="number" inputMode="numeric" min={1} max={180} value={form.focus} onChange={set("focus")} autoFocus />}
          </Field>
          <Field label="Short break" hint="min">
            {(id) => <Input id={id} type="number" inputMode="numeric" min={1} max={60} value={form.short} onChange={set("short")} />}
          </Field>
          <Field label="Long break" hint="min">
            {(id) => <Input id={id} type="number" inputMode="numeric" min={1} max={90} value={form.long} onChange={set("long")} />}
          </Field>
        </div>
        <Field label="Long break every" hint="focus sessions (2–12)">
          {(id) => <Input id={id} type="number" inputMode="numeric" min={2} max={12} value={form.longEvery} onChange={set("longEvery")} />}
        </Field>
        <div className="divider" style={{ margin: "2px 0" }} />
        <SettingRow
          title="Auto-start next phase"
          text="Roll straight from focus into your break and back again."
          control={<Switch checked={autoStart} onChange={setAutoStart} label="Auto-start next phase" />}
        />
        <SettingRow title="Chime when a phase ends" text="A soft three-note chime." control={<Switch checked={sound} onChange={setSound} label="Chime when a phase ends" />} />
        <SettingRow
          title="Desktop notifications"
          text="Get pinged when a session ends while this tab is in the background."
          control={
            perm === "granted" ? (
              <Tag color="var(--you)" dot>
                On
              </Tag>
            ) : perm === "denied" ? (
              <span className="xs faint">Blocked in browser</span>
            ) : perm === "unsupported" ? (
              <span className="xs faint">Not supported</span>
            ) : (
              <Button size="sm" icon={BellRing} onClick={askPermission}>
                Enable
              </Button>
            )
          }
        />
      </form>
    </Modal>
  );
}

/* ----------------------------------------------------------------- page */

function FocusPage({ team }) {
  const { me, partner, meSum, partnerSum, ctx, teamId } = team;
  const f = useFocus();
  const toast = useToast();
  const confirm = useConfirm();
  const compact = useCompact();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [visibleDays, setVisibleDays] = useState(5);
  const today = todayKey();

  const groups = useMemo(() => {
    const map = new Map();
    for (const s of me.focus) {
      const day = s.day || toDayKey(s.start) || today;
      if (!map.has(day)) map.set(day, { day, items: [], total: 0 });
      const g = map.get(day);
      g.items.push(s.day ? s : { ...s, day });
      g.total += Number(s.minutes) || 0;
    }
    return [...map.values()].sort((a, b) => b.day.localeCompare(a.day));
  }, [me.focus, today]);

  const totalMin = useMemo(() => groups.reduce((a, g) => a + g.total, 0), [groups]);
  const todaySessions = groups.find((g) => g.day === today)?.items ?? EMPTY;
  const openTasks = useMemo(() => meSum.todayTasks.filter((t) => !t.done), [meSum.todayTasks]);

  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const closeLog = useCallback(() => setLogOpen(false), []);

  const toggleTimer = () => {
    if (!f.isActive) f.start();
    else if (f.running) f.pause();
    else f.resume();
  };
  useHotkey(" ", toggleTimer, !settingsOpen && !logOpen && !confirming);

  const joinPartner = () => {
    f.start();
    toast({ title: "Game on ⚔️", description: `You're focusing alongside ${partner?.name || "your partner"}.`, tone: "you", emoji: "🎧" });
  };

  const deleteSession = async (s) => {
    setConfirming(true);
    const ok = await confirm({
      title: "Delete this focus session?",
      body: `${s.minutes} min${s.label ? ` · ${s.label}` : ""} on ${formatDay(s.day)} will be removed and its ${ptsFor(s.minutes)} duel points taken back.`,
      confirmText: "Delete session",
      danger: true,
    });
    setConfirming(false);
    if (!ok) return;
    try {
      await A.deleteFocusSession(ctx, s);
      toast({ title: "Session deleted", description: `−${ptsFor(s.minutes)} duel points`, emoji: "🗑️", duration: 2600 });
    } catch (err) {
      toast({ title: "Couldn't delete the session", description: err?.message, tone: "danger" });
    }
  };

  return (
    <div className="page focus-page">
      <PageHeader
        title="Focus"
        sub="Lock in and earn duel points — every 25 focused minutes is worth 10."
        actions={
          <>
            <Button icon={Plus} onClick={() => setLogOpen(true)}>
              Log session
            </Button>
            <IconButton icon={Settings2} label="Timer settings" onClick={() => setSettingsOpen(true)} />
          </>
        }
      />

      <div className="focus-layout">
        <TimerCard f={f} compact={compact} ctx={ctx} partnerName={partner?.name} openTasks={openTasks} onOpenSettings={() => setSettingsOpen(true)} />
        <div className="focus-side">
          <BuddyCard
            partner={partner}
            myToday={meSum.focusToday}
            theirToday={partnerSum?.focusToday || 0}
            teamId={teamId}
            canJoin={!f.isActive}
            onJoin={joinPartner}
          />
          <TodayCard minutes={meSum.focusToday} goal={me.goals.dailyFocus} sessions={todaySessions} sessionLength={f.durations.focus} />
        </div>
      </div>

      <div className="focus-bottom">
        <WeekCard meSum={meSum} partnerSum={partnerSum} partner={partner} today={today} />
        <SessionLog
          groups={groups}
          totalMin={totalMin}
          totalCount={me.focus.length}
          visibleDays={visibleDays}
          onMore={() => setVisibleDays((v) => v + 7)}
          onDelete={deleteSession}
          onLog={() => setLogOpen(true)}
        />
      </div>

      {settingsOpen && <SettingsModal f={f} onClose={closeSettings} />}
      {logOpen && <LogSessionModal ctx={ctx} defaultTag={f.tag} onClose={closeLog} />}
    </div>
  );
}

export default function Focus() {
  const team = useTeam();
  if (!team.me || !team.meSum) return null;
  return <FocusPage team={team} />;
}
