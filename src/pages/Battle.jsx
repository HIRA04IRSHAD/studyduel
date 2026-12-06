import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  Swords,
  Crown,
  Trophy,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Copy,
  Link2,
  Share2,
  UserPlus,
  Send,
  Flame,
  CheckCircle2,
  Code2,
  Timer,
  GraduationCap,
  FileText,
  Brain,
  Zap,
  Target,
  Hourglass,
  Coins,
  Trash2,
  Plus,
  History,
  MessagesSquare,
  Award,
  Info,
  Handshake,
  Check,
  X,
  Lock,
} from "lucide-react";
import { useTeam } from "../context/TeamContext";
import { useToast, useConfirm } from "../context/FeedbackContext";
import { createChallenge, respondChallenge, deleteChallenge, sendTaunt } from "../lib/actions";
import {
  weeklyDuel,
  lifetimeRecord,
  challengeState,
  achievements,
  statFor,
  sumRange,
  isOnline,
  focusingNow,
} from "../lib/selectors";
import { POINTS, TAUNTS, CHEERS, CHALLENGE_METRICS } from "../lib/constants";
import {
  dayKey,
  addDays,
  diffDays,
  startOfWeek,
  formatDay,
  relativeDayLabel,
  timeAgo,
  formatTime,
  formatMinutes,
  WEEKDAY_SHORT,
} from "../lib/dates";
import { useNow, useCopy, useHotkey, inviteLink } from "../lib/hooks";
import {
  Button,
  IconButton,
  Card,
  PageHeader,
  Field,
  Input,
  Select,
  Segmented,
  Chip,
  ProgressBar,
  DualBar,
  Avatar,
  EmptyState,
  Callout,
  Modal,
  Tag,
  cx,
} from "../components/ui";
import "./Battle.css";

/* ================================================================ helpers */

const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

const METRIC = Object.fromEntries(CHALLENGE_METRICS.map((m) => [m.id, m]));
/** challenge metric → day-stat field (mirrors selectors.challengeState) */
const METRIC_FIELD = { tasks: "tasksDone", lc: "lc", focus: "focus", topics: "topics", points: "points" };
/** sensible 7-day targets per metric, scaled by challenge length */
const METRIC_BASE = { tasks: 30, lc: 20, focus: 600, topics: 12, points: 1500 };
const METRIC_STEP = { focus: 30, points: 50 };

function suggestTarget(metric, days) {
  const step = METRIC_STEP[metric] || 1;
  const raw = ((METRIC_BASE[metric] || 10) * days) / 7;
  return Math.max(step, Math.round(raw / step) * step);
}

/** "20 problems", "10h 00m", "1500 pts" */
function fmtMetric(metric, value) {
  const v = Math.round(Number(value) || 0);
  if (metric === "focus") return formatMinutes(v);
  return `${v} ${METRIC[metric]?.unit || ""}`.trim();
}

function presenceOf(status) {
  if (focusingNow(status)) return "focus";
  if (isOnline(status)) return "online";
  return null;
}

function presenceLabel(status) {
  if (focusingNow(status)) return `Focusing${status.label ? ` · ${status.label}` : ""}`;
  if (isOnline(status)) return "Online now";
  return status?.lastSeen ? `Active ${timeAgo(status.lastSeen)}` : "Offline";
}

/** Short human breakdown of a day stat: ["3 tasks", "2 problems", "45m focus"] */
function breakdown(stat) {
  const parts = [];
  if (stat.tasksDone) parts.push(plural(stat.tasksDone, "task"));
  if (stat.lc) parts.push(plural(stat.lc, "problem"));
  if (stat.focus) parts.push(`${formatMinutes(stat.focus)} focus`);
  if (stat.topics) parts.push(plural(stat.topics, "topic"));
  if (stat.pyq) parts.push(plural(stat.pyq, "PYQ"));
  if (stat.rev) parts.push(plural(stat.rev, "review"));
  return parts;
}

function winnerOf(a, b) {
  if (a > b) return "me";
  if (b > a) return "partner";
  return a || b ? "tie" : null;
}

/* =========================================================== invite bits */

function InvitePanel({ teamId }) {
  const copy = useCopy();
  const link = inviteLink(teamId);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  async function share() {
    try {
      await navigator.share({ title: "Join my StudyDuel team", text: `Duel me on StudyDuel — team code ${teamId}`, url: link });
    } catch {
      /* share sheet dismissed */
    }
  }
  return (
    <div className="bt-invite">
      <div className="bt-invite-avatar" aria-hidden="true">
        <UserPlus />
      </div>
      <div className="bt-invite-title">No rival yet</div>
      <p className="bt-invite-text">Share your team code — the duel starts the moment your partner joins.</p>
      <button type="button" className="bt-code" onClick={() => copy(teamId, "Team code copied")} aria-label={`Copy team code ${teamId}`}>
        <span className="mono">{teamId}</span>
        <Copy />
      </button>
      <div className="row wrap bt-invite-actions">
        <Button size="sm" variant="soft" icon={Link2} onClick={() => copy(link, "Invite link copied")}>
          Copy invite link
        </Button>
        {canShare && (
          <Button size="sm" icon={Share2} onClick={share}>
            Share
          </Button>
        )}
      </div>
    </div>
  );
}

function InviteButton({ teamId, label = "Copy invite link" }) {
  const copy = useCopy();
  return (
    <Button size="sm" variant="soft" icon={Link2} onClick={() => copy(inviteLink(teamId), "Invite link copied")}>
      {label}
    </Button>
  );
}

/* ============================================================ scoreboard */

function HeroSide({ user, isPartner, stat, streak, crowned, presence, sub }) {
  const parts = breakdown(stat);
  return (
    <div className={cx("bt-side", isPartner ? "them" : "me", crowned && "crowned")}>
      <div className="bt-avatar-wrap">
        {crowned && <Crown className="bt-crown" aria-label="Leading today" />}
        <Avatar user={user} partner={isPartner} size="xl" presence={presence} />
      </div>
      <div className="bt-side-name truncate">{user.name}</div>
      <div className="bt-side-sub truncate" title={sub}>
        {sub}
      </div>
      <div className="bt-points num" aria-label={`${stat.points} points today`}>
        {stat.points}
        <small>pts</small>
      </div>
      <div className="bt-side-break">{parts.length ? parts.slice(0, 3).join(" · ") : "No points yet today"}</div>
      <div className={cx("bt-side-streak", streak.activeToday && "lit")}>
        <Flame size={13} className={streak.activeToday ? "flame" : undefined} />
        {plural(streak.current, "day")} streak
      </div>
    </div>
  );
}

function LeaderBanner({ my, their, partnerName }) {
  const diff = Math.abs(my - their);
  if (!my && !their)
    return (
      <div className="bt-banner neutral">
        <Zap size={15} />
        <span>Fresh slate — first to score takes the lead.</span>
      </div>
    );
  if (my === their)
    return (
      <div className="bt-banner neutral">
        <Handshake size={15} />
        <span>
          Dead heat at <b className="num">{my}</b> pts — the next move decides it.
        </span>
      </div>
    );
  if (my > their)
    return (
      <div className="bt-banner me">
        <Crown size={15} />
        <span>
          You lead by <b className="num">{diff}</b> pts — keep the pressure on 🔥
        </span>
      </div>
    );
  const need = diff + 1;
  const problems = Math.ceil(need / POINTS.lc);
  const pomodoros = Math.ceil(need / (25 * POINTS.focusPerMin));
  return (
    <div className="bt-banner them">
      <Crown size={15} />
      <span>
        {partnerName} leads by <b className="num">{diff}</b> pts — {plural(problems, "DSA problem")} or {plural(pomodoros, "pomodoro")} flips it ⚔️
      </span>
    </div>
  );
}

function WeeklyLine({ duel, meName, partnerName }) {
  const { wins, leader } = duel;
  if (!wins.me && !wins.partner && !wins.ties) return <span className="faint">No duels decided yet</span>;
  const meFirst = leader !== "partner";
  const first = meFirst ? { name: meName, n: wins.me, cls: "text-you" } : { name: partnerName, n: wins.partner, cls: "text-partner" };
  const second = meFirst ? { name: partnerName, n: wins.partner, cls: "text-partner" } : { name: meName, n: wins.me, cls: "text-you" };
  return (
    <span>
      <b className={first.cls}>{first.name}</b> — {plural(first.n, "win")}; <b className={second.cls}>{second.name}</b> — {plural(second.n, "win")}
      <span className="faint"> · {plural(wins.ties, "tie")}</span>
    </span>
  );
}

function Scoreboard({ me, partner, meSum, partnerSum, today, duel, record, isCurrentWeek, weekRange, teamId }) {
  const myStat = statFor(meSum.stats, today);
  const theirStat = partner ? statFor(partnerSum.stats, today) : null;
  const my = myStat.points;
  const their = theirStat ? theirStat.points : 0;
  const lead = partner && (my || their) && my !== their ? (my > their ? "me" : "partner") : null;
  const totalRec = record ? record.me + record.partner + record.ties : 0;

  return (
    <section className={cx("card bt-hero", !partner && "solo")} aria-label="Today's duel">
      <div className="row between bt-hero-top">
        <span className="section-label">Today's duel · {formatDay(today, { weekday: "long", day: "numeric", month: "short" })}</span>
        <span className="bt-live">
          <i aria-hidden="true" />
          Live
        </span>
      </div>

      <div className="bt-arena">
        <HeroSide user={me} stat={myStat} streak={meSum.streak} crowned={lead === "me"} sub="You" />
        <div className="bt-vs-col">
          <span className="vs-badge bt-vs">VS</span>
          {partner && (my || their) ? <span className="bt-gap num">{Math.abs(my - their)} pt gap</span> : null}
        </div>
        {partner ? (
          <HeroSide
            user={partner}
            isPartner
            stat={theirStat}
            streak={partnerSum.streak}
            crowned={lead === "partner"}
            presence={presenceOf(partner.status)}
            sub={presenceLabel(partner.status)}
          />
        ) : (
          <InvitePanel teamId={teamId} />
        )}
      </div>

      {partner && (
        <>
          <DualBar me={my} partner={their} className="bt-hero-bar" />
          <LeaderBanner my={my} their={their} partnerName={partner.name} />
        </>
      )}

      <div className="bt-hero-foot">
        {partner ? (
          <>
            <div className="bt-foot-item">
              <span className="bt-foot-icon">
                <Trophy size={15} />
              </span>
              <div className="grow">
                <div className="bt-foot-label">
                  Weekly winner{isCurrentWeek ? " · so far" : ` · ${weekRange}`}
                </div>
                <div className="bt-foot-value">
                  <WeeklyLine duel={duel} meName={me.name} partnerName={partner.name} />
                </div>
              </div>
            </div>
            <div className="bt-foot-item">
              <span className="bt-foot-icon">
                <History size={15} />
              </span>
              <div className="grow">
                <div className="bt-foot-label">Lifetime record (W–L–T)</div>
                <div className="bt-foot-value num">
                  <b className="text-you">{record.me}</b>–<b className="text-partner">{record.partner}</b>–<span className="muted">{record.ties}</span>
                  {totalRec > 0 && <span className="faint"> · {Math.round((record.me / totalRec) * 100)}% win rate</span>}
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="bt-foot-item">
              <span className="bt-foot-icon">
                <Zap size={15} />
              </span>
              <div className="grow">
                <div className="bt-foot-label">This week</div>
                <div className="bt-foot-value">
                  <b className="text-you num">{sumRange(meSum.stats, startOfWeek(today), today).points}</b> pts banked
                </div>
              </div>
            </div>
            <div className="bt-foot-item">
              <span className="bt-foot-icon">
                <Flame size={15} />
              </span>
              <div className="grow">
                <div className="bt-foot-label">Best streak</div>
                <div className="bt-foot-value">{plural(meSum.streak.best, "day")}</div>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/* ============================================================ week strip */

function DayMark({ d, solo }) {
  if (d.future) return <span className="bt-day-mark" />;
  if (solo)
    return <span className="bt-day-mark">{d.me > 0 ? <Flame size={14} className="text-you" aria-label="Active day" /> : <span className="faint">·</span>}</span>;
  if (d.winner === "me") return <span className="bt-day-mark"><Crown size={15} className="text-you" aria-label="You won" /></span>;
  if (d.winner === "partner") return <span className="bt-day-mark"><Crown size={15} className="text-partner" aria-label="Partner won" /></span>;
  if (d.winner === "tie") return <span className="bt-day-mark"><Handshake size={15} className="muted" aria-label="Tie" /></span>;
  return (
    <span className="bt-day-mark faint" aria-label="No duel">
      ·
    </span>
  );
}

function DayCol({ d, index, max, solo, meName, partnerName }) {
  const h = (v) => `${Math.max(v ? 6 : 0, Math.round((v / max) * 100))}%`;
  const tip = d.future
    ? `${formatDay(d.day)} · upcoming`
    : solo
    ? `${formatDay(d.day)} · ${d.me} pts`
    : `${formatDay(d.day)} · ${meName} ${d.me} – ${d.partner} ${partnerName}`;
  const win = solo ? (d.me > 0 && !d.future ? "me" : null) : d.winner;
  return (
    <div className={cx("bt-day", d.future && "future", d.isToday && "today", win && `win-${win}`)} title={tip}>
      <div className="bt-day-head">
        <span className="bt-day-name">{WEEKDAY_SHORT[index]}</span>
        <span className="bt-day-date num">{formatDay(d.day, { day: "numeric" })}</span>
      </div>
      <DayMark d={d} solo={solo} />
      <div className="bt-day-bars" aria-hidden="true">
        <i className="me" style={{ height: d.future ? 0 : h(d.me) }} />
        {!solo && <i className="them" style={{ height: d.future ? 0 : h(d.partner) }} />}
      </div>
      <div className="bt-day-pts num">
        <span className="text-you">{d.future ? "–" : d.me}</span>
        {!solo && <span className="text-partner">{d.future ? "–" : d.partner}</span>}
      </div>
      {d.isToday && <span className="bt-day-today">Today</span>}
    </div>
  );
}

function WeekStrip({ duel, solo, today, weekAnchor, onShift, onReset, meName, partnerName, weekRange }) {
  const weeksAgo = Math.round(diffDays(startOfWeek(weekAnchor), startOfWeek(today)) / 7);
  const isCurrent = weeksAgo <= 0;
  const title = isCurrent ? "This week" : weeksAgo === 1 ? "Last week" : `${weeksAgo} weeks ago`;
  const max = Math.max(1, ...duel.days.map((d) => Math.max(d.me, solo ? 0 : d.partner)));
  const activeDays = duel.days.filter((d) => d.me > 0).length;

  return (
    <Card
      title={`${title} · daily duels`}
      sub={weekRange}
      icon={CalendarDays}
      className="bt-week-card"
      actions={
        <div className="row bt-nav" style={{ gap: 4 }}>
          <IconButton icon={ChevronLeft} label="Previous week" onClick={() => onShift(-7)} />
          {!isCurrent && (
            <Button size="sm" variant="ghost" onClick={onReset}>
              This week
            </Button>
          )}
          <IconButton icon={ChevronRight} label="Next week" onClick={() => onShift(7)} disabled={isCurrent} />
        </div>
      }
    >
      <div className="bt-week" role="list">
        {duel.days.map((d, i) => (
          <div role="listitem" key={d.day} className="bt-week-cell">
            <DayCol d={d} index={i} max={max} solo={solo} meName={meName} partnerName={partnerName} />
          </div>
        ))}
      </div>

      {solo ? (
        <div className="bt-week-foot solo">
          <span>
            <b className="text-you num">{duel.totals.me}</b> pts across {plural(activeDays, "active day")}
          </span>
          <span className="faint small">Daily duels start once your partner joins.</span>
        </div>
      ) : (
        <div className="bt-week-foot">
          <div className="bt-week-total me">
            <span className="bt-week-who">{meName}</span>
            <span className="num">
              <b className="text-you">{duel.totals.me}</b> pts
            </span>
          </div>
          <div className="bt-week-score" aria-label={`Daily wins ${duel.wins.me} to ${duel.wins.partner}, ${plural(duel.wins.ties, "tie")}`}>
            <span className="num">
              <b className="text-you">{duel.wins.me}</b>
              <span className="faint"> – </span>
              <b className="text-partner">{duel.wins.partner}</b>
            </span>
            <span className="xs faint">
              daily wins{duel.wins.ties ? ` · ${plural(duel.wins.ties, "tie")}` : ""}
            </span>
          </div>
          <div className="bt-week-total them">
            <span className="bt-week-who">{partnerName}</span>
            <span className="num">
              <b className="text-partner">{duel.totals.partner}</b> pts
            </span>
          </div>
        </div>
      )}
    </Card>
  );
}

/* =========================================================== head-to-head */

const RANGES = [
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "all", label: "All time" },
];

const H2H_ROWS = [
  { key: "points", label: "Duel points", icon: Zap },
  { key: "tasksDone", label: "Tasks completed", icon: CheckCircle2 },
  { key: "lc", label: "DSA problems", icon: Code2 },
  { key: "focus", label: "Focus time", icon: Timer, format: formatMinutes },
  { key: "topics", label: "GATE topics", icon: GraduationCap },
  { key: "pyq", label: "PYQs", icon: FileText },
  { key: "rev", label: "Revision reviews", icon: Brain },
];

function rangeStats(sum, range, today) {
  if (!sum) return null;
  if (range === "today") return statFor(sum.stats, today);
  if (range === "week") return sumRange(sum.stats, startOfWeek(today), today);
  return sum.totals;
}

function H2HRow({ row }) {
  const fmt = row.format || ((v) => v);
  const win = winnerOf(row.me, row.partner);
  const Icon = row.icon;
  return (
    <div className="bt-h2h-row">
      <div className={cx("bt-h2h-val me num", win === "me" && "win", win === "partner" && "lose")}>
        {win === "me" && <Crown size={12} aria-label="Ahead" />}
        {fmt(row.me)}
      </div>
      <div className="bt-h2h-mid">
        <div className="bt-h2h-label">
          <Icon size={13} />
          <span className="truncate">{row.label}</span>
        </div>
        <DualBar me={row.me} partner={row.partner} />
      </div>
      <div className={cx("bt-h2h-val them num", win === "partner" && "win", win === "me" && "lose")}>
        {fmt(row.partner)}
        {win === "partner" && <Crown size={12} aria-label="Ahead" />}
      </div>
    </div>
  );
}

function SoloRow({ row }) {
  const fmt = row.format || ((v) => v);
  const Icon = row.icon;
  return (
    <div className="bt-solo-row">
      <span className="bt-h2h-label">
        <Icon size={13} />
        {row.label}
      </span>
      <b className="num text-you">{fmt(row.me)}</b>
    </div>
  );
}

function HeadToHead({ me, partner, meSum, partnerSum, today, teamId }) {
  const [range, setRange] = useState("week");
  const mine = rangeStats(meSum, range, today);
  const theirs = rangeStats(partnerSum, range, today);
  const rows = H2H_ROWS.map((r) => ({ ...r, me: mine[r.key] || 0, partner: theirs ? theirs[r.key] || 0 : 0 }));
  const standing = [
    { key: "streak", label: "Streak (current)", icon: Flame, me: meSum.streak.current, partner: partnerSum?.streak.current || 0, format: (v) => `${v}d` },
    { key: "best", label: "Best streak", icon: Award, me: meSum.streak.best, partner: partnerSum?.streak.best || 0, format: (v) => `${v}d` },
    { key: "solved", label: "DSA total solved", icon: Code2, me: meSum.dsa.solved, partner: partnerSum?.dsa.solved || 0 },
    {
      key: "syllabus",
      label: "GATE syllabus covered",
      icon: GraduationCap,
      me: Math.round(meSum.gate.percent * 100),
      partner: Math.round((partnerSum?.gate.percent || 0) * 100),
      format: (v) => `${v}%`,
    },
  ];
  const all = [...rows, ...standing];
  const won = all.filter((r) => r.me > r.partner).length;
  const lost = all.filter((r) => r.partner > r.me).length;
  const rangeLabel = RANGES.find((r) => r.value === range)?.label.toLowerCase();

  const sub = partner
    ? won === lost
      ? `Level at ${won}–${lost} across categories`
      : won > lost
      ? `You lead ${won}–${lost} across categories`
      : `${partner.name} leads ${lost}–${won} across categories`
    : "Your numbers — comparisons unlock when your partner joins";

  return (
    <Card title="Head-to-head" sub={sub} icon={Swords} className="bt-h2h-card">
      <Segmented full value={range} onChange={setRange} options={RANGES} className="mb-16" />

      {partner ? (
        <>
          <div className="bt-h2h-names">
            <span className="row">
              <Avatar user={me} size="xs" />
              <b className="text-you truncate">{me.name}</b>
            </span>
            <span className="xs faint">{rangeLabel}</span>
            <span className="row end">
              <b className="text-partner truncate">{partner.name}</b>
              <Avatar user={partner} partner size="xs" />
            </span>
          </div>
          <div className="bt-h2h-list">
            {rows.map((r) => (
              <H2HRow key={r.key} row={r} />
            ))}
          </div>
          <div className="bt-h2h-divider">
            <span className="section-label">Standing</span>
          </div>
          <div className="bt-h2h-list">
            {standing.map((r) => (
              <H2HRow key={r.key} row={r} />
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="bt-solo-list">
            {all.map((r) => (
              <SoloRow key={r.key} row={r} />
            ))}
          </div>
          <EmptyState
            compact
            emoji="🥊"
            title="Comparisons need a rival"
            text="Invite your study partner and every row here turns into a head-to-head bar."
            action={<InviteButton teamId={teamId} />}
          />
        </>
      )}
    </Card>
  );
}

/* ============================================================ challenges */

function ChSection({ label, count, actions, children }) {
  return (
    <div className="bt-ch-section">
      <div className="row between bt-ch-section-head">
        <span className="section-label">
          {label}
          {count != null && <span className="bt-ch-count">{count}</span>}
        </span>
        {actions}
      </div>
      {children}
    </div>
  );
}

function ChallengeHead({ ch, emoji, meta, badge }) {
  const title = ch.title || `First to ${fmtMetric(ch.metric, ch.target)}`;
  return (
    <div className="bt-ch-head">
      <span className="bt-ch-emoji" aria-hidden="true">
        {emoji}
      </span>
      <div className="grow">
        <div className="bt-ch-title truncate" title={title}>
          {title}
        </div>
        <div className="bt-ch-meta">{meta}</div>
      </div>
      {badge}
    </div>
  );
}

function Terms({ ch }) {
  return (
    <div className="bt-ch-terms">
      <span>
        <Target size={13} /> First to {fmtMetric(ch.metric, ch.target)}
      </span>
      <span>
        <Hourglass size={13} /> {plural(ch.days || 7, "day")}
      </span>
      {ch.stake && (
        <span className="bt-ch-stake">
          <Coins size={13} /> {ch.stake}
        </span>
      )}
    </div>
  );
}

function PendingCard({ ch, incoming, canAccept = true, otherName, onAccept, onDecline, onCancel }) {
  return (
    <div className={cx("bt-ch pending", incoming ? "incoming" : "outgoing")}>
      <ChallengeHead
        ch={ch}
        emoji={incoming ? "⚔️" : "📨"}
        meta={`${incoming ? `${otherName} challenged you` : `Sent to ${otherName}`} · ${timeAgo(ch.createdAt)}`}
        badge={<Tag color={incoming ? "var(--partner)" : "var(--warn)"}>{incoming ? "Your move" : "Pending"}</Tag>}
      />
      <Terms ch={ch} />
      <div className="bt-ch-actions">
        {incoming ? (
          <>
            <span className="small faint grow">{canAccept ? "Clock starts when you accept." : `${otherName} has left the team.`}</span>
            <Button size="sm" variant="ghost" icon={X} onClick={() => onDecline(ch)}>
              Decline
            </Button>
            {canAccept && (
              <Button size="sm" variant="primary" icon={Check} onClick={() => onAccept(ch)}>
                Accept
              </Button>
            )}
          </>
        ) : (
          <>
            <span className="small faint grow bt-waiting">
              <Hourglass size={13} /> Waiting for {otherName}…
            </span>
            <Button size="sm" variant="ghost" onClick={() => onCancel(ch)}>
              Cancel
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function RaceLane({ name, value, target, metric, isPartner }) {
  const hit = value >= target;
  return (
    <div className="bt-lane">
      <div className="row between small">
        <span className={cx("bold truncate", isPartner ? "text-partner" : "text-you")}>{name}</span>
        <span className="num muted">
          {hit && <Check size={12} className={isPartner ? "text-partner" : "text-you"} style={{ display: "inline", marginRight: 3 }} />}
          {fmtMetric(metric, value)} <span className="faint">/ {fmtMetric(metric, target)}</span>
        </span>
      </div>
      <ProgressBar value={value / target} partner={isPartner} thick />
    </div>
  );
}

function ActiveCard({ ch, uid, otherUid, otherName, statsByUid, today }) {
  const st = challengeState(ch, statsByUid);
  const mine = st.progress[uid] || 0;
  const theirs = st.progress[otherUid] || 0;
  const total = ch.days || (ch.start && ch.end ? diffDays(ch.start, ch.end) + 1 : 7);
  const dayN = ch.start ? Math.min(total, Math.max(1, diffDays(ch.start, today) + 1)) : 1;
  const gap = Math.abs(mine - theirs);
  let status;
  if (st.decided) status = <span className="muted">Deciding the winner…</span>;
  else if (mine > theirs)
    status = (
      <span className="text-you">
        You're ahead by <b>{fmtMetric(ch.metric, gap)}</b>
      </span>
    );
  else if (theirs > mine)
    status = (
      <span className="text-partner">
        {otherName} is ahead by <b>{fmtMetric(ch.metric, gap)}</b>
      </span>
    );
  else status = <span className="muted">Neck and neck</span>;

  return (
    <div className="bt-ch active">
      <ChallengeHead
        ch={ch}
        emoji="🔥"
        meta={`${METRIC[ch.metric]?.label || "Duel points"} · day ${dayN} of ${total} · ends ${formatDay(ch.end)}`}
        badge={<Tag color="var(--warn)">{st.daysLeft === 0 ? "Last day" : `${st.daysLeft}d left`}</Tag>}
      />
      <div className="bt-race">
        <RaceLane name="You" value={mine} target={ch.target} metric={ch.metric} />
        <RaceLane name={otherName} value={theirs} target={ch.target} metric={ch.metric} isPartner />
      </div>
      <div className="bt-ch-foot">
        <span className="small">{status}</span>
        {ch.stake && (
          <span className="bt-ch-stake small">
            <Coins size={13} /> {ch.stake}
          </span>
        )}
      </div>
    </div>
  );
}

function DoneCard({ ch, uid, otherUid, otherName, statsByUid, onRemove }) {
  const declined = ch.status === "declined";
  const st = challengeState(ch, statsByUid);
  const mine = st.progress[uid] || 0;
  const theirs = st.progress[otherUid] || 0;
  const when = ch.resolvedAt ? formatDay(dayKey(ch.resolvedAt), { day: "numeric", month: "short", year: "numeric" }) : formatDay(ch.end);
  const won = ch.winner === uid;
  const tie = ch.winner === "tie";
  let result;
  if (declined) result = <Tag color="var(--text-3)">{ch.to === uid ? "You declined" : `${otherName} declined`}</Tag>;
  else if (tie) result = <Tag color="var(--text-2)">🤝 Tie</Tag>;
  else if (won) result = <Tag color="var(--you)">🏆 You won</Tag>;
  else result = <Tag color="var(--partner)">🏆 {otherName} won</Tag>;

  return (
    <div className={cx("bt-ch done", declined && "declined", won && "won", !won && !tie && !declined && "lost")}>
      <div className="bt-ch-head">
        <span className={cx("bt-ch-trophy", won && "won", tie && "tie")} aria-hidden="true">
          {declined ? <X size={16} /> : tie ? <Handshake size={16} /> : <Trophy size={16} />}
        </span>
        <div className="grow">
          <div className="bt-ch-title truncate">{ch.title || `First to ${fmtMetric(ch.metric, ch.target)}`}</div>
          <div className="bt-ch-meta">
            {when}
            {!declined && (
              <>
                {" · "}
                <span className="text-you num">{fmtMetric(ch.metric, mine)}</span>
                {" vs "}
                <span className="text-partner num">{fmtMetric(ch.metric, theirs)}</span>
              </>
            )}
          </div>
        </div>
        {result}
        <IconButton icon={Trash2} label="Remove from history" size="sm" danger onClick={() => onRemove(ch)} />
      </div>
      {ch.stake && !declined && (
        <div className="bt-ch-settle small">
          <Coins size={13} />
          <span className="grow">{ch.stake}</span>
          <span className="faint">{tie ? "Call it even" : won ? `${otherName} pays up` : "You pay up 😅"}</span>
        </div>
      )}
    </div>
  );
}

function ChallengesBoard({ challenges, uid, partner, ctx, statsByUid, today, teamId, onNew }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [showAll, setShowAll] = useState(false);

  const mine = challenges.filter((c) => c.from === uid || c.to === uid);
  const incoming = mine.filter((c) => c.status === "pending" && c.to === uid);
  const outgoing = mine.filter((c) => c.status === "pending" && c.from === uid);
  const active = mine.filter((c) => c.status === "active");
  const completed = mine
    .filter((c) => c.status === "done" || c.status === "declined")
    .sort((a, b) => (b.resolvedAt || b.createdAt || 0) - (a.resolvedAt || a.createdAt || 0));
  const decided = completed.filter((c) => c.status === "done");
  const rec = {
    w: decided.filter((c) => c.winner === uid).length,
    t: decided.filter((c) => c.winner === "tie").length,
  };
  rec.l = decided.length - rec.w - rec.t;

  const otherOf = (c) => (c.from === uid ? c.to : c.from);
  const nameOf = (otherUid) => (partner && otherUid === partner.uid ? partner.name : "Former partner");

  async function run(fn, success) {
    try {
      await fn();
      if (success) toast(success);
    } catch (e) {
      toast({ title: "Something went wrong", description: e?.message, tone: "danger" });
    }
  }

  const accept = (ch) =>
    run(() => respondChallenge(ctx, ch, true), {
      title: "Challenge accepted — it's on!",
      description: `${plural(ch.days || 7, "day")} on the clock, starting today.`,
      tone: "you",
      emoji: "⚔️",
    });
  const decline = (ch) =>
    run(() => respondChallenge(ctx, ch, false), { title: "Challenge declined", description: "Maybe next time.", emoji: "🏳️" });
  const cancel = async (ch) => {
    const ok = await confirm({
      title: "Cancel this challenge?",
      body: `“${ch.title || "Untitled challenge"}” will be withdrawn before ${nameOf(otherOf(ch))} can accept it.`,
      confirmText: "Withdraw challenge",
      cancelText: "Keep it",
      danger: true,
    });
    if (ok) run(() => deleteChallenge(ctx, ch.id), { title: "Challenge withdrawn", emoji: "↩️" });
  };
  const remove = async (ch) => {
    const ok = await confirm({
      title: "Remove from history?",
      body: "This challenge disappears for both of you. This can't be undone.",
      confirmText: "Remove",
      danger: true,
    });
    if (ok) run(() => deleteChallenge(ctx, ch.id), { title: "Removed from history", emoji: "🧹" });
  };
  const clearAll = async () => {
    const ok = await confirm({
      title: "Clear challenge history?",
      body: `Removes ${plural(completed.length, "finished challenge")} for both of you. Active and pending challenges stay. This can't be undone.`,
      confirmText: "Clear history",
      danger: true,
    });
    if (ok) run(() => Promise.all(completed.map((c) => deleteChallenge(ctx, c.id))), { title: "History cleared", emoji: "🧹" });
  };

  const sub =
    decided.length > 0
      ? `Challenge record ${rec.w}–${rec.l}${rec.t ? `–${rec.t}` : ""} · ${plural(active.length, "live challenge")}`
      : partner
      ? `Set a target, name the stakes — first to hit it wins`
      : "Head-to-head goals with stakes";

  const visibleDone = showAll ? completed : completed.slice(0, 4);

  return (
    <Card
      title="Challenges"
      sub={sub}
      icon={Target}
      className="bt-challenges"
      actions={
        <Button size="sm" variant="primary" icon={Plus} onClick={onNew} disabled={!partner} title={partner ? "New challenge (C)" : "Invite your partner first"}>
          New challenge
        </Button>
      }
    >
      {!partner && mine.length === 0 ? (
        <EmptyState
          emoji="🎯"
          title="Challenges need two players"
          text="Once your partner joins you can set targets like “first to 20 problems” — with a stake to make it hurt."
          action={<InviteButton teamId={teamId} />}
        />
      ) : mine.length === 0 ? (
        <EmptyState
          emoji="🎯"
          title="No challenges yet"
          text={`Throw down the gauntlet: pick a metric, a target and a stake. ${partner.name} has to accept before the clock starts.`}
          action={
            <Button size="sm" variant="primary" icon={Swords} onClick={onNew}>
              Challenge {partner.name}
            </Button>
          }
        />
      ) : (
        <div className="stack loose">
          {!partner && (
            <Callout tone="info">Your partner left the team — invite a new rival to start fresh challenges.</Callout>
          )}

          {incoming.length + outgoing.length > 0 && (
            <ChSection label="Pending" count={incoming.length + outgoing.length}>
              <div className="bt-ch-grid">
                {incoming.map((c) => (
                  <PendingCard key={c.id} ch={c} incoming canAccept={!!partner && c.from === partner.uid} otherName={nameOf(otherOf(c))} onAccept={accept} onDecline={decline} />
                ))}
                {outgoing.map((c) => (
                  <PendingCard key={c.id} ch={c} otherName={nameOf(otherOf(c))} onCancel={cancel} />
                ))}
              </div>
            </ChSection>
          )}

          <ChSection label="Active" count={active.length}>
            {active.length ? (
              <div className="bt-ch-grid">
                {active.map((c) => (
                  <ActiveCard key={c.id} ch={c} uid={uid} otherUid={otherOf(c)} otherName={nameOf(otherOf(c))} statsByUid={statsByUid} today={today} />
                ))}
              </div>
            ) : (
              <EmptyState
                compact
                emoji="⏳"
                title="Nothing live right now"
                text={incoming.length ? "Accept a pending challenge to start the clock." : "Start one — a week-long sprint is a great default."}
              />
            )}
          </ChSection>

          {completed.length > 0 && (
            <ChSection
              label="Completed"
              count={completed.length}
              actions={
                <Button size="sm" variant="ghost" icon={Trash2} onClick={clearAll}>
                  Clear history
                </Button>
              }
            >
              <div className="bt-ch-grid">
                {visibleDone.map((c) => (
                  <DoneCard key={c.id} ch={c} uid={uid} otherUid={otherOf(c)} otherName={nameOf(otherOf(c))} statsByUid={statsByUid} onRemove={remove} />
                ))}
              </div>
              {completed.length > 4 && (
                <Button size="sm" variant="ghost" className="mt-8" onClick={() => setShowAll((s) => !s)}>
                  {showAll ? "Show less" : `Show all ${completed.length}`}
                </Button>
              )}
            </ChSection>
          )}
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------- new challenge */

const DURATIONS = [
  { value: 3, label: "3 days" },
  { value: 7, label: "7 days" },
  { value: 14, label: "14 days" },
];
const STAKES = ["Loser buys chai ☕", "Winner picks the movie 🎬", "Loser does the dishes 🍽️", "Bragging rights 👑"];
const METRIC_OPTIONS = CHALLENGE_METRICS.map((m) => ({ value: m.id, label: m.label }));

function NewChallengeModal({ onClose, partner, ctx, meStats, partnerStats, today }) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [metric, setMetric] = useState("lc");
  const [days, setDays] = useState(7);
  const [targetInput, setTargetInput] = useState(null); // null → follow the suggestion
  const [stake, setStake] = useState("");
  const [busy, setBusy] = useState(false);

  const suggested = suggestTarget(metric, days);
  const targetStr = targetInput ?? String(suggested);
  const target = Math.floor(Number(targetStr));
  const valid = targetStr !== "" && Number.isFinite(target) && target >= 1;
  const autoTitle = `First to ${fmtMetric(metric, valid ? target : suggested)}`;
  const field = METRIC_FIELD[metric];
  const from = addDays(today, -6);
  const myPace = sumRange(meStats, from, today)[field];
  const theirPace = sumRange(partnerStats, from, today)[field];
  const unit = METRIC[metric]?.unit;

  async function submit(e) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    try {
      await createChallenge(ctx, {
        to: partner.uid,
        metric,
        target,
        days,
        stake: stake.trim(),
        title: title.trim() || autoTitle,
      });
      toast({ title: "Challenge sent!", description: `${partner.name} has to accept before the clock starts.`, tone: "you", emoji: "⚔️" });
      onClose();
    } catch (err) {
      toast({ title: "Couldn't send the challenge", description: err?.message, tone: "danger" });
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Challenge ${partner.name}`}
      desc="Set the terms. The clock starts when they accept."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="bt-challenge-form" variant="primary" icon={Swords} loading={busy} disabled={!valid}>
            Send challenge
          </Button>
        </>
      }
    >
      <form id="bt-challenge-form" className="stack" onSubmit={submit}>
        <Field label="Title" hint="Optional — leave blank and we'll name it for you.">
          {(id) => <Input id={id} autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={autoTitle} maxLength={60} />}
        </Field>

        <div className="bt-form-row">
          <Field label="Metric">
            {(id) => (
              <Select
                id={id}
                value={metric}
                options={METRIC_OPTIONS}
                onChange={(e) => {
                  setMetric(e.target.value);
                  setTargetInput(null);
                }}
              />
            )}
          </Field>
          <Field label="Target" error={valid ? null : "Enter a target of at least 1"}>
            {(id) => (
              <Input
                id={id}
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                value={targetStr}
                onChange={(e) => setTargetInput(e.target.value)}
                suffix={<span className="xs faint bt-suffix">{unit}</span>}
                className="bt-target-input"
                invalid={!valid}
              />
            )}
          </Field>
        </div>

        <div className="field">
          <span className="field-label">Duration</span>
          <Segmented full value={days} onChange={setDays} options={DURATIONS} />
        </div>

        <Field label="Stake" hint="Optional — what's on the line?">
          {(id) => <Input id={id} value={stake} onChange={(e) => setStake(e.target.value)} placeholder="Loser buys chai ☕" maxLength={80} />}
        </Field>
        <div className="row wrap bt-stake-chips">
          {STAKES.map((s) => (
            <Chip key={s} active={stake === s} onClick={() => setStake(stake === s ? "" : s)}>
              {s}
            </Chip>
          ))}
        </div>

        <div className="bt-pace">
          <span className="section-label">Last 7 days</span>
          <span className="num">
            <b className="text-you">You {fmtMetric(metric, myPace)}</b>
            <span className="faint"> · </span>
            <b className="text-partner">
              {partner.name} {fmtMetric(metric, theirPace)}
            </b>
          </span>
        </div>

        <Callout tone="info" icon={Info}>
          First to <b>{valid ? fmtMetric(metric, target) : "the target"}</b> within <b>{plural(days, "day")}</b> wins. If nobody gets there, the higher
          total at the deadline takes it.
        </Callout>
      </form>
    </Modal>
  );
}

/* ============================================================ trash talk */

function Bubble({ t, mine, author }) {
  return (
    <div className={cx("bt-msg", mine ? "mine" : "theirs")}>
      {!mine && <Avatar user={author} partner size="xs" />}
      <div className="bt-msg-body">
        <div className="bt-bubble">{t.msg}</div>
        <div className="bt-msg-meta" title={t.time ? formatTime(t.time) : undefined}>
          {mine ? "You" : author.name} · {t.time ? timeAgo(t.time) : "a while ago"}
        </div>
      </div>
    </div>
  );
}

function TrashTalk({ taunts, uid, me, partner, ctx, today, teamId }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [cooling, setCooling] = useState(false);
  const threadRef = useRef(null);

  const groups = useMemo(() => {
    const out = [];
    for (const t of taunts.slice(0, 25).reverse()) {
      const day = t.time ? dayKey(t.time) : "";
      const last = out[out.length - 1];
      if (last && last.day === day) last.items.push(t);
      else out.push({ day, items: [t] });
    }
    return out;
  }, [taunts]);
  const lastId = taunts[0]?.id;

  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  const isMine = (t) => (t.fromUid ? t.fromUid === uid : t.from === me.name);
  const authorOf = (t) => (partner && (!t.fromUid || t.fromUid === partner.uid) ? partner : { name: t.from || "Partner" });

  async function send(msg) {
    const m = String(msg || "").trim();
    if (!m || cooling || !partner) return false;
    setCooling(true);
    setTimeout(() => setCooling(false), 700);
    try {
      await sendTaunt(ctx, m);
      return true;
    } catch (e) {
      toast({ title: "Message not sent", description: e?.message, tone: "danger" });
      return false;
    }
  }

  async function onSubmit(e) {
    e.preventDefault();
    const m = text.trim();
    if (!m) return;
    setText("");
    const ok = await send(m);
    if (!ok) setText(m);
  }

  const todayCount = taunts.filter((t) => t.time && dayKey(t.time) === today && isMine(t)).length;

  return (
    <Card
      title="Trash talk"
      sub={partner ? `Keep ${partner.name} honest — or hype them up` : "Unlocks when your partner joins"}
      icon={MessagesSquare}
      className="bt-talk"
      actions={todayCount > 0 ? <span className="xs faint">{plural(todayCount, "message")} sent today</span> : null}
    >
      <div className="bt-quick">
        <div className="bt-quick-row">
          <span className="bt-quick-label">Taunts</span>
          <div className="bt-chips">
            {TAUNTS.map((t) => (
              <button key={t} type="button" className="bt-chip taunt" onClick={() => send(t)} disabled={!partner || cooling}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="bt-quick-row">
          <span className="bt-quick-label">Cheers</span>
          <div className="bt-chips">
            {CHEERS.map((t) => (
              <button key={t} type="button" className="bt-chip cheer" onClick={() => send(t)} disabled={!partner || cooling}>
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="bt-thread" ref={threadRef} aria-live="polite" aria-label="Messages">
        {groups.length === 0 ? (
          <EmptyState
            compact
            emoji="💬"
            title={partner ? "Quiet… too quiet" : "No one to roast yet"}
            text={partner ? "Fire the first taunt — or a cheer, if you're feeling generous." : "Invite your partner and let the banter begin."}
            action={partner ? null : <InviteButton teamId={teamId} />}
          />
        ) : (
          groups.map((g) => (
            <Fragment key={g.day || "undated"}>
              <div className="bt-thread-day">
                <span>{g.day ? relativeDayLabel(g.day) : "Earlier"}</span>
              </div>
              {g.items.map((t) => (
                <Bubble key={t.id} t={t} mine={isMine(t)} author={authorOf(t)} />
              ))}
            </Fragment>
          ))
        )}
      </div>

      <form className="bt-composer" onSubmit={onSubmit}>
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={partner ? `Say something to ${partner.name}…` : "Waiting for your partner…"}
          maxLength={140}
          disabled={!partner}
          aria-label="Message"
        />
        <Button type="submit" variant="primary" icon={Send} aria-label="Send message" title="Send (Enter)" disabled={!partner || !text.trim() || cooling} />
      </form>
    </Card>
  );
}

/* ========================================================== achievements */

function achValue(a, v) {
  if (a.id.startsWith("focus")) return formatMinutes(v);
  if (a.id.startsWith("gate")) return `${v}%`;
  return v;
}

function AchievementTile({ a, isPartner }) {
  return (
    <div className={cx("bt-ach", a.unlocked ? "unlocked" : "locked", isPartner && "partner")}>
      <div className="bt-ach-emoji" aria-hidden="true">
        {a.emoji}
      </div>
      <div className="bt-ach-body">
        <div className="bt-ach-label">
          <span className="truncate">{a.label}</span>
          {a.unlocked ? <Check size={13} className="bt-ach-check" aria-label="Unlocked" /> : <Lock size={11} className="faint" aria-label="Locked" />}
        </div>
        <div className="bt-ach-desc">{a.desc}</div>
        {!a.unlocked && (
          <div className="bt-ach-progress">
            <ProgressBar value={a.progress} partner={isPartner} thin />
            <span className="num">
              {achValue(a, a.value)} / {achValue(a, a.goal)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function AchievementsCard({ me, partner, meSum, partnerSum, record }) {
  const [who, setWho] = useState("me");
  const viewPartner = who === "partner" && !!partner;
  const mineList = achievements(me, meSum, { duelWins: record ? record.me : 0 });
  const theirList = partner ? achievements(partner, partnerSum, { duelWins: record ? record.partner : 0 }) : [];
  const list = viewPartner ? theirList : mineList;
  const unlocked = list.filter((a) => a.unlocked).length;
  const next = list.filter((a) => !a.unlocked).sort((a, b) => b.progress - a.progress)[0];
  const subject = viewPartner ? partner.name : "You";

  return (
    <Card
      title="Achievements"
      icon={Award}
      sub={
        partner
          ? `You ${mineList.filter((a) => a.unlocked).length} · ${partner.name} ${theirList.filter((a) => a.unlocked).length} of ${mineList.length} unlocked`
          : `${unlocked} of ${list.length} unlocked`
      }
      actions={
        partner ? (
          <Segmented
            value={viewPartner ? "partner" : "me"}
            onChange={setWho}
            options={[
              { value: "me", label: "You" },
              { value: "partner", label: partner.name },
            ]}
          />
        ) : null
      }
    >
      <div className="bt-ach-summary">
        <ProgressBar value={list.length ? unlocked / list.length : 0} partner={viewPartner} />
        <span className="small muted">
          {next ? (
            <>
              Next up for {subject === "You" ? "you" : subject}: <b>{next.emoji} {next.label}</b> · {Math.round(next.progress * 100)}%
            </>
          ) : (
            <>Every badge unlocked — legendary 👑</>
          )}
        </span>
      </div>
      <div className="bt-ach-grid">
        {list.map((a) => (
          <AchievementTile key={a.id} a={a} isPartner={viewPartner} />
        ))}
      </div>
    </Card>
  );
}

/* ======================================================== points explainer */

const POINT_ROWS = [
  { key: "tasksDone", icon: CheckCircle2, label: "Task completed", mult: POINTS.task, unit: "per task" },
  { key: "lc", icon: Code2, label: "DSA problem solved", mult: POINTS.lc, unit: "per problem" },
  { key: "focus", icon: Timer, label: "Focus time", mult: POINTS.focusPerMin, unit: `per minute · ${Math.round(25 * POINTS.focusPerMin)} per 25-min pomodoro` },
  { key: "topics", icon: GraduationCap, label: "GATE topic studied / revised", mult: POINTS.topic, unit: "per topic" },
  { key: "pyq", icon: FileText, label: "GATE PYQ practised", mult: POINTS.pyq, unit: "per question" },
  { key: "rev", icon: Brain, label: "Revision card reviewed", mult: POINTS.review, unit: "per review" },
];

const RULES = [
  { emoji: "🔥", title: "Streaks", text: "Any day with more than 0 points keeps your streak alive." },
  { emoji: "⚔️", title: "Daily duel", text: "The higher score at midnight wins the day. Equal scores are a tie." },
  { emoji: "🏆", title: "Weekly winner", text: "Most daily wins from Monday to Sunday. Total points break a draw." },
  { emoji: "🎯", title: "Challenges", text: "First to hit the target wins — otherwise the higher total at the deadline." },
];

function PointsCard({ myToday, theirToday, partner }) {
  return (
    <Card title="How points work" icon={Info} sub="Every bit of study earns duel points" className="bt-points-card">
      <div className="bt-pts-head xs faint">
        <span className="grow">Activity</span>
        <span className="bt-pts-today" title={partner ? `Earned today: you / ${partner.name}` : "Earned today"}>
          Today
        </span>
        <span className="bt-pts-value-head">Points</span>
      </div>
      <div className="bt-pts-list">
        {POINT_ROWS.map((r) => {
          const Icon = r.icon;
          const mine = Math.round((myToday[r.key] || 0) * r.mult);
          const theirs = theirToday ? Math.round((theirToday[r.key] || 0) * r.mult) : 0;
          return (
            <div className="bt-pts-row" key={r.key}>
              <span className="bt-pts-icon">
                <Icon size={15} />
              </span>
              <div className="grow">
                <div className="bt-pts-label">{r.label}</div>
                <div className="xs faint">{r.unit}</div>
              </div>
              <div className="bt-pts-today num" title={partner ? `Today: you ${mine} · ${partner.name} ${theirs}` : `Today: ${mine}`}>
                <span className={cx(mine ? "text-you" : "faint")}>{mine}</span>
                {partner && (
                  <>
                    <span className="faint">/</span>
                    <span className={cx(theirs ? "text-partner" : "faint")}>{theirs}</span>
                  </>
                )}
              </div>
              <span className="bt-pts-value num">+{r.mult}</span>
            </div>
          );
        })}
      </div>
      <div className="bt-rules">
        {RULES.map((r) => (
          <div className="bt-rule" key={r.title}>
            <span className="bt-rule-emoji" aria-hidden="true">
              {r.emoji}
            </span>
            <div>
              <div className="bt-rule-title">{r.title}</div>
              <div className="small muted">{r.text}</div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

/* ================================================================== page */

export default function Battle() {
  const { me, partner, meSum, partnerSum, ctx, teamId, uid, statsByUid, taunts, challenges } = useTeam();
  const now = useNow(60000);
  const today = dayKey(now);
  // null = "the current week" (follows the calendar across midnight / Monday rollovers)
  const [weekAnchor, setWeekAnchor] = useState(null);
  const [composeOpen, setComposeOpen] = useState(false);

  useHotkey("c", () => setComposeOpen(true), !!partner && !composeOpen);

  if (!me || !meSum) return null;

  const solo = !partner;
  const meStats = meSum.stats;
  const partnerStats = partnerSum ? partnerSum.stats : null;
  // Never look past the current week.
  const anchor = !weekAnchor || startOfWeek(weekAnchor) >= startOfWeek(today) ? today : weekAnchor;
  const duel = weeklyDuel(meStats, solo ? {} : partnerStats, anchor);
  const record = solo ? null : lifetimeRecord(meStats, partnerStats);
  const isCurrentWeek = startOfWeek(anchor) === startOfWeek(today);
  const weekRange = `${formatDay(duel.days[0].day, { day: "numeric", month: "short" })} – ${formatDay(duel.days[6].day, { day: "numeric", month: "short" })}`;

  const shiftWeek = (delta) =>
    setWeekAnchor((a) => {
      const next = addDays(a || today, delta);
      if (startOfWeek(next) > startOfWeek(today)) return a;
      return startOfWeek(next) === startOfWeek(today) ? null : next;
    });

  const pendingForMe = challenges.filter((c) => c.status === "pending" && c.to === uid).length;
  const headerSub = solo
    ? "Invite your study partner to start the duel — your points are already counting."
    : pendingForMe
    ? `${partner.name} is waiting on ${pendingForMe === 1 ? "a challenge" : `${pendingForMe} challenges`} — answer below.`
    : "Head-to-head this week — every task, problem and pomodoro counts.";

  return (
    <div className="page bt">
      <PageHeader
        title="Battle board"
        sub={headerSub}
        actions={
          <Button variant="primary" icon={Swords} onClick={() => setComposeOpen(true)} disabled={solo} title={solo ? "Invite your partner first" : "New challenge (C)"}>
            New challenge
          </Button>
        }
      />

      <div className="bt-sections">
        <Scoreboard
          me={me}
          partner={partner}
          meSum={meSum}
          partnerSum={partnerSum}
          today={today}
          duel={duel}
          record={record}
          isCurrentWeek={isCurrentWeek}
          weekRange={weekRange}
          teamId={teamId}
        />

        <WeekStrip
          duel={duel}
          solo={solo}
          today={today}
          weekAnchor={anchor}
          onShift={shiftWeek}
          onReset={() => setWeekAnchor(null)}
          meName={me.name}
          partnerName={partner?.name || "Partner"}
          weekRange={weekRange}
        />

        <div className="bt-grid">
          <HeadToHead me={me} partner={partner} meSum={meSum} partnerSum={partnerSum} today={today} teamId={teamId} />
          <TrashTalk taunts={taunts} uid={uid} me={me} partner={partner} ctx={ctx} today={today} teamId={teamId} />
        </div>

        <ChallengesBoard
          challenges={challenges}
          uid={uid}
          partner={partner}
          ctx={ctx}
          statsByUid={statsByUid}
          today={today}
          teamId={teamId}
          onNew={() => setComposeOpen(true)}
        />

        <div className="bt-grid">
          <AchievementsCard me={me} partner={partner} meSum={meSum} partnerSum={partnerSum} record={record} />
          <PointsCard myToday={statFor(meStats, today)} theirToday={partnerStats ? statFor(partnerStats, today) : null} partner={partner} />
        </div>
      </div>

      {composeOpen && partner && (
        <NewChallengeModal
          onClose={() => setComposeOpen(false)}
          partner={partner}
          ctx={ctx}
          meStats={meStats}
          partnerStats={partnerStats}
          today={today}
        />
      )}
    </div>
  );
}
