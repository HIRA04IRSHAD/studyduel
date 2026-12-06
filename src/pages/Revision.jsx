// Revision — spaced-repetition cards for the concepts and mistakes you keep
// forgetting. Review what's due, grade your recall, and every review earns
// duel points.
import { useCallback, useMemo, useState } from "react";
import {
  Brain,
  Plus,
  Play,
  Pencil,
  Trash2,
  Award,
  RotateCcw,
  Search,
  ExternalLink,
  Eye,
  X,
  Flame,
  CalendarClock,
  Layers,
  Trophy,
  Sparkles,
  Crown,
  Users,
  UserPlus,
  Lightbulb,
  ArrowLeft,
  Zap,
  Check,
  Link2,
} from "lucide-react";
import { useTeam } from "../context/TeamContext";
import { useToast, useConfirm } from "../context/FeedbackContext";
import * as A from "../lib/actions";
import { TAGS, POINTS, REVIEW_INTERVALS } from "../lib/constants";
import { todayKey, addDays, diffDays, relativeDayLabel, formatDay } from "../lib/dates";
import { useHotkey, useCopy, inviteLink } from "../lib/hooks";
import {
  Button,
  IconButton,
  Card,
  PageHeader,
  Field,
  Input,
  Textarea,
  Select,
  Tabs,
  Chip,
  Tag,
  Stat,
  ProgressBar,
  DualBar,
  EmptyState,
  Callout,
  Modal,
  cx,
} from "../components/ui";
import "./Revision.css";

/* --------------------------------------------------------------- helpers */

const TAG_OPTIONS = TAGS.map((t) => ({ value: t.id, label: t.label }));
const LAST_STAGE = REVIEW_INTERVALS.length - 1;
const LEVELS = REVIEW_INTERVALS.length;

const GRADES = [
  { id: "again", label: "Again", key: "1", tone: "again", hint: "Forgot it" },
  { id: "hard", label: "Hard", key: "2", tone: "hard", hint: "Struggled" },
  { id: "good", label: "Good", key: "3", tone: "good", hint: "Recalled it" },
  { id: "easy", label: "Easy", key: "4", tone: "easy", hint: "Instant" },
];

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const clampStage = (s) => Math.min(LAST_STAGE, Math.max(0, Number(s) || 0));

/** Mirror of actions.reviewCard's scheduling — what a grade would do. */
function nextSchedule(card, grade) {
  const stage = clampStage(card.stage);
  if (grade === "again") return { stage: 0, interval: 1 };
  if (grade === "hard") return { stage, interval: Math.max(1, Math.round(REVIEW_INTERVALS[stage] / 2)) };
  if (grade === "easy") {
    const s = Math.min(stage + 2, LAST_STAGE);
    return { stage: s, interval: REVIEW_INTERVALS[s] };
  }
  const s = Math.min(stage + 1, LAST_STAGE);
  return { stage: s, interval: REVIEW_INTERVALS[s] };
}

function formatInterval(days) {
  if (days === 1) return "1 day";
  if (days % 30 === 0) return plural(days / 30, "month");
  if (days % 7 === 0) return plural(days / 7, "week");
  return `${days} days`;
}

/** Filled level dots: 0 for a brand-new card, stage+1 once reviewed. */
function levelOf(card) {
  return card.reviews ? clampStage(card.stage) + 1 : 0;
}

function dueInfo(card, today) {
  if (card.archived) return { text: "Mastered", tone: "mastered" };
  if (!card.due) return { text: "Not scheduled", tone: "" };
  const d = diffDays(today, card.due);
  if (d < 0) return { text: `Overdue by ${plural(-d, "day")}`, tone: "overdue" };
  if (d === 0) return { text: "Due today", tone: "today" };
  if (d === 1) return { text: "Due tomorrow", tone: "" };
  if (d < 7) return { text: `Due in ${d} days`, tone: "" };
  return { text: `Due ${relativeDayLabel(card.due)}`, tone: "" };
}

function matches(card, q) {
  if (!q) return true;
  const hay = `${card.title || ""} ${card.note || ""} ${card.tag || ""}`.toLowerCase();
  return hay.includes(q);
}

/* Deterministic confetti pieces for the finish screen. */
const CONFETTI = Array.from({ length: 18 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  delay: ((i * 7) % 10) / 10,
  dur: 2.2 + ((i * 13) % 10) / 10,
  rot: (i * 47) % 360,
  emoji: ["🎉", "✨", "🧠", "⭐", "🎊", "💚"][i % 6],
}));

/* ----------------------------------------------------------- small bits */

function LevelDots({ card, size }) {
  const filled = levelOf(card);
  return (
    <span className={cx("rev-dots", size)} role="img" aria-label={filled ? `Level ${filled} of ${LEVELS}` : "New card"} title={filled ? `Level ${filled} of ${LEVELS}` : "New card"}>
      {Array.from({ length: LEVELS }, (_, i) => (
        <i key={i} className={cx(i < filled && "on")} />
      ))}
    </span>
  );
}

function Kbd({ children }) {
  return <span className="kbd">{children}</span>;
}

/* ---------------------------------------------------------- card modal */

function CardModal({ ctx, card, onClose }) {
  const toast = useToast();
  const editing = !!card;
  const [title, setTitle] = useState(card?.title || "");
  const [tag, setTag] = useState(card?.tag && TAGS.some((t) => t.id === card.tag) ? card.tag : "GATE");
  const [note, setNote] = useState(card?.note || "");
  const [link, setLink] = useState(card?.link || "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = (e) => {
    e.preventDefault();
    if (saving) return;
    const t = title.trim();
    if (!t) {
      setError("Give the card a title — the question or concept to recall.");
      return;
    }
    const payload = { title: t.slice(0, 160), tag, note: note.trim(), link: A.normalizeUrl(link) };
    setSaving(true);
    const onFail = (err) => toast({ title: "Couldn't save the card", description: err?.message, tone: "danger" });
    try {
      // Writes apply locally right away (live listener) — don't block the modal on the server ack.
      if (editing) {
        Promise.resolve(A.updateRevisionCard(ctx, card.id, payload)).catch(onFail);
        toast({ title: "Card updated", tone: "success", emoji: "✏️", duration: 2400 });
      } else {
        Promise.resolve(A.addRevisionCard(ctx, payload)).catch(onFail);
        toast({ title: "Card added", description: `First review ${relativeDayLabel(addDays(todayKey(), 1)).toLowerCase()}.`, tone: "success", emoji: "🧠" });
      }
      onClose();
    } catch (err) {
      setSaving(false);
      onFail(err);
    }
  };

  // Ctrl/Cmd+Enter submits from the notes textarea.
  const onNoteKey = (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(e);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? "Edit card" : "New revision card"}
      desc={editing ? "Tweak the prompt or the answer — the schedule stays as it is." : "Capture a concept or a mistake you don't want to repeat."}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="rev-card-form" icon={Check} loading={saving}>
            {editing ? "Save changes" : "Add card"}
          </Button>
        </>
      }
    >
      <form id="rev-card-form" className="stack" onSubmit={submit} noValidate>
        <Field label="Title (front of the card)" error={error} hint="Phrase it as a question or a concept to recall.">
          {(id) => (
            <Input
              id={id}
              autoFocus
              maxLength={160}
              placeholder="e.g. Banker's algorithm safety check"
              value={title}
              invalid={!!error}
              onChange={(e) => {
                setTitle(e.target.value);
                setError("");
              }}
            />
          )}
        </Field>
        <Field label="Tag">{(id) => <Select id={id} value={tag} onChange={(e) => setTag(e.target.value)} options={TAG_OPTIONS} />}</Field>
        <Field label="Answer / explanation" hint="Shown when you reveal the card. Ctrl+Enter to save.">
          {(id) => (
            <Textarea
              id={id}
              rows={5}
              placeholder={"e.g. Find a sequence where each process's Need ≤ Work.\nIf all finish → safe state."}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={onNoteKey}
            />
          )}
        </Field>
        <Field label="Reference link" hint="Optional — a video, article or the problem you got wrong.">
          {(id) => <Input id={id} icon={Link2} type="text" inputMode="url" autoComplete="off" spellCheck={false} placeholder="leetcode.com/problems/… or any URL" value={link} onChange={(e) => setLink(e.target.value)} />}
        </Field>
        {!editing && (
          <Callout tone="info" icon={Lightbulb}>
            <b>How spaced repetition works:</b> each time you recall a card correctly the gap grows ({REVIEW_INTERVALS.join(" → ")} days). Forget it and it comes back
            tomorrow. Every review is worth <b>+{POINTS.review} duel points</b>.
          </Callout>
        )}
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------ review session */

function FinishScreen({ results, onBack, nextDue, partnerName }) {
  const count = results.length;
  const byGrade = Object.fromEntries(GRADES.map((g) => [g.id, results.filter((r) => r.grade === g.id).length]));
  const recalled = byGrade.good + byGrade.easy;
  const pct = count ? Math.round((recalled / count) * 100) : 0;
  return (
    <div className="rev-finish animate-in">
      <div className="rev-confetti" aria-hidden="true">
        {CONFETTI.map((c, i) => (
          <span key={i} style={{ left: `${c.left}%`, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s`, "--rot": `${c.rot}deg` }}>
            {c.emoji}
          </span>
        ))}
      </div>
      <div className="rev-finish-emoji">{count ? "🎉" : "👋"}</div>
      <h2 className="rev-finish-title">{count ? "Session complete!" : "Session ended"}</h2>
      <p className="muted rev-finish-sub">
        {count
          ? `You reviewed ${plural(count, "card")} and earned +${count * POINTS.review} duel points${partnerName ? ` — ${partnerName} will feel that.` : "."}`
          : "No cards were graded this time. They're still waiting for you."}
      </p>
      {count > 0 && (
        <>
          <div className="rev-finish-stats">
            <div>
              <b className="num text-you">+{count * POINTS.review}</b>
              <span>duel points</span>
            </div>
            <div>
              <b className="num">{pct}%</b>
              <span>recalled</span>
            </div>
            <div>
              <b className="num">{count}</b>
              <span>{count === 1 ? "review" : "reviews"}</span>
            </div>
          </div>
          <div className="rev-finish-grades">
            {GRADES.map((g) => (
              <span key={g.id} className={cx("rev-grade-pill", g.tone)}>
                {g.label} <b className="num">{byGrade[g.id]}</b>
              </span>
            ))}
          </div>
        </>
      )}
      {nextDue && <p className="small faint">Next card due {relativeDayLabel(nextDue).toLowerCase() === "tomorrow" ? "tomorrow" : `on ${formatDay(nextDue)}`}.</p>}
      <Button variant="primary" size="lg" icon={ArrowLeft} onClick={onBack} autoFocus>
        Back to cards
      </Button>
    </div>
  );
}

function ReviewSession({ queue, ctx, onExit, nextDue, partnerName }) {
  const toast = useToast();
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [results, setResults] = useState([]);
  const [ended, setEnded] = useState(false);
  const finished = ended || index >= queue.length;
  const card = finished ? null : queue[index];

  const reveal = useCallback(() => {
    if (!finished) setRevealed(true);
  }, [finished]);

  const grade = useCallback(
    (g) => {
      if (!card || !revealed) return;
      Promise.resolve(A.reviewCard(ctx, card, g)).catch((err) => toast({ title: "Couldn't save that review", description: err?.message, tone: "danger" }));
      setResults((r) => [...r, { id: card.id, grade: g }]);
      setRevealed(false);
      setIndex((i) => i + 1);
    },
    [card, revealed, ctx, toast]
  );

  const onSpace = useCallback(() => {
    if (!revealed) reveal();
  }, [revealed, reveal]);
  const g1 = useCallback(() => grade("again"), [grade]);
  const g2 = useCallback(() => grade("hard"), [grade]);
  const g3 = useCallback(() => grade("good"), [grade]);
  const g4 = useCallback(() => grade("easy"), [grade]);
  useHotkey(" ", onSpace, !finished);
  useHotkey("Enter", onSpace, !finished && !revealed);
  useHotkey("1", g1, !finished && revealed);
  useHotkey("2", g2, !finished && revealed);
  useHotkey("3", g3, !finished && revealed);
  useHotkey("4", g4, !finished && revealed);

  const back = () => onExit(results.length);

  if (finished) {
    return (
      <div className="rev-session">
        <FinishScreen results={results} onBack={back} nextDue={nextDue} partnerName={partnerName} />
      </div>
    );
  }

  const done = index;
  const total = queue.length;
  const stage = clampStage(card.stage);

  return (
    <div className="rev-session">
      <div className="rev-session-top">
        <Button variant="ghost" size="sm" icon={X} onClick={() => setEnded(true)}>
          End session
        </Button>
        <div className="rev-session-progress">
          <span className="num bold">
            {done + 1} <span className="faint">/ {total}</span>
          </span>
          <ProgressBar value={done / total} thin />
        </div>
        <span className="rev-session-pts num" title="Points earned this session">
          <Zap size={14} /> +{results.length * POINTS.review}
        </span>
      </div>

      <div className={cx("rev-flash", revealed && "revealed")} key={card.id}>
        <div className="rev-flash-meta">
          <Tag tag={card.tag || "Other"} dot />
          <LevelDots card={card} />
          <span className="xs faint">{card.reviews ? `Reviewed ${plural(card.reviews, "time")}` : "First review"}</span>
        </div>

        <h2 className="rev-flash-title">{card.title}</h2>

        {!revealed ? (
          <div className="rev-flash-cta">
            <p className="small faint">Recall the answer in your head, then check yourself.</p>
            <Button variant="primary" size="lg" icon={Eye} onClick={reveal} autoFocus>
              Show answer
            </Button>
            <span className="xs faint">
              <Kbd>Space</Kbd> to reveal
            </span>
          </div>
        ) : (
          <div className="rev-answer animate-in">
            <div className="section-label">Answer</div>
            {card.note ? <div className="rev-answer-note">{card.note}</div> : <p className="small faint">No notes on this card — grade how well you recalled it.</p>}
            {card.link && (
              <a className="rev-answer-link" href={card.link} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={14} /> <span className="truncate">{card.link.replace(/^https?:\/\//, "")}</span>
              </a>
            )}
          </div>
        )}
      </div>

      {revealed && (
        <div className="rev-grades animate-in" role="group" aria-label="How well did you recall it?">
          {GRADES.map((g) => {
            const next = nextSchedule({ stage }, g.id);
            return (
              <button key={g.id} type="button" className={cx("rev-grade", g.tone)} onClick={() => grade(g.id)}>
                <span className="rev-grade-label">{g.label}</span>
                <span className="rev-grade-int num">{formatInterval(next.interval)}</span>
                <span className="rev-grade-hint">
                  <Kbd>{g.key}</Kbd> {g.hint}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {revealed && <p className="xs faint center">Each review is +{POINTS.review} duel points, whatever the grade. Be honest — the schedule adapts.</p>}
    </div>
  );
}

/* ----------------------------------------------------------- hero cards */

function ReviewHero({ due, overdue, nextDue, nextDueCount, forecast, onStart, onAdd, hasCards }) {
  if (!hasCards) {
    return (
      <Card className="rev-hero">
        <EmptyState
          emoji="🧠"
          title="Build your second brain"
          text="Add a card for every concept you keep forgetting or mistake you keep repeating — a GATE formula, a DP pattern, an OS edge case. We'll resurface it right before you'd forget."
          action={
            <Button variant="primary" icon={Plus} onClick={onAdd}>
              Add your first card
            </Button>
          }
        />
      </Card>
    );
  }
  const max = Math.max(1, ...forecast.map((f) => f.count));
  return (
    <Card className={cx("rev-hero", due > 0 && "has-due")}>
      {due > 0 ? (
        <div className="rev-hero-main">
          <div className="rev-hero-icon">
            <Brain />
          </div>
          <div className="grow">
            <div className="rev-hero-title">
              {plural(due, "card")} waiting for you
            </div>
            <p className="small muted">
              {overdue > 0 ? (
                <>
                  <span className="text-danger bold">{overdue} overdue</span> — clear them before they slip away.{" "}
                </>
              ) : (
                "Right on schedule. "
              )}
              Worth <b className="text-you">+{due * POINTS.review} duel points</b>.
            </p>
          </div>
          <Button variant="primary" size="lg" icon={Play} onClick={onStart} className="rev-hero-btn">
            Start review ({due} due)
          </Button>
        </div>
      ) : (
        <div className="rev-hero-main">
          <div className="rev-hero-icon done">🎉</div>
          <div className="grow">
            <div className="rev-hero-title">All caught up</div>
            <p className="small muted">
              {nextDue ? (
                <>
                  Next up: <b>{plural(nextDueCount, "card")}</b> {relativeDayLabel(nextDue) === "Tomorrow" ? "tomorrow" : `on ${formatDay(nextDue)}`}. Add more cards to keep the points flowing.
                </>
              ) : (
                "Every active card is mastered. Add new ones as you study."
              )}
            </p>
          </div>
          <Button icon={Plus} onClick={onAdd} className="rev-hero-btn">
            Add card
          </Button>
        </div>
      )}
      <div className="rev-forecast" aria-label="Cards due over the next 7 days">
        {forecast.map((f) => (
          <div key={f.day} className={cx("rev-forecast-day", f.isToday && "today")} title={`${f.count} due ${f.label}`}>
            <div className="rev-forecast-bar">
              <i style={{ height: `${(f.count / max) * 100}%` }} className={cx(!f.count && "empty")} />
            </div>
            <b className="num">{f.count}</b>
            <span>{f.short}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function DuelCard({ partner, meSum, partnerSum, teamId }) {
  const copy = useCopy();
  if (!partner || !partnerSum) {
    return (
      <Card title="Revision duel" icon={Users}>
        <EmptyState
          compact
          emoji="🤝"
          title="Revise head-to-head"
          text="Invite your study partner and see who clears their cards first every day."
          action={
            <Button size="sm" variant="soft" icon={UserPlus} onClick={() => copy(inviteLink(teamId), "Invite link copied")}>
              Copy invite link
            </Button>
          }
        />
      </Card>
    );
  }
  const mine = meSum.today.rev;
  const theirs = partnerSum.today.rev;
  const leader = mine > theirs ? "me" : theirs > mine ? "partner" : null;
  const wMine = meSum.week.rev;
  const wTheirs = partnerSum.week.rev;
  const theirDue = partnerSum.dueCards.length;
  return (
    <Card title="Revision duel" icon={Users} sub="Reviews today">
      <div className="rev-duel">
        <div className="rev-duel-side you">
          <span className="xs muted">You</span>
          <b className="num">
            {mine}
            {leader === "me" && <Crown size={16} className="rev-crown" aria-label="Leading" />}
          </b>
        </div>
        <span className="vs-badge">VS</span>
        <div className="rev-duel-side partner">
          <span className="xs muted truncate">{partner.name}</span>
          <b className="num">
            {leader === "partner" && <Crown size={16} className="rev-crown" aria-label="Leading" />}
            {theirs}
          </b>
        </div>
      </div>
      <DualBar me={mine} partner={theirs} />
      <div className="rev-duel-foot xs faint">
        <span>
          This week <b className="text-you num">{wMine}</b> vs <b className="text-partner num">{wTheirs}</b>
        </span>
        <span>{theirDue ? `${partner.name} has ${theirDue} due` : `${partner.name} is caught up`}</span>
      </div>
    </Card>
  );
}

/* --------------------------------------------------------- library rows */

function CardRow({ card, today, onReview, onEdit, onToggleMastered, onDelete }) {
  const due = dueInfo(card, today);
  return (
    <div className={cx("list-item hoverable rev-row", card.archived && "archived")}>
      <div className="grow rev-row-main">
        <div className="rev-row-title">
          <button type="button" className="rev-row-name truncate" onClick={() => onEdit(card)} title="Edit card">
            {card.title}
          </button>
        </div>
        {card.note && <div className="rev-row-note truncate">{card.note.split("\n")[0]}</div>}
        <div className="rev-row-meta">
          <Tag tag={card.tag || "Other"} />
          <LevelDots card={card} size="sm" />
          <span className={cx("rev-due", due.tone)}>
            <CalendarClock size={12} /> {due.text}
          </span>
          <span className="xs faint num">{plural(card.reviews || 0, "review")}</span>
        </div>
      </div>
      <div className="actions rev-row-actions">
        {!card.archived && <IconButton icon={Play} label="Review now" size="sm" onClick={() => onReview(card)} />}
        <IconButton icon={Pencil} label="Edit card" size="sm" onClick={() => onEdit(card)} />
        <IconButton icon={card.archived ? RotateCcw : Award} label={card.archived ? "Restore to reviews" : "Mark as mastered"} size="sm" onClick={() => onToggleMastered(card)} />
        <IconButton icon={Trash2} label="Delete card" danger size="sm" onClick={() => onDelete(card)} />
      </div>
    </div>
  );
}

const EMPTY_TEXT = {
  due: { emoji: "🎉", title: "All caught up", text: "Nothing is due right now. Come back when the next card is ready." },
  upcoming: { emoji: "🗓️", title: "Nothing scheduled", text: "Cards you review get scheduled into the future and show up here." },
  all: { emoji: "🧠", title: "No cards yet", text: "Add your first card to start building long-term memory." },
  mastered: { emoji: "🏆", title: "No mastered cards yet", text: "Mark a card as mastered once you know it cold — it leaves the review queue." },
};

/* ----------------------------------------------------------------- page */

function RevisionPage({ team }) {
  const { me, meSum, partner, partnerSum, ctx, teamId } = team;
  const toast = useToast();
  const confirm = useConfirm();
  const [session, setSession] = useState(null); // { id, cards }
  const [modal, setModal] = useState(null); // { card } | { card: null }
  const [tab, setTab] = useState("due");
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState("all");
  const [confirming, setConfirming] = useState(false);
  const today = todayKey();

  const cards = me.revision;
  const active = useMemo(() => cards.filter((c) => !c.archived), [cards]);
  const mastered = useMemo(() => cards.filter((c) => c.archived), [cards]);
  const dueCards = meSum.dueCards;
  const overdue = dueCards.filter((c) => c.due < today).length;
  const upcoming = useMemo(() => active.filter((c) => !c.due || c.due > today), [active, today]);

  const nextDue = useMemo(() => upcoming.reduce((min, c) => (c.due && (!min || c.due < min) ? c.due : min), null), [upcoming]);
  const nextDueCount = nextDue ? upcoming.filter((c) => c.due === nextDue).length : 0;

  const forecast = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const day = addDays(today, i);
        const count = i === 0 ? dueCards.length : active.filter((c) => c.due === day).length;
        const label = relativeDayLabel(day);
        return { day, count, label: label.toLowerCase() === "today" ? "today (incl. overdue)" : label, short: i === 0 ? "Today" : formatDay(day, { weekday: "short" }), isToday: i === 0 };
      }),
    [today, dueCards, active]
  );

  const tabLists = useMemo(
    () => ({
      due: dueCards,
      upcoming,
      all: cards,
      mastered: [...mastered].sort((a, b) => (Number(b.lastReviewed) || 0) - (Number(a.lastReviewed) || 0)),
    }),
    [dueCards, upcoming, cards, mastered]
  );

  const q = query.trim().toLowerCase();
  const tabList = tabLists[tab];
  const searched = useMemo(() => tabList.filter((c) => matches(c, q)), [tabList, q]);
  const tagCounts = useMemo(() => {
    const m = {};
    for (const c of searched) m[c.tag || "Other"] = (m[c.tag || "Other"] || 0) + 1;
    return m;
  }, [searched]);
  const visible = tagFilter === "all" ? searched : searched.filter((c) => (c.tag || "Other") === tagFilter);

  const reviewsToday = meSum.today.rev;

  /* ----------------------------------------------------------- handlers */
  const startSession = (list) => {
    if (!list.length) return;
    setSession({ id: `${list[0].id}-${list.length}-${reviewsToday}`, cards: list.map((c) => ({ ...c })) });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const exitSession = useCallback((count) => {
    setSession(null);
    if (count > 0) toast({ title: `${plural(count, "review")} logged`, description: `+${count * POINTS.review} duel points`, tone: "success", emoji: "🧠", duration: 2600 });
  }, [toast]);

  const openAdd = useCallback(() => setModal({ card: null }), []);
  const closeModal = useCallback(() => setModal(null), []);
  useHotkey("n", openAdd, !session && !modal && !confirming);

  const toggleMastered = async (card) => {
    try {
      if (card.archived) {
        await A.updateRevisionCard(ctx, card.id, { archived: false, due: !card.due || card.due < today ? today : card.due });
        toast({ title: "Back in rotation", description: `“${card.title}” is due ${!card.due || card.due <= today ? "today" : relativeDayLabel(card.due).toLowerCase()}.`, emoji: "🔁", duration: 2600 });
      } else {
        await A.updateRevisionCard(ctx, card.id, { archived: true });
        toast({ title: "Mastered 🏆", description: `“${card.title}” left the review queue.`, tone: "success", emoji: "🎓", duration: 2600 });
      }
    } catch (err) {
      toast({ title: "Couldn't update the card", description: err?.message, tone: "danger" });
    }
  };

  const deleteCard = async (card) => {
    setConfirming(true);
    const ok = await confirm({
      title: "Delete this card?",
      body: `“${card.title}”${card.reviews ? ` and its ${plural(card.reviews, "review")} of progress` : ""} will be gone for good. Points already earned stay.`,
      confirmText: "Delete card",
      danger: true,
    });
    setConfirming(false);
    if (!ok) return;
    try {
      await A.deleteRevisionCard(ctx, card.id);
      toast({ title: "Card deleted", emoji: "🗑️", duration: 2400 });
    } catch (err) {
      toast({ title: "Couldn't delete the card", description: err?.message, tone: "danger" });
    }
  };

  /* ------------------------------------------------------------ session */
  if (session) {
    return (
      <div className="page rev-page">
        <ReviewSession key={session.id} queue={session.cards} ctx={ctx} onExit={exitSession} nextDue={nextDue} partnerName={partner?.name} />
      </div>
    );
  }

  const tabs = [
    { value: "due", label: "Due", count: dueCards.length },
    { value: "upcoming", label: "Upcoming", count: upcoming.length },
    { value: "all", label: "All", count: cards.length },
    { value: "mastered", label: "Mastered", count: mastered.length },
  ];
  const empty = EMPTY_TEXT[tab];
  const filtering = !!q || tagFilter !== "all";

  return (
    <div className="page rev-page">
      <PageHeader
        title="Revision"
        sub="Revise what you keep forgetting — spaced repetition that brings each card back right before it fades."
        actions={
          <>
            {dueCards.length > 0 && (
              <Button icon={Play} onClick={() => startSession(dueCards)}>
                Review {dueCards.length}
              </Button>
            )}
            <Button variant="primary" icon={Plus} onClick={openAdd}>
              Add card
            </Button>
          </>
        }
      />

      <div className="grid grid-4 rev-stats">
        <Stat
          label="Due today"
          icon={Flame}
          value={dueCards.length}
          tone={dueCards.length ? "var(--warn)" : undefined}
          sub={overdue ? <span className="text-danger">{overdue} overdue</span> : dueCards.length ? "Right on schedule" : "Nothing waiting"}
        />
        <Stat label="Active cards" icon={Layers} value={active.length} sub={`${upcoming.length} scheduled ahead`} />
        <Stat label="Mastered" icon={Trophy} value={mastered.length} sub={cards.length ? `${Math.round((mastered.length / cards.length) * 100)}% of all cards` : "Know it cold? Archive it"} />
        <Stat
          label="Reviews today"
          icon={Sparkles}
          value={reviewsToday}
          tone={reviewsToday ? "var(--you)" : undefined}
          sub={
            <>
              <span className="text-you">+{reviewsToday * POINTS.review}</span> duel points
            </>
          }
        />
      </div>

      <div className="rev-top">
        <ReviewHero
          due={dueCards.length}
          overdue={overdue}
          nextDue={nextDue}
          nextDueCount={nextDueCount}
          forecast={forecast}
          hasCards={cards.length > 0}
          onStart={() => startSession(dueCards)}
          onAdd={openAdd}
        />
        <DuelCard partner={partner} meSum={meSum} partnerSum={partnerSum} teamId={teamId} />
      </div>

      <Card
        className="rev-library"
        title="Card library"
        icon={Layers}
        sub={cards.length ? `${plural(cards.length, "card")} · ${plural(meSum.totals.rev, "review")} all time` : "Your cards live here"}
        actions={
          <Button size="sm" variant="ghost" icon={Plus} onClick={openAdd}>
            New card <span className="kbd rev-kbd-hint">N</span>
          </Button>
        }
      >
        <Tabs
          value={tab}
          onChange={(v) => {
            setTab(v);
            setTagFilter("all");
          }}
          options={tabs}
          className="rev-tabs"
        />

        <div className="rev-filters">
          <div className="rev-search">
            <Input icon={Search} placeholder="Search cards…" aria-label="Search cards" value={query} onChange={(e) => setQuery(e.target.value)} size="sm" />
          </div>
          <div className="rev-chips">
            <Chip active={tagFilter === "all"} count={searched.length} onClick={() => setTagFilter("all")}>
              All tags
            </Chip>
            {TAGS.filter((t) => tagCounts[t.id] || tagFilter === t.id).map((t) => (
              <Chip key={t.id} active={tagFilter === t.id} count={tagCounts[t.id] || 0} onClick={() => setTagFilter(tagFilter === t.id ? "all" : t.id)}>
                <span className="rev-chip-dot" style={{ background: t.color }} />
                {t.label}
              </Chip>
            ))}
          </div>
        </div>

        {visible.length === 0 ? (
          filtering && tabList.length > 0 ? (
            <EmptyState
              icon={Search}
              title="No matching cards"
              text="Try another search or tag."
              action={
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setQuery("");
                    setTagFilter("all");
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              emoji={empty.emoji}
              title={empty.title}
              text={tab === "due" && nextDue ? `Next card is due ${relativeDayLabel(nextDue).toLowerCase() === "tomorrow" ? "tomorrow" : `on ${formatDay(nextDue)}`}.` : empty.text}
              action={
                tab === "all" || (tab === "due" && !cards.length) ? (
                  <Button size="sm" variant="primary" icon={Plus} onClick={openAdd}>
                    Add a card
                  </Button>
                ) : null
              }
            />
          )
        ) : (
          <>
            {tab === "due" && visible.length > 1 && (
              <div className="rev-bulk">
                <span className="small muted">{plural(visible.length, "card")} ready</span>
                <Button size="sm" variant="soft" icon={Play} onClick={() => startSession(visible)}>
                  Review {filtering ? "these" : "all"}
                </Button>
              </div>
            )}
            <div className="list rev-list">
              {visible.map((c) => (
                <CardRow
                  key={c.id}
                  card={c}
                  today={today}
                  onReview={(card) => startSession([card])}
                  onEdit={(card) => setModal({ card })}
                  onToggleMastered={toggleMastered}
                  onDelete={deleteCard}
                />
              ))}
            </div>
          </>
        )}
      </Card>

      {modal && <CardModal key={modal.card?.id || "new"} ctx={ctx} card={modal.card} onClose={closeModal} />}
    </div>
  );
}

export default function Revision() {
  const team = useTeam();
  if (!team.me || !team.meSum) return null;
  return <RevisionPage team={team} />;
}
