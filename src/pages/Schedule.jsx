// Weekly timetable — yours and your partner's — with a live "today" timeline,
// a paint-brush quick fill editor and a week-balance comparison.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Pencil,
  Save,
  X,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  RotateCcw,
  CopyPlus,
  Paintbrush,
  Eraser,
  Clock,
  Eye,
  Swords,
  Crown,
  Scale,
  Sun,
} from "lucide-react";
import { useTeam } from "../context/TeamContext";
import { useToast, useConfirm } from "../context/FeedbackContext";
import { saveSchedule } from "../lib/actions";
import { DEFAULT_SCHEDULE_ROWS } from "../lib/constants";
import { dayKey, weekdayIndex, WEEKDAY_SHORT, formatDay, timeAgo } from "../lib/dates";
import { useNow, useHotkey } from "../lib/hooks";
import { Avatar, Button, Card, DualBar, EmptyState, IconButton, Legend, PageHeader, ProgressBar, Segmented, cx } from "../components/ui";
import "./Schedule.css";

/* ------------------------------------------------------------ cell kinds */

const KINDS = {
  dsa: { label: "DSA / LC", color: "var(--tag-dsa)" },
  gate: { label: "GATE", color: "var(--tag-gate)" },
  math: { label: "Math / Aptitude", color: "var(--tag-math)" },
  rev: { label: "Revision", color: "var(--tag-rev)" },
  mock: { label: "Mock test", color: "var(--warn)" },
  college: { label: "College / class", color: "color-mix(in srgb, var(--partner) 45%, var(--text-3))" },
  rest: { label: "Rest", color: "var(--text-3)" },
  other: { label: "Other", color: "var(--tag-other)" },
};
const STUDY_KINDS = ["dsa", "gate", "math", "rev", "mock"];
const LEGEND_KINDS = ["dsa", "gate", "math", "rev", "mock", "college", "rest"];

/** Colour category of a free-text cell, by keywords. */
function cellKind(value) {
  const v = String(value || "").trim().toLowerCase();
  if (!v) return "empty";
  if (/\b(mock|test|quiz)\b/.test(v)) return "mock";
  if (/\b(dsa|lc|leetcode|neetcode|striver|gfg|codeforces|cp)\b/.test(v)) return "dsa";
  if (/\b(gate|subj\w*|os|dbms|cn|toc|coa|cd|dl|dm|algo\w*|compiler\w*|networks?|pyqs?)\b/.test(v)) return "gate";
  if (/\b(math\w*|apt\w*|quant\w*|reasoning)\b/.test(v)) return "math";
  if (/\b(rev\w*|review|recap|flashcards?)\b/.test(v)) return "rev";
  if (/\b(rest|free|off|break|holiday|sleep|chill)\b/.test(v)) return "rest";
  if (/\d{1,2}[:.]\d{2}|\b(college|class|classes|lecture|lectures|lab|school|uni)\b/.test(v)) return "college";
  return "other";
}

const cellStyle = (kind) => (kind !== "empty" ? { "--c": KINDS[kind].color } : undefined);

/* ------------------------------------------------------------ time slots */

const RANGE_RE = /(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:–|—|-|to)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?/i;

function hour24(h, mer) {
  if (!mer || h > 12) return h;
  return mer === "am" ? h % 12 : (h % 12) + 12;
}

/**
 * "6–8 PM" → { start: 1080, end: 1200 } (minutes since midnight).
 * Missing AM/PM is inferred: early hours (1–6) are evening study slots, and the
 * end is always after the start ("9:30–1:30" → 09:30–13:30).
 */
function parseRange(text) {
  const m = RANGE_RE.exec(String(text || ""));
  if (!m) return null;
  const h1 = Number(m[1]);
  const mm1 = Number(m[2] || 0);
  const h2 = Number(m[4]);
  const mm2 = Number(m[5] || 0);
  if (h1 > 23 || h2 > 23 || mm1 > 59 || mm2 > 59) return null;
  const a1 = m[3]?.toLowerCase();
  const a2 = m[6]?.toLowerCase();
  const startMer = a1 || a2 || (h1 >= 1 && h1 < 7 ? "pm" : null);
  let start = hour24(h1, startMer) * 60 + mm1;
  let end;
  if (a2) {
    end = hour24(h2, a2) * 60 + mm2;
    if (end <= start && !a1 && start >= 720) start -= 720;
    if (end <= start) end += 1440;
  } else {
    end = h2 * 60 + mm2;
    while (end <= start) end += h2 <= 12 ? 720 : 1440;
  }
  return { start, end };
}

function durLabel(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function inRange(range, min) {
  return (min >= range.start && min < range.end) || (min + 1440 >= range.start && min + 1440 < range.end);
}

/** { [rowId]: "now" | "next" | "past" } for one day of a schedule. */
function slotStatuses(rows, dayIdx, nowMin) {
  const out = {};
  let nextFound = false;
  const timed = rows
    .map((r) => {
      const value = String(r.cells[dayIdx] || "").trim();
      return { id: r.id, value, range: parseRange(r.label) || parseRange(value) };
    })
    .filter((x) => x.value && x.range)
    .sort((a, b) => a.range.start - b.range.start);
  for (const x of timed) {
    if (inRange(x.range, nowMin)) out[x.id] = "now";
    else if (x.range.end <= nowMin) out[x.id] = "past";
    else if (!nextFound) {
      out[x.id] = "next";
      nextFound = true;
    }
  }
  return out;
}

function kindCounts(rows) {
  const out = Object.fromEntries(Object.keys(KINDS).map((k) => [k, 0]));
  for (const r of rows || []) {
    for (const c of r.cells) {
      const k = cellKind(c);
      if (k !== "empty") out[k]++;
    }
  }
  out.study = STUDY_KINDS.reduce((a, k) => a + out[k], 0);
  return out;
}

const normLabel = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");

/* ---------------------------------------------------------- edit helpers */

/** Deep copy with guaranteed-unique ids (legacy data can repeat them). */
function cloneRows(rows) {
  const seen = new Set();
  return (rows || []).map((r, i) => {
    let id = String(r.id || `row${i}`);
    if (seen.has(id)) id = `${id}_${i}`;
    seen.add(id);
    return { id, label: r.label || "", cells: Array.from({ length: 7 }, (_, d) => String(r.cells?.[d] ?? "")) };
  });
}

function newRowId() {
  return `row_${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

const BRUSHES = [
  { value: "DSA + LC" },
  { value: "GATE Subj" },
  { value: "Math/Apt" },
  { value: "Revision" },
  { value: "Mock test" },
  { value: "Rest" },
];

/* =============================================================== rows */

function ReadRow({ row, todayIdx, status }) {
  const range = parseRange(row.label);
  return (
    <tr>
      <th scope="row" className="sched-rowhead">
        <div className="sched-rowlabel">{row.label || <span className="faint">Untitled</span>}</div>
        {range && (
          <div className="sched-rowdur">
            <Clock />
            {durLabel(range.end - range.start)}
          </div>
        )}
      </th>
      {row.cells.map((v, i) => {
        const kind = cellKind(v);
        return (
          <td key={i} className={cx(i === todayIdx && "is-today")}>
            <div
              className={cx("sched-cell", `k-${kind}`, i === todayIdx && status === "now" && "is-now")}
              style={cellStyle(kind)}
              title={v ? `${WEEKDAY_SHORT[i]} · ${row.label}: ${v}` : undefined}
            >
              {v || <span aria-label="Nothing planned">—</span>}
            </div>
          </td>
        );
      })}
    </tr>
  );
}

function EditRow({ row, r, count, todayIdx, brush, invalid, autoFocus, onCell, onLabel, onMove, onDelete, onPaint, onPaintEnter, onKey }) {
  const name = row.label || `row ${r + 1}`;
  return (
    <tr>
      <th scope="row" className="sched-rowhead">
        <div className="sched-rowedit">
          <input
            className={cx("input input-sm sched-label-input", invalid && "invalid")}
            value={row.label}
            maxLength={40}
            placeholder="e.g. 6–8 PM"
            aria-label={`Row ${r + 1} label`}
            onChange={(e) => onLabel(r, e.target.value)}
            onKeyDown={onKey}
            data-r={r}
            data-c="label"
            autoFocus={autoFocus}
          />
          <div className="sched-rowtools">
            <IconButton icon={ChevronUp} label="Move row up" size="sm" disabled={r === 0} onClick={() => onMove(r, -1)} />
            <IconButton icon={ChevronDown} label="Move row down" size="sm" disabled={r === count - 1} onClick={() => onMove(r, 1)} />
            <IconButton icon={Trash2} label={`Delete ${name}`} size="sm" danger onClick={() => onDelete(r)} />
          </div>
        </div>
      </th>
      {row.cells.map((v, c) => {
        const kind = cellKind(v);
        return (
          <td key={c} className={cx(c === todayIdx && "is-today")}>
            {brush !== null ? (
              <button
                type="button"
                className={cx("sched-cell sched-paint", `k-${kind}`)}
                style={cellStyle(kind)}
                aria-label={`${WEEKDAY_SHORT[c]} · ${name}: fill with ${brush || "nothing (erase)"}`}
                onPointerDown={(e) => {
                  // Mouse: paint immediately and allow drag-painting. Touch/pen paint on tap
                  // (click) so swiping to scroll the table doesn't paint cells by accident.
                  if (e.pointerType !== "mouse" || e.button !== 0) return;
                  e.preventDefault();
                  onPaint(r, c, true);
                }}
                onPointerEnter={() => onPaintEnter(r, c)}
                onClick={() => onPaint(r, c, false)}
              >
                {v || "—"}
              </button>
            ) : (
              <input
                className={cx("sched-input", `k-${kind}`)}
                style={cellStyle(kind)}
                value={v}
                maxLength={40}
                placeholder="—"
                aria-label={`${WEEKDAY_SHORT[c]} · ${name}`}
                onChange={(e) => onCell(r, c, e.target.value)}
                onKeyDown={onKey}
                data-r={r}
                data-c={c}
              />
            )}
          </td>
        );
      })}
    </tr>
  );
}

/* ========================================================== brush bar */

function BrushBar({ brush, onBrush, onReset, onCopy, partnerName }) {
  return (
    <div className="sched-brushbar">
      <div className="stack tight" style={{ minWidth: 0 }}>
        <div className="row small muted" style={{ gap: 6 }}>
          <Paintbrush size={14} />
          <span>
            <b className="bold" style={{ color: "var(--text)" }}>Quick fill</b> — pick a block, then click or drag across cells.
          </span>
        </div>
        <div className="sched-brushes" role="toolbar" aria-label="Quick fill blocks">
          {BRUSHES.map((b) => {
            const kind = cellKind(b.value);
            const active = brush === b.value;
            return (
              <button
                key={b.value}
                type="button"
                className={cx("sched-brush", active && "active")}
                style={cellStyle(kind)}
                aria-pressed={active}
                onClick={() => onBrush(active ? null : b.value)}
              >
                <span className="dot" />
                {b.value}
              </button>
            );
          })}
          <button
            type="button"
            className={cx("sched-brush eraser", brush === "" && "active")}
            aria-pressed={brush === ""}
            onClick={() => onBrush(brush === "" ? null : "")}
          >
            <Eraser size={13} />
            Erase
          </button>
          {brush !== null && (
            <button type="button" className="sched-brush-done" onClick={() => onBrush(null)}>
              Done painting
            </button>
          )}
        </div>
      </div>
      <div className="row wrap" style={{ gap: 6 }}>
        <Button size="sm" variant="ghost" icon={RotateCcw} onClick={onReset}>
          Reset to default
        </Button>
        {partnerName && (
          <Button size="sm" variant="ghost" icon={CopyPlus} onClick={onCopy}>
            Copy {partnerName}'s
          </Button>
        )}
      </div>
    </div>
  );
}

/* ========================================================== today plan */

function TodayPlan({ subject, other, subjectIsMe, dayIdx, today, nowMin, onPlan }) {
  const statuses = slotStatuses(subject.schedule, dayIdx, nowMin);
  const items = subject.schedule
    .map((r) => {
      const value = String(r.cells[dayIdx] || "").trim();
      return { id: r.id, label: r.label, value, kind: cellKind(value), range: parseRange(r.label) || parseRange(value) };
    })
    .filter((r) => r.value);
  const otherByLabel = new Map((other?.schedule || []).map((r) => [normLabel(r.label), String(r.cells[dayIdx] || "").trim()]));
  const study = items.filter((r) => STUDY_KINDS.includes(r.kind));
  const studyMin = study.reduce((a, r) => a + (r.range ? r.range.end - r.range.start : 0), 0);
  const otherName = other ? (subjectIsMe ? other.name : "You") : null;

  return (
    <Card
      title={subjectIsMe ? "Today's plan" : `${subject.name}'s day`}
      icon={Sun}
      sub={formatDay(today, { weekday: "long", day: "numeric", month: "short" })}
      actions={
        study.length > 0 && (
          <span className="sched-summary">
            {study.length} study block{study.length === 1 ? "" : "s"}
            {studyMin > 0 && ` · ${durLabel(studyMin)}`}
          </span>
        )
      }
    >
      {items.length === 0 ? (
        <EmptyState
          compact
          emoji="🌤️"
          title="Nothing planned today"
          text={subjectIsMe ? "Fill in today's column to see your day as a timeline." : `${subject.name} has a free day today.`}
          action={
            subjectIsMe && (
              <Button size="sm" icon={Pencil} onClick={onPlan}>
                Plan today
              </Button>
            )
          }
        />
      ) : (
        <ol className="sched-tl">
          {items.map((it) => {
            const status = statuses[it.id];
            const theirs = other ? otherByLabel.get(normLabel(it.label)) : "";
            const theirKind = cellKind(theirs);
            const duel = !!theirs && theirKind === it.kind && STUDY_KINDS.includes(it.kind);
            return (
              <li key={it.id} className={cx("sched-tl-item", status)} style={{ "--c": KINDS[it.kind]?.color || "var(--text-3)" }}>
                <span className="sched-tl-dot" aria-hidden="true" />
                <div className="sched-tl-body">
                  <div className="row between" style={{ gap: 8 }}>
                    <span className="sched-tl-time">
                      {it.label || "Untitled"}
                      {it.range && <span className="faint"> · {durLabel(it.range.end - it.range.start)}</span>}
                    </span>
                    {status === "now" && <span className="sched-badge now">Now</span>}
                    {status === "next" && <span className="sched-badge next">Up next</span>}
                  </div>
                  <div className="sched-tl-what">{it.value}</div>
                  {theirs && (
                    <div className="sched-tl-vs">
                      <Avatar user={other} partner={subjectIsMe} size="xs" />
                      <span className="truncate">
                        <span className={subjectIsMe ? "text-partner bold" : "text-you bold"}>{otherName}:</span> {theirs}
                      </span>
                      {duel && (
                        <span className="sched-duel" title="You're both on the same subject in this slot — race to do more!">
                          <Swords />
                          Duel slot
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

/* ========================================================= week balance */

function WeekBalance({ me, partner }) {
  const mine = kindCounts(me.schedule);
  const theirs = partner ? kindCounts(partner.schedule) : null;
  const leader = theirs ? (mine.study > theirs.study ? "me" : theirs.study > mine.study ? "partner" : "tie") : null;
  const max = Math.max(1, ...STUDY_KINDS.map((k) => mine[k]));

  return (
    <Card title="Week balance" icon={Scale} sub="Study blocks per subject across the week">
      <div className="sched-bal-head">
        <div className={cx("sched-bal-side you", leader === "me" && "lead")}>
          <Avatar user={me} size="sm" />
          <div style={{ minWidth: 0 }}>
            <div className="sched-bal-num num">
              {mine.study}
              {leader === "me" && <Crown className="sched-crown" aria-label="More study blocks" />}
            </div>
            <div className="xs faint">You</div>
          </div>
        </div>
        {theirs ? (
          <>
            <span className="vs-badge">VS</span>
            <div className={cx("sched-bal-side partner", leader === "partner" && "lead")}>
              <Avatar user={partner} partner size="sm" />
              <div style={{ minWidth: 0 }}>
                <div className="sched-bal-num num">
                  {theirs.study}
                  {leader === "partner" && <Crown className="sched-crown" aria-label="More study blocks" />}
                </div>
                <div className="xs faint truncate">{partner.name}</div>
              </div>
            </div>
          </>
        ) : (
          <div className="xs faint right" style={{ maxWidth: 180 }}>
            Invite your partner to compare timetables head-to-head.
          </div>
        )}
      </div>

      <div className="sched-bal-rows">
        {STUDY_KINDS.map((k) => (
          <div className={cx("sched-bal-row", !theirs && "solo")} key={k} style={{ "--c": KINDS[k].color }}>
            <span className="sched-bal-label">
              <i />
              <span className="truncate">{KINDS[k].label}</span>
            </span>
            {theirs ? (
              <>
                <span className="num text-you bold right">{mine[k]}</span>
                <DualBar me={mine[k]} partner={theirs[k]} />
                <span className="num text-partner bold">{theirs[k]}</span>
              </>
            ) : (
              <>
                <ProgressBar value={mine[k] / max} color={KINDS[k].color} />
                <span className="num bold right">{mine[k]}</span>
              </>
            )}
          </div>
        ))}
      </div>
      <p className="xs faint mt-16">
        Rest blocks: you {mine.rest}
        {theirs ? ` · ${partner.name} ${theirs.rest}` : ""}. Recovery counts too — burnout loses duels.
      </p>
    </Card>
  );
}

/* ================================================================ page */

export default function Schedule() {
  const { me, partner, ctx, team } = useTeam();
  const toast = useToast();
  const confirm = useConfirm();
  const now = useNow(30000);

  const [view, setView] = useState("me");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState([]);
  const [base, setBase] = useState([]);
  const [brush, setBrush] = useState(null); // null = typing, "" = eraser, else block text
  const [saving, setSaving] = useState(false);
  const [showInvalid, setShowInvalid] = useState(false);
  const [focusRowId, setFocusRowId] = useState(null);
  const paintingRef = useRef(false);

  useEffect(() => {
    const stop = () => {
      paintingRef.current = false;
    };
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, []);

  const viewPartner = view === "partner" && !!partner && !editing;
  const subject = viewPartner ? partner : me;
  const other = viewPartner ? me : partner;
  const rows = editing ? draft : subject?.schedule || [];

  const today = dayKey(new Date(now));
  const todayIdx = weekdayIndex(today);
  const nowMin = useMemo(() => {
    const d = new Date(now);
    return d.getHours() * 60 + d.getMinutes();
  }, [now]);
  const statuses = useMemo(() => slotStatuses(subject?.schedule || [], todayIdx, nowMin), [subject, todayIdx, nowMin]);
  const dirty = useMemo(() => editing && JSON.stringify(draft) !== JSON.stringify(base), [editing, draft, base]);
  const updatedAt = subject ? team?.schedule2?.[subject.uid]?.updatedAt : null;

  function startEdit(fromRows) {
    const mine = cloneRows(me.schedule);
    setBase(mine);
    setDraft(fromRows ? cloneRows(fromRows) : mine);
    setEditing(true);
    setView("me");
    setBrush(null);
    setShowInvalid(false);
    setFocusRowId(null);
  }

  useHotkey("e", () => startEdit(), !editing && !viewPartner && !!me);

  const updateCell = (r, c, value) =>
    setDraft((d) => d.map((row, i) => (i === r ? { ...row, cells: row.cells.map((x, j) => (j === c ? value : x)) } : row)));
  const updateLabel = (r, value) => setDraft((d) => d.map((row, i) => (i === r ? { ...row, label: value } : row)));
  const moveRow = (r, dir) =>
    setDraft((d) => {
      const to = r + dir;
      if (to < 0 || to >= d.length) return d;
      const next = [...d];
      [next[r], next[to]] = [next[to], next[r]];
      return next;
    });
  const deleteRow = (r) => setDraft((d) => d.filter((_, i) => i !== r));
  const addRow = () => {
    const id = newRowId();
    setFocusRowId(id);
    setBrush(null);
    setDraft((d) => [...d, { id, label: "", cells: Array(7).fill("") }]);
  };

  const paint = (r, c, drag) => {
    if (brush === null) return;
    if (drag) paintingRef.current = true;
    updateCell(r, c, brush);
  };
  const paintEnter = (r, c) => {
    if (paintingRef.current && brush !== null) updateCell(r, c, brush);
  };

  async function resetDefault() {
    const ok = await confirm({
      title: "Reset to the default timetable?",
      body: "Your draft is replaced by the starter week (college + evening DSA/GATE blocks). Nothing is saved until you hit Save.",
      confirmText: "Reset draft",
    });
    if (!ok) return;
    setDraft(cloneRows(DEFAULT_SCHEDULE_ROWS));
    setShowInvalid(false);
  }

  async function copyPartnerIntoDraft() {
    if (!partner) return;
    const ok = await confirm({
      title: `Copy ${partner.name}'s timetable?`,
      body: "Your draft is replaced by their week. You can tweak it before saving.",
      confirmText: "Copy timetable",
    });
    if (!ok) return;
    setDraft(cloneRows(partner.schedule));
    setShowInvalid(false);
  }

  async function copyToMine() {
    if (!partner) return;
    const ok = await confirm({
      title: `Use ${partner.name}'s week as yours?`,
      body: "Opens the editor with their timetable loaded. Nothing changes until you save.",
      confirmText: "Open in editor",
    });
    if (!ok) return;
    startEdit(partner.schedule);
    toast({ title: `${partner.name}'s week loaded`, description: "Review it, make it yours, then hit Save.", emoji: "📋" });
  }

  async function cancelEdit() {
    if (dirty) {
      const ok = await confirm({
        title: "Discard your changes?",
        body: "Edits to your timetable will be lost.",
        confirmText: "Discard",
        cancelText: "Keep editing",
        danger: true,
      });
      if (!ok) return;
    }
    setEditing(false);
    setBrush(null);
    setShowInvalid(false);
  }

  async function save() {
    if (saving) return;
    const cleaned = draft
      .map((r) => ({ ...r, label: r.label.trim(), cells: r.cells.map((c) => String(c || "").trim()) }))
      .filter((r) => r.label || r.cells.some(Boolean));
    if (cleaned.length === 0) {
      toast({ title: "Your timetable is empty", description: "Add at least one row with a label before saving.", tone: "warn" });
      return;
    }
    if (cleaned.some((r) => !r.label)) {
      setShowInvalid(true);
      toast({ title: "Every row needs a label", description: "Add a time like “6–8 PM” or a name like “College”.", tone: "warn" });
      return;
    }
    setSaving(true);
    try {
      await saveSchedule(ctx, cleaned);
      setEditing(false);
      setBrush(null);
      setShowInvalid(false);
      toast({
        title: "Timetable saved",
        description: partner ? `${partner.name} can see your updated week.` : "Your week is set — now go win it.",
        tone: "success",
        emoji: "🗓️",
      });
    } catch (err) {
      toast({ title: "Couldn't save your timetable", description: err?.message || "Please try again.", tone: "danger" });
    } finally {
      setSaving(false);
    }
  }

  const onGridKey = (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      save();
      return;
    }
    const { r, c } = e.currentTarget.dataset;
    const next = Number(r) + (e.shiftKey ? -1 : 1);
    const el = e.currentTarget.closest("table")?.querySelector(`[data-r="${next}"][data-c="${c}"]`);
    if (el) {
      el.focus();
      el.select?.();
    }
  };

  if (!me) return null;

  const headerActions = editing ? (
    <>
      {dirty && <span className="sched-unsaved">Unsaved changes</span>}
      <Button variant="ghost" icon={X} onClick={cancelEdit}>
        Cancel
      </Button>
      <Button variant="primary" icon={Save} loading={saving} onClick={save}>
        Save
      </Button>
    </>
  ) : (
    <>
      {partner && (
        <Segmented
          value={viewPartner ? "partner" : "me"}
          onChange={setView}
          options={[
            { value: "me", label: "Mine" },
            { value: "partner", label: `${partner.name}'s` },
          ]}
        />
      )}
      {viewPartner ? (
        <Button icon={CopyPlus} onClick={copyToMine}>
          Copy to mine
        </Button>
      ) : (
        <Button variant="primary" icon={Pencil} onClick={() => startEdit()} title="Edit timetable (E)">
          Edit
        </Button>
      )}
    </>
  );

  const cardTitle = editing ? "Editing your timetable" : viewPartner ? `${partner.name}'s timetable` : "Your timetable";
  const cardSub = editing
    ? "Type in any cell, or use quick fill to paint blocks."
    : `Mon – Sun · evening & night slots${updatedAt ? ` · updated ${timeAgo(updatedAt)}` : ""}`;

  return (
    <div className="page sched-page">
      <PageHeader title="Schedule" sub="Your weekly study timetable — plan your evenings around college." actions={headerActions} />

      <Card
        className={cx("sched-card", viewPartner && "glow-partner", editing && "glow-you")}
        title={cardTitle}
        icon={CalendarDays}
        sub={cardSub}
        actions={
          viewPartner ? (
            <span className="sched-readonly">
              <Eye size={13} />
              Read-only
            </span>
          ) : null
        }
      >
        {viewPartner && (
          <div className="sched-partner-banner">
            <Avatar user={partner} partner size="sm" />
            <div className="grow small">
              You're peeking at <b className="text-partner">{partner.name}</b>'s week. Spot their weak days — and plan to outwork them.
            </div>
          </div>
        )}

        {editing && (
          <BrushBar
            brush={brush}
            onBrush={setBrush}
            onReset={resetDefault}
            onCopy={copyPartnerIntoDraft}
            partnerName={partner?.name}
          />
        )}

        {rows.length === 0 && !editing ? (
          <EmptyState
            icon={CalendarDays}
            title={viewPartner ? `${partner.name} hasn't set up a timetable` : "No time slots yet"}
            text={viewPartner ? "Nudge them to plan their week." : "Add your college hours and study blocks to plan the week."}
            action={
              !viewPartner && (
                <Button variant="primary" icon={Plus} onClick={() => startEdit()}>
                  Build my timetable
                </Button>
              )
            }
          />
        ) : (
          <div className="sched-scroll">
            <table
              className={cx("sched-table", editing && "editing", brush !== null && "painting")}
              style={brush !== null ? { "--brush": KINDS[cellKind(brush)]?.color || "var(--text-3)" } : undefined}
            >
              <thead>
                <tr>
                  <th scope="col" className="sched-corner">
                    <span className="sr-only">Time slot</span>
                  </th>
                  {WEEKDAY_SHORT.map((d, i) => (
                    <th key={d} scope="col" className={cx("sched-day", i === todayIdx && "is-today")}>
                      {d}
                      {i === todayIdx && <span className="sched-today-dot" title="Today" />}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {editing
                  ? draft.map((row, r) => (
                      <EditRow
                        key={row.id}
                        row={row}
                        r={r}
                        count={draft.length}
                        todayIdx={todayIdx}
                        brush={brush}
                        invalid={showInvalid && !row.label.trim() && row.cells.some((c) => c.trim())}
                        autoFocus={row.id === focusRowId}
                        onCell={updateCell}
                        onLabel={updateLabel}
                        onMove={moveRow}
                        onDelete={deleteRow}
                        onPaint={paint}
                        onPaintEnter={paintEnter}
                        onKey={onGridKey}
                      />
                    ))
                  : rows.map((row, r) => <ReadRow key={`${row.id}-${r}`} row={row} todayIdx={todayIdx} status={statuses[row.id]} />)}
              </tbody>
            </table>
          </div>
        )}

        {editing && (
          <div className="sched-editfoot">
            <Button size="sm" icon={Plus} onClick={addRow}>
              Add row
            </Button>
            <div className="sched-hint">
              <span className="kbd">Enter</span> next row
              <span className="kbd">Shift+Enter</span> previous
              <span className="kbd">Ctrl+Enter</span> save
            </div>
          </div>
        )}

        <div className="sched-legend">
          <Legend items={LEGEND_KINDS.map((k) => ({ label: KINDS[k].label, color: KINDS[k].color }))} />
        </div>
      </Card>

      <div className="grid grid-2 mt-16 sched-bottom">
        <TodayPlan
          subject={subject}
          other={other}
          subjectIsMe={!viewPartner}
          dayIdx={todayIdx}
          today={today}
          nowMin={nowMin}
          onPlan={() => startEdit()}
        />
        <WeekBalance me={me} partner={partner} />
      </div>
    </div>
  );
}
