// Daily tasks — plan, tick off and compare your day with your partner's.
import { useCallback, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CalendarCheck,
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Crown,
  EyeOff,
  Flag,
  History,
  ListTodo,
  Lock,
  Pencil,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  UserPlus,
  Zap,
} from "lucide-react";
import {
  Avatar,
  Button,
  Card,
  Checkbox,
  Chip,
  EmptyState,
  IconButton,
  Input,
  Modal,
  PageHeader,
  ProgressBar,
  Ring,
  Select,
  Switch,
  Tag,
  cx,
} from "../components/ui";
import { useTeam } from "../context/TeamContext";
import { useConfirm, useToast } from "../context/FeedbackContext";
import * as A from "../lib/actions";
import { POINTS, PRIORITIES, TAGS } from "../lib/constants";
import { statFor } from "../lib/selectors";
import {
  WEEKDAY_LETTER,
  WEEKDAY_SHORT,
  addDays,
  dayKey,
  formatDay,
  formatLongDate,
  formatMinutes,
  parseDay,
  relativeDayLabel,
  weekDays,
} from "../lib/dates";
import { inviteLink, useCopy, useHotkey, useLocalState, useNow } from "../lib/hooks";
import "./Tasks.css";

/* ------------------------------------------------------------- constants */

const TAG_OPTIONS = TAGS.map((t) => ({ value: t.id, label: t.label }));
const PRIORITY_OPTIONS = PRIORITIES.map((p) => ({ value: String(p.id), label: `${p.label} priority` }));

const TEMPLATES = [
  { text: "Solve 2 LeetCode problems", tag: "DSA", priority: 1, est: 60 },
  { text: "GATE PYQ set", tag: "GATE", priority: 2, est: 45 },
  { text: "Revise notes", tag: "Revision", priority: 2, est: 30 },
  { text: "Aptitude 20 Qs", tag: "Aptitude", priority: 3, est: 30 },
];

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/* --------------------------------------------------------------- helpers */

const priorityOf = (id) => PRIORITIES.find((p) => p.id === Number(id)) || PRIORITIES[1];

function sortTasks(list) {
  return [...list].sort(
    (a, b) => a.done - b.done || a.priority - b.priority || (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0)
  );
}

/** Recurring `days` may be null, an array, or an RTDB object → array | null (null = every day). */
function normalizeDays(days) {
  const list = Array.isArray(days) ? days : days && typeof days === "object" ? Object.values(days) : null;
  if (!list || !list.length) return null;
  const clean = [...new Set(list.map(Number).filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b);
  return clean.length && clean.length < 7 ? clean : null;
}

/** Toggle a weekday in a days selection; returns null when it means "every day". Never empties. */
function toggleDay(days, d) {
  const current = days || ALL_DAYS;
  const next = current.includes(d) ? current.filter((x) => x !== d) : [...current, d];
  if (!next.length) return days;
  return normalizeDays(next);
}

function daysLabel(days) {
  if (!days) return "Every day";
  const key = days.join(",");
  if (key === "0,1,2,3,4") return "Weekdays";
  if (key === "5,6") return "Weekends";
  return days.map((d) => WEEKDAY_SHORT[d]).join(", ");
}

/** isUpcoming = today or later (an untouched list there is "planned", not "missed"). */
function dayState(stat, goal, isFuture, isUpcoming = isFuture) {
  if (!stat.tasksTotal) return isFuture ? "future" : "empty";
  if (stat.tasksDone && (stat.tasksDone >= stat.tasksTotal || (goal && stat.tasksDone >= goal))) return "full";
  if (stat.tasksDone) return "partial";
  return isUpcoming ? "planned" : "none";
}

/** Tag options that always include the current value (legacy tags outside TAGS stay selectable). */
function tagOptionsFor(tag) {
  return !tag || TAGS.some((t) => t.id === tag) ? TAG_OPTIONS : [...TAG_OPTIONS, { value: tag, label: tag }];
}

async function run(promise, toast, failTitle = "Something went wrong") {
  try {
    await promise;
    return true;
  } catch (e) {
    toast({ title: failTitle, description: e?.message, tone: "danger" });
    return false;
  }
}

/* ============================================================ Week strip */

function WeekStrip({ days, selected, today, meStats, partnerStats, goal, partnerGoal, partnerName, onSelect }) {
  return (
    <div className="tasks-week" role="group" aria-label="Choose a day">
      {days.map((day, i) => {
        const mine = statFor(meStats, day);
        const theirs = partnerStats ? statFor(partnerStats, day) : null;
        const isFuture = day > today;
        const state = dayState(mine, goal, isFuture, day >= today);
        const pState = theirs ? dayState(theirs, partnerGoal, isFuture, day >= today) : null;
        const label =
          `${formatDay(day, { weekday: "long", day: "numeric", month: "long" })}: ` +
          (mine.tasksTotal ? `${mine.tasksDone} of ${mine.tasksTotal} tasks done` : "no tasks") +
          (theirs && theirs.tasksTotal ? `, ${partnerName} ${theirs.tasksDone} of ${theirs.tasksTotal}` : "");
        return (
          <button
            key={day}
            type="button"
            className={cx("tasks-day", `is-${state}`, day === today && "is-today", day === selected && "is-selected")}
            aria-pressed={day === selected}
            aria-label={label}
            title={label}
            onClick={() => onSelect(day)}
          >
            <span className="tasks-day-letter">{WEEKDAY_LETTER[i]}</span>
            <span className="tasks-day-num num">{parseDay(day).getDate()}</span>
            <span className="tasks-day-meter" aria-hidden="true">
              <span style={{ width: `${mine.tasksTotal ? (mine.tasksDone / mine.tasksTotal) * 100 : 0}%` }} />
            </span>
            {pState && pState !== "empty" && pState !== "future" && (
              <span className={cx("tasks-day-partner", `is-${pState}`)} aria-hidden="true" />
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ======================================================== Progress duel */

function SideProgress({ user, isPartner, stat, goal, crowned, emptyText }) {
  const pct = stat.tasksTotal ? stat.tasksDone / stat.tasksTotal : 0;
  return (
    <div className={cx("tasks-side", isPartner && "is-partner")}>
      <Ring value={pct} size={84} stroke={8} color={isPartner ? "var(--partner)" : "var(--you)"}>
        <div className="tasks-ring-label">
          <span className="num">{stat.tasksDone}</span>
          <small>/{stat.tasksTotal}</small>
        </div>
      </Ring>
      <div className="tasks-side-meta">
        <div className="row gap-4 tasks-side-name">
          <Avatar user={user} partner={isPartner} size="xs" />
          <span className="truncate">{isPartner ? user.name : "You"}</span>
          {crowned && <Crown size={14} className="tasks-crown" aria-label="Leading today" />}
        </div>
        <div className="tasks-side-big num">{Math.round(pct * 100)}%</div>
        <div className="xs muted">{stat.tasksTotal ? `${stat.tasksTotal - stat.tasksDone} remaining` : emptyText}</div>
        {goal ? (
          <div className="tasks-goal">
            <ProgressBar value={goal ? stat.tasksDone / goal : 0} partner={isPartner} thin />
            <span className="xs faint num">
              {stat.tasksDone}/{goal} daily goal
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ProgressDuel({ me, partner, mine, theirs, estLeft, isFuture }) {
  const meLead = partner && mine.tasksDone > theirs.tasksDone;
  const partnerLead = partner && theirs.tasksDone > mine.tasksDone;
  const goal = me.goals.dailyTasks || 0;
  const points = mine.tasksDone * POINTS.task;
  return (
    <Card className="tasks-progress">
      <div className="tasks-progress-duel">
        <SideProgress user={me} stat={mine} goal={goal} crowned={meLead} emptyText={isFuture ? "Nothing planned yet" : "No tasks yet"} />
        {partner ? (
          <>
            <div className="vs-badge">VS</div>
            <SideProgress
              user={partner}
              isPartner
              stat={theirs}
              goal={partner.goals.dailyTasks || 0}
              crowned={partnerLead}
              emptyText="No tasks yet"
            />
          </>
        ) : (
          <div className="tasks-progress-solo">
            <Lock size={15} />
            <span className="small muted">Your partner's progress shows up here once they join.</span>
          </div>
        )}
      </div>
      <div className="tasks-progress-stats">
        <div className="tasks-mini">
          <Zap size={15} />
          <div>
            <div className="num bold text-you">+{points}</div>
            <div className="xs faint">pts from tasks</div>
          </div>
        </div>
        <div className="tasks-mini">
          <Flag size={15} />
          <div>
            <div className="num bold">{goal ? `${Math.round(Math.min(1, mine.tasksDone / goal) * 100)}%` : "—"}</div>
            <div className="xs faint">of daily goal</div>
          </div>
        </div>
        <div className="tasks-mini">
          <Clock size={15} />
          <div>
            <div className="num bold">{estLeft ? formatMinutes(estLeft) : "—"}</div>
            <div className="xs faint">estimated left</div>
          </div>
        </div>
      </div>
    </Card>
  );
}

/* ============================================================== Add form */

function AddTaskForm({ dayTasks, onAdd, inputRef }) {
  const [text, setText] = useState("");
  const [tag, setTag] = useState("DSA");
  const [priority, setPriority] = useState("2");
  const [est, setEst] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    const ok = await onAdd({ text: t, tag, priority: Number(priority), est: Number(est) || 0 });
    if (ok) {
      setText("");
      setEst("");
    }
  };

  const existing = new Set(dayTasks.map((t) => t.text.trim().toLowerCase()));

  return (
    <div className="tasks-add">
      <form className="tasks-add-form" onSubmit={submit}>
        <Input
          ref={inputRef}
          className="tasks-add-input"
          placeholder="Add a task… (press N)"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={160}
          aria-label="New task"
        />
        <div className="tasks-add-controls">
          <Select size="sm" value={tag} onChange={(e) => setTag(e.target.value)} options={TAG_OPTIONS} aria-label="Tag" />
          <Select size="sm" value={priority} onChange={(e) => setPriority(e.target.value)} options={PRIORITY_OPTIONS} aria-label="Priority" />
          <input
            className="input input-sm tasks-est-input"
            type="number"
            min="0"
            max="600"
            step="5"
            inputMode="numeric"
            placeholder="min"
            value={est}
            onChange={(e) => setEst(e.target.value)}
            aria-label="Estimated minutes (optional)"
          />
          <Button type="submit" variant="primary" size="sm" icon={Plus} disabled={!text.trim()}>
            Add
          </Button>
        </div>
      </form>
      <div className="tasks-templates">
        <span className="xs faint tasks-templates-label">
          <Sparkles size={12} /> Quick add
        </span>
        {TEMPLATES.map((tpl) => {
          const added = existing.has(tpl.text.toLowerCase());
          return (
            <button
              key={tpl.text}
              type="button"
              className="tasks-template"
              style={{ "--c": TAGS.find((t) => t.id === tpl.tag)?.color }}
              disabled={added}
              onClick={() => onAdd(tpl, true)}
              title={added ? "Already on this day" : `Add “${tpl.text}” (${tpl.est} min)`}
            >
              {added ? <CalendarCheck size={12} /> : <Plus size={12} />}
              {tpl.text}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================== Task rows */

function TaskEditor({ task, onSave, onCancel }) {
  const [text, setText] = useState(task.text);
  const [tag, setTag] = useState(task.tag);
  const [priority, setPriority] = useState(String(priorityOf(task.priority).id));
  const [est, setEst] = useState(task.est ? String(task.est) : "");

  const save = (e) => {
    e?.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSave({ text: t, tag, priority: Number(priority), est: Number(est) || 0 });
  };

  return (
    <form
      className="tasks-editor"
      onSubmit={save}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={160} autoFocus aria-label="Task text" size="sm" />
      <div className="tasks-editor-row">
        <Select size="sm" value={tag} onChange={(e) => setTag(e.target.value)} options={tagOptionsFor(task.tag)} aria-label="Tag" />
        <Select size="sm" value={priority} onChange={(e) => setPriority(e.target.value)} options={PRIORITY_OPTIONS} aria-label="Priority" />
        <input
          className="input input-sm tasks-est-input"
          type="number"
          min="0"
          max="600"
          step="5"
          placeholder="min"
          value={est}
          onChange={(e) => setEst(e.target.value)}
          aria-label="Estimated minutes"
        />
        <div className="row gap-4 tasks-editor-btns">
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button size="sm" variant="primary" type="submit" disabled={!text.trim()}>
            Save
          </Button>
        </div>
      </div>
    </form>
  );
}

function TaskMeta({ task, partner }) {
  const prio = priorityOf(task.priority);
  return (
    <div className="tasks-meta">
      <Tag tag={task.tag} />
      {task.priority === 1 && !task.done && (
        <span className="tasks-prio" style={{ "--c": prio.color }} title="High priority">
          <Flag size={11} /> High
        </span>
      )}
      {task.est > 0 && (
        <span className="tasks-est" title="Estimated time">
          <Clock size={11} /> {formatMinutes(task.est)}
        </span>
      )}
      {task.recurringId && (
        <span className={cx("tasks-rec", partner && "is-partner")} title="Recurring task">
          <Repeat size={11} />
        </span>
      )}
    </div>
  );
}

function TaskRow({ task, today, editing, onEdit, onCancelEdit, onSave, onToggle, onMove, onDelete }) {
  if (editing) {
    return (
      <li className="tasks-row is-editing">
        <TaskEditor task={task} onSave={onSave} onCancel={onCancelEdit} />
      </li>
    );
  }
  const prio = priorityOf(task.priority);
  const next = addDays(task.day, 1);
  return (
    <li className={cx("tasks-row list-item", task.done && "is-done")} style={{ "--prio": prio.color }}>
      <span className={cx("tasks-prio-bar", task.done && "is-off")} aria-hidden="true" />
      <Checkbox checked={task.done} onChange={() => onToggle(task)} label={task.done ? `Mark “${task.text}” not done` : `Complete “${task.text}”`} />
      <div className="tasks-body" onDoubleClick={() => onEdit(task.id)}>
        <div className="tasks-text">{task.text}</div>
        <TaskMeta task={task} />
      </div>
      <div className="actions tasks-actions">
        <IconButton icon={Pencil} size="sm" label="Edit task" onClick={() => onEdit(task.id)} />
        {!task.done && task.day !== today && (
          <IconButton icon={CalendarCheck} size="sm" label="Move to today" onClick={() => onMove(task, today)} />
        )}
        {!task.done && (
          <IconButton
            icon={ArrowRight}
            size="sm"
            label={task.day === today ? "Move to tomorrow" : `Move to ${relativeDayLabel(next)}`}
            onClick={() => onMove(task, next)}
          />
        )}
        <IconButton icon={Trash2} size="sm" danger label="Delete task" onClick={() => onDelete(task)} />
      </div>
    </li>
  );
}

function PartnerRow({ task }) {
  return (
    <li className={cx("tasks-row list-item is-readonly", task.done && "is-done")}>
      <Checkbox checked={task.done} readOnly color="var(--partner)" label={task.done ? "Done" : "Not done"} />
      <div className="tasks-body">
        <div className="tasks-text">{task.text}</div>
        <TaskMeta task={task} partner />
      </div>
    </li>
  );
}

/* ======================================================== Carry-over banner */

function CarryOver({ overdue, today, onMoveAll, onMoveOne }) {
  const [open, setOpen] = useState(false);
  const n = overdue.length;
  return (
    <div className={cx("tasks-carry", open && "is-open")}>
      <div className="tasks-carry-head">
        <div className="tasks-carry-icon">
          <History size={17} />
        </div>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="bold">
            {n} unfinished task{n === 1 ? "" : "s"} from earlier days
          </div>
          <div className="xs muted">Bring them into today so nothing slips through the cracks.</div>
        </div>
        <div className="tasks-carry-btns">
          <Button size="sm" variant="ghost" iconRight={ChevronDown} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? "Hide" : "Review"}
          </Button>
          <Button size="sm" variant="primary" icon={CalendarCheck} onClick={onMoveAll}>
            Move all to today
          </Button>
        </div>
      </div>
      {open && (
        <ul className="tasks-carry-list">
          {overdue.map((t) => (
            <li key={t.id} className="tasks-carry-item">
              <span className="tasks-carry-day xs">{relativeDayLabel(t.day)}</span>
              <span className="grow truncate small">{t.text}</span>
              <Tag tag={t.tag} />
              <Button size="sm" variant="soft" onClick={() => onMoveOne(t, today)}>
                Move here
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ======================================================= Recurring modal */

function DayPills({ days, onToggle, disabled, label }) {
  return (
    <div className="tasks-daypills" role="group" aria-label={label}>
      {WEEKDAY_SHORT.map((name, d) => {
        const on = !days || days.includes(d);
        return (
          <button
            key={name}
            type="button"
            className={cx("tasks-daypill", on && "on")}
            aria-pressed={on}
            aria-label={name}
            title={name}
            disabled={disabled}
            onClick={() => onToggle(d)}
          >
            {WEEKDAY_LETTER[d]}
          </button>
        );
      })}
    </div>
  );
}

function RecurringItem({ item, onPatch, onDelete }) {
  const days = normalizeDays(item.days);
  const active = item.active !== false;
  return (
    <li className={cx("tasks-recur-item", !active && "is-paused")}>
      <div className="tasks-recur-top">
        <Repeat size={15} className="tasks-recur-icon" />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="tasks-recur-text">{item.text}</div>
          <div className="xs faint">
            {daysLabel(days)}
            {!active && " · paused"}
          </div>
        </div>
        <Switch checked={active} onChange={(v) => onPatch(item, { active: v })} label={active ? "Pause recurring task" : "Resume recurring task"} />
        <IconButton icon={Trash2} size="sm" danger label="Delete recurring task" onClick={() => onDelete(item)} />
      </div>
      <div className="tasks-recur-controls">
        <Select
          size="sm"
          value={TAGS.some((t) => t.id === item.tag) ? item.tag : "Other"}
          onChange={(e) => onPatch(item, { tag: e.target.value })}
          options={TAG_OPTIONS}
          aria-label="Tag"
        />
        <DayPills days={days} label={`Days for ${item.text}`} onToggle={(d) => onPatch(item, { days: toggleDay(days, d) })} />
      </div>
    </li>
  );
}

function RecurringModal({ open, onClose, recurring, onAdd, onPatch, onDelete }) {
  const [text, setText] = useState("");
  const [tag, setTag] = useState("DSA");
  const [days, setDays] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    const ok = await onAdd({ text: text.trim(), tag, days });
    if (ok) {
      setText("");
      setDays(null);
    }
  };

  const sorted = [...recurring].sort((a, b) => (b.active !== false) - (a.active !== false) || String(a.text).localeCompare(String(b.text)));

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="Recurring tasks"
      desc="Habits that show up in your list automatically on the days you pick — no need to re-add them every morning."
      footer={
        <Button variant="secondary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <form className="tasks-recur-form" onSubmit={submit}>
        <div className="tasks-recur-form-row">
          <Input
            placeholder="e.g. Solve the LeetCode daily"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={120}
            aria-label="Recurring task text"
            className="grow"
          />
          <Select size="sm" value={tag} onChange={(e) => setTag(e.target.value)} options={TAG_OPTIONS} aria-label="Tag" />
        </div>
        <div className="tasks-recur-form-row">
          <DayPills days={days} label="Repeat on" onToggle={(d) => setDays((cur) => toggleDay(cur, d))} />
          <span className="xs faint grow">{daysLabel(days)}</span>
          <Button type="submit" variant="primary" size="sm" icon={Plus} disabled={!text.trim()}>
            Add habit
          </Button>
        </div>
      </form>

      <div className="section-label mt-16 mb-8">Your habits ({recurring.length})</div>
      {sorted.length ? (
        <ul className="tasks-recur-list">
          {sorted.map((r) => (
            <RecurringItem key={r.id} item={r} onPatch={onPatch} onDelete={onDelete} />
          ))}
        </ul>
      ) : (
        <EmptyState
          compact
          icon={Repeat}
          title="No recurring tasks yet"
          text="Add daily habits like “LeetCode daily” or “Revise yesterday's notes” — they'll appear in today's list automatically."
        />
      )}
      <p className="xs faint mt-12">
        New instances are created each day when you open StudyDuel. Missed recurring tasks aren't carried over, and editing a habit only
        affects future days.
      </p>
    </Modal>
  );
}

/* ================================================================ Page */

export default function Tasks() {
  const { me, partner, meSum, partnerSum, ctx, teamId } = useTeam();
  const toast = useToast();
  const confirm = useConfirm();
  const copy = useCopy();
  const now = useNow(60000);
  const today = dayKey(now);

  const [selectedDay, setSelectedDay] = useState(() => dayKey(new Date()));
  const [filter, setFilter] = useState("all");
  const [hideDone, setHideDone] = useLocalState("sd_tasks_hide_done", false);
  const [editingId, setEditingId] = useState(null);
  const [recurringOpen, setRecurringOpen] = useState(false);
  const inputRef = useRef(null);

  const goTo = useCallback((day) => {
    setSelectedDay(day);
    setEditingId(null);
  }, []);

  useHotkey("ArrowLeft", useCallback(() => goTo(addDays(selectedDay, -1)), [goTo, selectedDay]), !recurringOpen);
  useHotkey("ArrowRight", useCallback(() => goTo(addDays(selectedDay, 1)), [goTo, selectedDay]), !recurringOpen);
  useHotkey("n", useCallback(() => inputRef.current?.focus(), []), !recurringOpen);

  const myDayTasks = useMemo(() => sortTasks((me?.tasks || []).filter((t) => t.day === selectedDay)), [me, selectedDay]);
  const partnerDayTasks = useMemo(
    () => (partner ? sortTasks(partner.tasks.filter((t) => t.day === selectedDay)) : []),
    [partner, selectedDay]
  );

  const tagCounts = useMemo(() => {
    const m = {};
    for (const t of myDayTasks) m[t.tag] = (m[t.tag] || 0) + 1;
    return m;
  }, [myDayTasks]);

  const activeFilter = filter !== "all" && !tagCounts[filter] ? "all" : filter;
  const visible = myDayTasks.filter((t) => (activeFilter === "all" || t.tag === activeFilter) && !(hideDone && t.done));
  const hiddenDone = myDayTasks.filter((t) => (activeFilter === "all" || t.tag === activeFilter) && t.done).length;

  const week = useMemo(() => weekDays(selectedDay), [selectedDay]);

  if (!me || !meSum) return null;

  const mine = statFor(meSum.stats, selectedDay);
  const theirs = partnerSum ? statFor(partnerSum.stats, selectedDay) : null;
  const estLeft = myDayTasks.filter((t) => !t.done).reduce((a, t) => a + (t.est || 0), 0);
  const isToday = selectedDay === today;
  const isFuture = selectedDay > today;
  const goal = me.goals.dailyTasks || 0;

  const weekMine = week.reduce((a, d) => a + statFor(meSum.stats, d).tasksDone, 0);
  const weekMineTotal = week.reduce((a, d) => a + statFor(meSum.stats, d).tasksTotal, 0);
  const weekTheirs = partnerSum ? week.reduce((a, d) => a + statFor(partnerSum.stats, d).tasksDone, 0) : 0;

  /* -------------------------------------------------------- handlers */

  const addTask = async (data, fromTemplate = false) => {
    const ok = await run(A.addTask(ctx, { ...data, day: selectedDay }), toast, "Couldn't add the task");
    if (ok && fromTemplate) {
      toast({ title: "Task added", description: `“${data.text}” · ${relativeDayLabel(selectedDay)}`, tone: "you", emoji: "📝", duration: 2400 });
    }
    if (ok && !fromTemplate && !isToday) {
      toast({ title: `Planned for ${relativeDayLabel(selectedDay)}`, description: data.text, tone: "you", emoji: "🗓️", duration: 2400 });
    }
    return ok;
  };

  const toggle = async (task) => {
    const done = !task.done;
    const ok = await run(A.setTaskDone(ctx, task, done), toast, "Couldn't update the task");
    if (!ok || !done) return;
    const nextDone = mine.tasksDone + 1;
    if (nextDone === mine.tasksTotal && mine.tasksTotal > 1) {
      toast({ title: "Clean sweep!", description: `Every task for ${relativeDayLabel(selectedDay).toLowerCase()} is done.`, tone: "you", emoji: "🏁" });
    } else if (goal && nextDone === goal) {
      toast({ title: "Daily goal smashed!", description: `${goal} tasks done — +${goal * POINTS.task} duel points.`, tone: "you", emoji: "🎯" });
    }
  };

  const saveEdit = async (task, patch) => {
    const ok = await run(A.updateTask(ctx, task.id, patch), toast, "Couldn't save the task");
    if (ok) {
      setEditingId(null);
      toast({ title: "Task updated", tone: "success", emoji: "✏️", duration: 1800 });
    }
  };

  const move = async (task, day) => {
    const ok = await run(A.moveTask(ctx, task.id, day), toast, "Couldn't move the task");
    if (ok) toast({ title: `Moved to ${relativeDayLabel(day).toLowerCase()}`, description: task.text, tone: "success", emoji: "📅", duration: 2200 });
  };

  const remove = async (task) => {
    const ok = await run(A.deleteTask(ctx, task.id), toast, "Couldn't delete the task");
    if (ok) toast({ title: "Task deleted", description: task.text, emoji: "🗑️", duration: 2400 });
  };

  const carryAll = async () => {
    const n = meSum.overdue.length;
    const ok = await run(A.carryOver(ctx, meSum.overdue, today), toast, "Couldn't move the tasks");
    if (ok) toast({ title: `${n} task${n === 1 ? "" : "s"} moved to today`, tone: "success", emoji: "📥" });
  };

  const addRecurring = async (data) => {
    const ok = await run(A.addRecurring(ctx, data), toast, "Couldn't add the habit");
    if (ok) toast({ title: "Recurring task added", description: `${data.text} · ${daysLabel(data.days)}`, tone: "you", emoji: "🔁" });
    return ok;
  };

  const patchRecurring = (item, patch) => run(A.updateRecurring(ctx, item.id, patch), toast, "Couldn't update the habit");

  const deleteRecurring = async (item) => {
    const yes = await confirm({
      title: "Delete this recurring task?",
      body: `“${item.text}” will stop appearing in your daily list. Tasks already created stay where they are.`,
      confirmText: "Delete",
      danger: true,
    });
    if (!yes) return;
    const ok = await run(A.deleteRecurring(ctx, item.id), toast, "Couldn't delete the habit");
    if (ok) toast({ title: "Recurring task deleted", description: item.text, emoji: "🗑️", duration: 2400 });
  };

  /* ---------------------------------------------------------- render */

  const dayBadge = isToday ? "Today" : isFuture ? "Planning ahead" : "Looking back";
  const activeRecurring = me.recurring.filter((r) => r.active !== false).length;

  return (
    <div className="page tasks-page">
      <PageHeader
        title="Daily tasks"
        sub={formatLongDate(selectedDay)}
        actions={
          <>
            <div className="tasks-daynav">
              <IconButton icon={ChevronLeft} label="Previous day" onClick={() => goTo(addDays(selectedDay, -1))} />
              <Button size="sm" variant={isToday ? "soft" : "secondary"} onClick={() => goTo(today)} disabled={isToday}>
                Today
              </Button>
              <IconButton icon={ChevronRight} label="Next day" onClick={() => goTo(addDays(selectedDay, 1))} />
              <input
                type="date"
                className="input input-sm tasks-date-input"
                value={selectedDay}
                onChange={(e) => e.target.value && goTo(e.target.value)}
                aria-label="Pick a date"
              />
            </div>
            <Button size="sm" icon={Repeat} onClick={() => setRecurringOpen(true)}>
              Recurring
              {activeRecurring > 0 && <span className="badge neutral">{activeRecurring}</span>}
            </Button>
          </>
        }
      >
        <div className="tasks-daybadge-row">
          <span className={cx("tasks-daybadge", isToday && "is-today", isFuture && "is-future")}>
            {isToday ? <CalendarCheck size={12} /> : isFuture ? <CalendarClock size={12} /> : <History size={12} />}
            {isToday ? dayBadge : `${relativeDayLabel(selectedDay)} · ${dayBadge}`}
          </span>
        </div>
      </PageHeader>

      {/* Week strip */}
      <Card className="tasks-week-card">
        <div className="tasks-week-head">
          <div className="section-label">
            Week of {formatDay(week[0], { day: "numeric", month: "short" })}
          </div>
          <div className="tasks-week-sum xs">
            <span className="text-you num bold">
              {weekMine}/{weekMineTotal}
            </span>
            <span className="faint">done</span>
            {partner && (
              <>
                <span className="faint">·</span>
                <span className="text-partner num bold">{weekTheirs}</span>
                <span className="faint truncate">{partner.name}</span>
              </>
            )}
          </div>
        </div>
        <WeekStrip
          days={week}
          selected={selectedDay}
          today={today}
          meStats={meSum.stats}
          partnerStats={partnerSum?.stats}
          goal={goal}
          partnerGoal={partner?.goals.dailyTasks || 0}
          partnerName={partner?.name}
          onSelect={goTo}
        />
        <div className="tasks-week-legend xs faint">
          <span>
            <i className="lg-full" /> goal met
          </span>
          <span>
            <i className="lg-partial" /> in progress
          </span>
          <span>
            <i className="lg-planned" /> planned
          </span>
          <span>
            <i className="lg-none" /> missed
          </span>
          {partner && (
            <span>
              <i className="lg-partner" /> {partner.name}
            </span>
          )}
        </div>
      </Card>

      <ProgressDuel me={me} partner={partner} mine={mine} theirs={theirs || mine} estLeft={estLeft} isFuture={isFuture} />

      {isToday && meSum.overdue.length > 0 && (
        <CarryOver overdue={meSum.overdue} today={today} onMoveAll={carryAll} onMoveOne={move} />
      )}

      <div className="tasks-columns">
        {/* -------------------------------------------------- your tasks */}
        <Card
          className="tasks-col tasks-col-you"
          title="Your tasks"
          icon={ListTodo}
          sub={myDayTasks.length ? `${mine.tasksDone}/${mine.tasksTotal} done` : isFuture ? "Plan ahead" : "Nothing yet"}
          actions={
            <Button
              size="sm"
              variant={hideDone ? "soft" : "ghost"}
              icon={EyeOff}
              onClick={() => setHideDone((h) => !h)}
              aria-pressed={hideDone}
              aria-label="Hide completed tasks"
            >
              <span className="hide-mobile">Hide done</span>
            </Button>
          }
        >
          <AddTaskForm dayTasks={myDayTasks} onAdd={addTask} inputRef={inputRef} />

          {myDayTasks.length > 0 && (
            <div className="tasks-filters" role="group" aria-label="Filter by tag">
              <Chip active={activeFilter === "all"} count={myDayTasks.length} onClick={() => setFilter("all")}>
                All
              </Chip>
              {TAGS.filter((t) => tagCounts[t.id]).map((t) => (
                <Chip key={t.id} active={activeFilter === t.id} count={tagCounts[t.id]} onClick={() => setFilter(t.id)}>
                  <span className="tasks-chip-dot" style={{ background: t.color }} />
                  {t.label}
                </Chip>
              ))}
            </div>
          )}

          {myDayTasks.length === 0 ? (
            <EmptyState
              icon={isFuture ? CalendarClock : ListTodo}
              title={isFuture ? "Plan ahead" : isToday ? "Plan your day" : "No tasks on this day"}
              text={
                isFuture
                  ? `Line up tasks for ${relativeDayLabel(selectedDay)} so you can hit the ground running.`
                  : isToday
                    ? `Add a few focused tasks — every one you finish is worth ${POINTS.task} duel points.`
                    : "You can still add what you worked on to keep your record straight."
              }
              action={
                <Button size="sm" variant="soft" icon={Plus} onClick={() => inputRef.current?.focus()}>
                  Add a task
                </Button>
              }
            />
          ) : visible.length === 0 ? (
            <EmptyState
              compact
              emoji={hideDone ? "🎉" : undefined}
              icon={hideDone ? undefined : ListTodo}
              title={hideDone ? "All done here" : "No matching tasks"}
              text={hideDone ? `${hiddenDone} completed task${hiddenDone === 1 ? " is" : "s are"} hidden.` : "Try another tag."}
              action={
                hideDone ? (
                  <Button size="sm" variant="ghost" onClick={() => setHideDone(false)}>
                    Show completed
                  </Button>
                ) : null
              }
            />
          ) : (
            <>
              <ul className="list tasks-list">
                {visible.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    today={today}
                    editing={editingId === t.id}
                    onEdit={setEditingId}
                    onCancelEdit={() => setEditingId(null)}
                    onSave={(patch) => saveEdit(t, patch)}
                    onToggle={toggle}
                    onMove={move}
                    onDelete={remove}
                  />
                ))}
              </ul>
              {hideDone && hiddenDone > 0 && (
                <button type="button" className="tasks-hidden-note xs" onClick={() => setHideDone(false)}>
                  {hiddenDone} completed hidden · show
                </button>
              )}
            </>
          )}
        </Card>

        {/* ---------------------------------------------- partner's tasks */}
        {partner ? (
          <Card
            className="tasks-col tasks-col-partner"
            title={`${partner.name}'s tasks`}
            sub={partnerDayTasks.length ? `${theirs.tasksDone}/${theirs.tasksTotal} done` : "Nothing planned"}
            actions={
              <span className="tasks-readonly">
                <Lock size={11} /> View only
              </span>
            }
          >
            {partnerDayTasks.length ? (
              <>
                <ProgressBar value={theirs.tasksTotal ? theirs.tasksDone / theirs.tasksTotal : 0} partner className="mb-12" />
                <ul className="list tasks-list">
                  {partnerDayTasks.map((t) => (
                    <PartnerRow key={t.id} task={t} />
                  ))}
                </ul>
              </>
            ) : (
              <EmptyState
                icon={ListTodo}
                title={`${partner.name} hasn't planned ${isToday ? "today" : "this day"}`}
                text={
                  isFuture
                    ? "Their plan for this day will show up here."
                    : mine.tasksTotal
                      ? "Free lead — finish yours and bank the points."
                      : "Neither of you has tasks here yet."
                }
              />
            )}
          </Card>
        ) : (
          <Card className="tasks-col tasks-col-partner" title="Partner's tasks">
            <EmptyState
              icon={UserPlus}
              title="Duel needs two"
              text="Invite your study partner to see their daily tasks next to yours and race to finish first."
              action={
                <Button size="sm" variant="partner" icon={Copy} onClick={() => copy(inviteLink(teamId), "Invite link copied")}>
                  Copy invite link
                </Button>
              }
            />
          </Card>
        )}
      </div>

      {/* Mounted only while open so the add form starts fresh every time. */}
      {recurringOpen && (
        <RecurringModal
          open
          onClose={() => setRecurringOpen(false)}
          recurring={me.recurring}
          onAdd={addRecurring}
          onPatch={patchRecurring}
          onDelete={deleteRecurring}
        />
      )}
    </div>
  );
}

