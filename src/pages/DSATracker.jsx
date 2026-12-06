import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Plus,
  Minus,
  RefreshCw,
  Star,
  Trash2,
  ExternalLink,
  Search,
  Crown,
  Target,
  Code2,
  UserPlus,
  Copy,
  SearchX,
  Check,
  Link2,
  StickyNote,
  ChartColumn,
  Gauge,
  Layers,
  Sparkles,
} from "lucide-react";
import { useTeam } from "../context/TeamContext";
import { useToast, useConfirm } from "../context/FeedbackContext";
import {
  Button,
  IconButton,
  Card,
  PageHeader,
  Field,
  Input,
  Textarea,
  Select,
  Segmented,
  Tabs,
  Tag,
  Chip,
  ProgressBar,
  Ring,
  Avatar,
  EmptyState,
  Legend,
  Modal,
  DuelBars,
  Switch,
  cx,
} from "../components/ui";
import { DSA_TOPICS, DIFFICULTIES, PLATFORMS, POINTS } from "../lib/constants";
import { topicPercent, statFor } from "../lib/selectors";
import { logProblem, updateProblem, deleteProblem, adjustTopic, setLcTotal, setTopicTarget, normalizeUrl } from "../lib/actions";
import { dayKey, weekDays, relativeDayLabel, WEEKDAY_SHORT } from "../lib/dates";
import { useNow, useLocalState, useCopy, useHotkey, inviteLink } from "../lib/hooks";
import "./DSATracker.css";

/* ------------------------------------------------------------- constants */

const PAGE_SIZE = 30;
const MAX_TARGET = 2000;
const DIFF = Object.fromEntries(DIFFICULTIES.map((d) => [d.id, d]));
const TOPIC = Object.fromEntries(DSA_TOPICS.map((t) => [t.id, t]));
const TOPIC_OPTIONS = DSA_TOPICS.map((t) => ({ value: t.id, label: t.label }));
const TOPIC_FILTER_OPTIONS = [{ value: "all", label: "All topics" }, ...TOPIC_OPTIONS];
const DIFF_OPTIONS = DIFFICULTIES.map((d) => ({ value: d.id, label: d.label }));
const SORT_OPTIONS = [
  { value: "default", label: "Default" },
  { value: "weak", label: "Weakest" },
  { value: "strong", label: "Strongest" },
];
const DEFAULT_PREFS = { topic: "arrays", difficulty: "M", platform: "LeetCode" };

const pct = (v) => Math.round((v || 0) * 100);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/* --------------------------------------------------------------- helpers */

function titleCase(slug) {
  return slug
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Guess platform + problem name from a pasted link (LeetCode, GFG, Codeforces…). */
function inspectUrl(raw) {
  const url = normalizeUrl(raw);
  if (!url) return {};
  let u;
  try {
    u = new URL(url);
  } catch {
    return {};
  }
  const host = u.hostname.replace(/^www\./, "");
  const parts = u.pathname.split("/").filter(Boolean);
  let platform;
  if (host.includes("leetcode")) platform = "LeetCode";
  else if (host.includes("geeksforgeeks")) platform = "GFG";
  else if (host.includes("codeforces")) platform = "Codeforces";
  else if (host.includes("naukri") || host.includes("codingninjas") || host.includes("codestudio")) platform = "CodeStudio";
  else if (host.includes("interviewbit")) platform = "InterviewBit";

  let name;
  if (platform === "Codeforces") {
    const contest = parts.find((p) => /^\d+$/.test(p));
    const index = parts[parts.length - 1];
    if (contest && /^[a-z]\d?$/i.test(index)) name = `CF ${contest}${index.toUpperCase()}`;
  } else {
    const i = parts.indexOf("problems");
    const slug = i >= 0 ? parts[i + 1] : null;
    if (slug) name = titleCase(slug.replace(/-\d{4,}$/, ""));
  }
  return { platform, name };
}

function difficultySplit(problems) {
  const out = { E: 0, M: 0, H: 0, total: 0 };
  for (const p of problems) {
    if (out[p.difficulty] === undefined) continue;
    out[p.difficulty]++;
    out.total++;
  }
  return out;
}

function topicsAtTarget(user) {
  return DSA_TOPICS.filter((t) => (user.dsa.topics[t.id] || 0) >= user.dsa.targets[t.id]).length;
}

function topicOrder(sort, me) {
  const list = DSA_TOPICS.map((t, i) => ({ id: t.id, i, p: topicPercent(me, t.id) }));
  if (sort === "weak") list.sort((a, b) => a.p - b.p || a.i - b.i);
  else if (sort === "strong") list.sort((a, b) => b.p - a.p || a.i - b.i);
  return list.map((x) => x.id);
}

/* ================================================================== page */

export default function DSATracker() {
  const { me } = useTeam();
  if (!me) return null;
  return <DSAPage />;
}

function DSAPage() {
  const { me, partner, meSum, partnerSum, ctx, teamId } = useTeam();
  const now = useNow(60000);
  const today = dayKey(now);
  const [logOpen, setLogOpen] = useState(false);
  const [totalOpen, setTotalOpen] = useState(false);
  const [targetTopic, setTargetTopic] = useState(null);

  useHotkey("n", () => setLogOpen(true), !logOpen && !totalOpen && !targetTopic);

  return (
    <div className="page dsa-page">
      <PageHeader
        title="DSA Tracker"
        sub={partner ? `Topic-wise progress — you vs ${partner.name}` : "Topic-wise progress toward your placement prep"}
        actions={
          <>
            <Button icon={RefreshCw} onClick={() => setTotalOpen(true)} title="Sync your total solved count">
              Set total
            </Button>
            <Button variant="primary" icon={Plus} onClick={() => setLogOpen(true)} title="Log a solved problem (N)">
              Log problem
            </Button>
          </>
        }
      />

      <div className="dsa-layout">
        <DuelHero me={me} partner={partner} meSum={meSum} partnerSum={partnerSum} teamId={teamId} />

        <div className="dsa-stats">
          <WeeklyGoalCard me={me} meSum={meSum} partner={partner} partnerSum={partnerSum} />
          <DifficultyCard me={me} partner={partner} onLog={() => setLogOpen(true)} />
          <WeekChartCard meSum={meSum} partnerSum={partnerSum} partner={partner} today={today} />
        </div>

        <TopicProgress me={me} partner={partner} ctx={ctx} onEditTarget={setTargetTopic} />

        <ProblemLog me={me} partner={partner} ctx={ctx} onLog={() => setLogOpen(true)} />
      </div>

      {logOpen && <LogProblemModal ctx={ctx} today={today} onClose={() => setLogOpen(false)} />}
      {totalOpen && <TotalModal me={me} meSum={meSum} ctx={ctx} onClose={() => setTotalOpen(false)} />}
      {targetTopic && <TargetModal topic={targetTopic} me={me} partner={partner} ctx={ctx} onClose={() => setTargetTopic(null)} />}
    </div>
  );
}

/* ================================================================== hero */

function DuelHero({ me, partner, meSum, partnerSum, teamId }) {
  const mine = meSum.dsa.solved;
  const theirs = partnerSum ? partnerSum.dsa.solved : 0;
  const diff = mine - theirs;
  const leader = !partner ? null : diff > 0 ? "me" : diff < 0 ? "partner" : "tie";

  return (
    <Card className="dsa-hero" roomy>
      <HeroSide user={me} sum={meSum} crown={leader === "me"} />
      <div className="dsa-hero-vs">
        <span className="vs-badge">VS</span>
        {partner && (
          <span className={cx("dsa-lead", leader)}>
            {leader === "tie" ? "Dead even" : leader === "me" ? `You lead by ${diff}` : `${partner.name} leads by ${-diff}`}
          </span>
        )}
      </div>
      {partner ? <HeroSide user={partner} sum={partnerSum} isPartner crown={leader === "partner"} /> : <InviteSide teamId={teamId} />}
    </Card>
  );
}

function HeroSide({ user, sum, isPartner, crown }) {
  const d = sum.dsa;
  return (
    <div className={cx("dsa-side", isPartner && "partner")}>
      <div className="dsa-side-who">
        <Avatar user={user} partner={isPartner} size="lg" />
        <div className="dsa-min0">
          <div className="dsa-side-name">
            <span className="truncate">{isPartner ? user.name : "You"}</span>
            {crown && (
              <span className="dsa-crown" title="In the lead">
                <Crown size={16} />
              </span>
            )}
          </div>
          <div className="xs faint truncate">{isPartner ? "Partner" : user.name}</div>
        </div>
      </div>
      <div className="dsa-big num">
        <span className={isPartner ? "text-partner" : "text-you"}>{d.solved}</span>
        <small>/ {d.target} solved</small>
      </div>
      <ProgressBar value={d.percent} partner={isPartner} thick className="dsa-side-bar" />
      <div className="dsa-side-meta small muted">
        <span>
          <b className="num">{pct(d.percent)}%</b> of targets
        </span>
        <span>
          <b className="num">{topicsAtTarget(user)}</b>/{DSA_TOPICS.length} topics done
        </span>
        <span>
          <b className="num">+{sum.week.lc}</b> this week
        </span>
      </div>
    </div>
  );
}

function InviteSide({ teamId }) {
  const copy = useCopy();
  return (
    <div className="dsa-side partner dsa-invite">
      <EmptyState
        compact
        icon={UserPlus}
        title="No rival yet"
        text="Invite your study partner — their topic bars will race yours right here."
        action={
          <Button size="sm" variant="partner" icon={Copy} onClick={() => copy(inviteLink(teamId), "Invite link copied")}>
            Copy invite link
          </Button>
        }
      />
    </div>
  );
}

/* ============================================================ stat cards */

function WeeklyGoalCard({ me, meSum, partner, partnerSum }) {
  const goal = me.goals.weeklyLC || 0;
  const done = meSum.week.lc;
  const last = meSum.lastWeek.lc;
  const left = Math.max(0, goal - done);
  const delta = done - last;
  const partnerGoal = partner?.goals.weeklyLC || 0;

  return (
    <Card
      title="Weekly goal"
      icon={Target}
      sub="Problems solved this week"
      actions={
        <Link to="/settings" className="xs muted dsa-link">
          Edit
        </Link>
      }
    >
      <div className="dsa-goal">
        <Ring value={goal ? done / goal : 0} size={104} stroke={9}>
          <span className="dsa-ring-num num">{done}</span>
          <span className="xs faint">of {goal || "—"}</span>
        </Ring>
        <div className="stack tight dsa-min0">
          <div className="bold">{!goal ? "No weekly goal set" : left === 0 ? "Goal smashed! 🎉" : `${plural(left, "problem")} to go`}</div>
          <div className="small muted">
            Last week {last}
            {(done > 0 || last > 0) && (
              <span className={cx("dsa-delta", delta >= 0 ? "up" : "down")}>
                {delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}
              </span>
            )}
          </div>
          {partner && (
            <div className="small">
              <span className="text-partner bold">{partner.name}</span>{" "}
              <span className="muted num">
                {partnerSum.week.lc}
                {partnerGoal ? ` / ${partnerGoal}` : ""} this week
              </span>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

function SplitBar({ split, thin }) {
  return (
    <div className={cx("dsa-split", thin && "thin")} role="img" aria-label={`Easy ${split.E}, medium ${split.M}, hard ${split.H}`}>
      {DIFFICULTIES.map((d) =>
        split[d.id] ? <span key={d.id} style={{ width: `${(split[d.id] / split.total) * 100}%`, background: d.color }} /> : null
      )}
    </div>
  );
}

function DifficultyCard({ me, partner, onLog }) {
  const mine = useMemo(() => difficultySplit(me.dsa.problems), [me.dsa.problems]);
  const theirs = useMemo(() => (partner ? difficultySplit(partner.dsa.problems) : null), [partner]);

  return (
    <Card title="Difficulty mix" icon={Gauge} sub="From your logged problems">
      {mine.total === 0 ? (
        <EmptyState
          compact
          icon={Layers}
          title="No logged problems yet"
          text="Log named problems to see your easy / medium / hard balance."
          action={
            <Button size="sm" variant="soft" icon={Plus} onClick={onLog}>
              Log problem
            </Button>
          }
        />
      ) : (
        <>
          <SplitBar split={mine} />
          <div className="dsa-diff-grid">
            {DIFFICULTIES.map((d) => (
              <div key={d.id} className="dsa-diff-cell">
                <span className="dsa-diff-label">
                  <i style={{ background: d.color }} />
                  {d.label}
                </span>
                <span className="dsa-diff-num num">{mine[d.id]}</span>
                <span className="xs faint num">{pct(mine[d.id] / mine.total)}%</span>
              </div>
            ))}
          </div>
        </>
      )}
      {theirs && theirs.total > 0 && (
        <div className="dsa-diff-partner">
          <div className="row between xs">
            <span className="text-partner bold truncate">{partner.name}</span>
            <span className="faint num">
              {theirs.E} · {theirs.M} · {theirs.H}
            </span>
          </div>
          <SplitBar split={theirs} thin />
        </div>
      )}
    </Card>
  );
}

function WeekChartCard({ meSum, partnerSum, partner, today }) {
  const cols = weekDays(today).map((day, i) => ({
    key: day,
    label: WEEKDAY_SHORT[i],
    me: statFor(meSum.stats, day).lc,
    partner: partnerSum ? statFor(partnerSum.stats, day).lc : 0,
    isToday: day === today,
  }));
  const legend = [{ label: "You", color: "var(--you)" }];
  if (partner) legend.push({ label: partner.name, color: "var(--partner)" });

  return (
    <Card title="This week" icon={ChartColumn} sub="Problems solved per day" className="dsa-week" actions={<Legend items={legend} />}>
      <DuelBars cols={cols} height={124} showPartner={!!partner} format={(v) => plural(v, "problem")} />
      <div className="dsa-week-foot small">
        <span>
          <span className="muted">You</span> <b className="text-you num">{meSum.week.lc}</b>
        </span>
        {partner && (
          <span>
            <span className="muted">{partner.name}</span> <b className="text-partner num">{partnerSum.week.lc}</b>
          </span>
        )}
      </div>
    </Card>
  );
}

/* ======================================================== topic progress */

function TopicProgress({ me, partner, ctx, onEditTarget }) {
  const toast = useToast();
  const [sort, setSort] = useLocalState("sd_dsa_topic_sort", "default");
  // Order is a snapshot taken when the sort is picked, so rows don't jump around while you click +/−.
  const [order, setOrder] = useState(() => topicOrder(sort, me));

  const changeSort = (value) => {
    setSort(value);
    setOrder(topicOrder(value, me));
  };

  const rows = useMemo(
    () =>
      order
        .map((id) => TOPIC[id])
        .filter(Boolean)
        .map((topic) => ({
          topic,
          mine: me.dsa.topics[topic.id] || 0,
          target: me.dsa.targets[topic.id],
          p: topicPercent(me, topic.id),
          theirs: partner ? partner.dsa.topics[topic.id] || 0 : 0,
          theirTarget: partner ? partner.dsa.targets[topic.id] : 0,
          pp: partner ? topicPercent(partner, topic.id) : 0,
        })),
    [order, me, partner]
  );

  const complete = rows.filter((r) => r.mine >= r.target).length;
  const focusNext = rows.filter((r) => r.mine < r.target).sort((a, b) => a.p - b.p)[0];

  const adjust = (row, delta) => {
    adjustTopic(ctx, row.topic.id, delta, row.mine);
    if (delta > 0 && row.mine + delta === row.target) {
      toast({ title: "Topic target reached!", description: `${row.topic.label}: ${row.target}/${row.target}`, tone: "success", emoji: "🏁" });
    }
  };

  const legend = [{ label: "You", color: "var(--you)" }];
  if (partner) legend.push({ label: partner.name, color: "var(--partner)" });

  return (
    <Card title="Topic-wise progress" icon={Code2} sub={`${complete}/${DSA_TOPICS.length} topics at target · tap a target to change it`}>
      <div className="dsa-toolbar">
        <Segmented value={sort} onChange={changeSort} options={SORT_OPTIONS} />
        {focusNext && (
          <span className="dsa-focus-next small">
            <Sparkles size={14} />
            <span className="muted">Focus next:</span> <b className="truncate">{focusNext.topic.label}</b>
          </span>
        )}
        <div className="grow" />
        <Legend items={legend} />
      </div>
      <div className="dsa-topics">
        {rows.map((row) => (
          <TopicRow key={row.topic.id} row={row} partner={partner} onAdjust={adjust} onEditTarget={onEditTarget} />
        ))}
      </div>
    </Card>
  );
}

function TopicRow({ row, partner, onAdjust, onEditTarget }) {
  const { topic, mine, target, p, theirs, theirTarget, pp } = row;
  const done = mine >= target;
  const lead = partner ? (mine > theirs ? "me" : theirs > mine ? "partner" : null) : null;

  return (
    <div className={cx("dsa-topic", done && "done")}>
      <div className="dsa-topic-head">
        <div className="dsa-topic-name">
          <span className="truncate">{topic.label}</span>
          {done && (
            <span className="dsa-done" title="Target reached">
              <Check />
            </span>
          )}
        </div>
        <div className="dsa-stepper">
          <IconButton icon={Minus} size="sm" label={`Remove one ${topic.label} problem`} disabled={!mine} onClick={() => onAdjust(row, -1)} />
          <span className="dsa-count num">{mine}</span>
          <button type="button" className="dsa-target-btn num" onClick={() => onEditTarget(topic)} aria-label={`Edit ${topic.label} target, currently ${target}`} title="Edit target">
            /{target}
          </button>
          <IconButton icon={Plus} size="sm" className="dsa-plus" label={`Add one ${topic.label} problem`} onClick={() => onAdjust(row, 1)} />
        </div>
      </div>
      <div className="dsa-bar-line">
        <ProgressBar value={p} />
        <span className="dsa-bar-label text-you num">
          {lead === "me" && <Crown size={12} />}
          {pct(p)}%
        </span>
      </div>
      {partner && (
        <div className="dsa-bar-line partner" title={`${partner.name}: ${theirs}/${theirTarget}`}>
          <ProgressBar value={pp} partner thin />
          <span className="dsa-bar-label text-partner num">
            {lead === "partner" && <Crown size={12} />}
            {theirs} · {pct(pp)}%
          </span>
        </div>
      )}
    </div>
  );
}

/* =========================================================== problem log */

function ProblemLog({ me, partner, ctx, onLog }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState("me");
  const [filters, setFilters] = useState({ q: "", topic: "all", diff: "all", starred: false });
  const [limit, setLimit] = useState(PAGE_SIZE);

  const view = partner && tab === "partner" ? "partner" : "me";
  const own = view === "me";
  const owner = own ? me : partner;
  const problems = owner.dsa.problems;

  const patch = (p) => {
    setFilters((f) => ({ ...f, ...p }));
    setLimit(PAGE_SIZE);
  };
  const clearFilters = () => patch({ q: "", topic: "all", diff: "all", starred: false });
  const filtering = filters.q.trim() || filters.topic !== "all" || filters.diff !== "all" || filters.starred;

  const counts = useMemo(() => {
    const c = { all: problems.length, starred: 0, E: 0, M: 0, H: 0 };
    for (const p of problems) {
      if (p.star) c.starred++;
      if (c[p.difficulty] !== undefined) c[p.difficulty]++;
    }
    return c;
  }, [problems]);

  const filtered = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return problems
      .filter(
        (p) =>
          (filters.topic === "all" || p.topic === filters.topic) &&
          (filters.diff === "all" || p.difficulty === filters.diff) &&
          (!filters.starred || p.star) &&
          (!q || `${p.name} ${p.notes || ""} ${p.platform || ""} ${TOPIC[p.topic]?.label || ""}`.toLowerCase().includes(q))
      )
      .sort((a, b) => String(b.day).localeCompare(String(a.day)) || (b.createdAt || 0) - (a.createdAt || 0));
  }, [problems, filters]);

  const groups = useMemo(() => {
    const perDay = {};
    for (const p of filtered) perDay[p.day] = (perDay[p.day] || 0) + 1;
    const out = [];
    for (const p of filtered.slice(0, limit)) {
      const last = out[out.length - 1];
      if (last && last.day === p.day) last.items.push(p);
      else out.push({ day: p.day, total: perDay[p.day], items: [p] });
    }
    return out;
  }, [filtered, limit]);

  const toggleStar = (p) => updateProblem(ctx, p.id, { star: !p.star });

  const remove = async (p) => {
    const ok = await confirm({
      title: "Delete this problem?",
      body: `“${p.name}” will be removed from your log, and its ${TOPIC[p.topic]?.label || "topic"} count, total solved and duel points for that day will be rolled back.`,
      confirmText: "Delete problem",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteProblem(ctx, p);
      toast({ title: "Problem deleted", description: p.name, tone: "warn", emoji: "🗑️" });
    } catch (err) {
      toast({ title: "Couldn't delete problem", description: err?.message, tone: "danger" });
    }
  };

  const tabs = [{ value: "me", label: "My log", count: me.dsa.problems.length }];
  if (partner) tabs.push({ value: "partner", label: `${partner.name}'s log`, count: partner.dsa.problems.length });

  return (
    <Card
      title="Problem log"
      icon={StickyNote}
      sub={own ? "Every problem you've logged, with links and notes" : `${partner.name}'s problems — read only`}
      actions={
        own && (
          <Button size="sm" variant="soft" icon={Plus} onClick={onLog}>
            Log
          </Button>
        )
      }
    >
      {partner && (
        <Tabs
          value={view}
          onChange={(v) => {
            setTab(v);
            setLimit(PAGE_SIZE);
          }}
          options={tabs}
        />
      )}

      {problems.length > 0 && (
        <div className="dsa-filters">
          <div className="dsa-filters-row">
            <div className="dsa-search">
              <Input
                icon={Search}
                size="sm"
                type="search"
                value={filters.q}
                onChange={(e) => patch({ q: e.target.value })}
                placeholder="Search name, notes, platform…"
                aria-label="Search problems"
              />
            </div>
            <Select
              size="sm"
              className="dsa-topic-select"
              value={filters.topic}
              onChange={(e) => patch({ topic: e.target.value })}
              options={TOPIC_FILTER_OPTIONS}
              aria-label="Filter by topic"
            />
          </div>
          <div className="dsa-chips">
            <Chip active={filters.diff === "all"} count={counts.all} onClick={() => patch({ diff: "all" })}>
              All
            </Chip>
            {DIFFICULTIES.map((d) => (
              <Chip key={d.id} active={filters.diff === d.id} count={counts[d.id]} onClick={() => patch({ diff: filters.diff === d.id ? "all" : d.id })}>
                <i className="dsa-chip-dot" style={{ background: d.color }} />
                {d.label}
              </Chip>
            ))}
            <Chip active={filters.starred} count={counts.starred} onClick={() => patch({ starred: !filters.starred })} aria-pressed={filters.starred}>
              <Star size={13} />
              Starred
            </Chip>
          </div>
        </div>
      )}

      {problems.length === 0 ? (
        own ? (
          <EmptyState
            icon={Code2}
            title="Your log is empty"
            text="Log problems with links and notes to build a revision-ready history. Quick +/− on topics updates counts only."
            action={
              <Button variant="primary" size="sm" icon={Plus} onClick={onLog}>
                Log your first problem
              </Button>
            }
          />
        ) : (
          <EmptyState emoji="🕵️" title={`${partner.name} hasn't logged any problems yet`} text="Once they do, you'll be able to peek at every link and note here." />
        )
      ) : filtered.length === 0 ? (
        <EmptyState
          compact
          icon={SearchX}
          title="No problems match"
          text="Try a different search or loosen the filters."
          action={
            <Button size="sm" variant="ghost" onClick={clearFilters}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="dsa-log">
          {groups.map((g) => (
            <div key={g.day} className="dsa-day">
              <div className="dsa-day-head">
                <span>{relativeDayLabel(g.day)}</span>
                <span className="faint num">{plural(g.total, "problem")}</span>
              </div>
              <div className="list">
                {g.items.map((p) => (
                  <ProblemRow key={p.id} p={p} own={own} onStar={toggleStar} onDelete={remove} />
                ))}
              </div>
            </div>
          ))}
          {filtered.length > limit && (
            <Button variant="ghost" block onClick={() => setLimit((l) => l + PAGE_SIZE)}>
              Show more ({filtered.length - limit} left)
            </Button>
          )}
          {filtering && (
            <div className="xs faint center">
              Showing {Math.min(limit, filtered.length)} of {filtered.length} matching · {problems.length} total
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function ProblemRow({ p, own, onStar, onDelete }) {
  const d = DIFF[p.difficulty];
  const topic = TOPIC[p.topic];
  return (
    <div className="list-item hoverable dsa-prob">
      <span className="dsa-prob-diff" style={{ "--c": d?.color || "var(--text-3)" }} title={d?.label || "Unknown difficulty"} aria-hidden="true">
        {d?.id || "?"}
      </span>
      <div className="grow">
        <div className="dsa-prob-name">
          {p.url ? (
            <a href={p.url} target="_blank" rel="noopener noreferrer" title={`Open ${p.name} in a new tab`}>
              <span className="truncate">{p.name}</span>
              <ExternalLink size={13} />
            </a>
          ) : (
            <span className="truncate">{p.name}</span>
          )}
          {!own && p.star && (
            <span className="dsa-star-static" title="Starred">
              <Star size={13} />
            </span>
          )}
        </div>
        <div className="dsa-prob-meta">
          {d && <Tag color={d.color}>{d.label}</Tag>}
          <span className="truncate">{topic?.label || p.topic || "Uncategorised"}</span>
          {p.platform && (
            <>
              <span className="faint">·</span>
              <span className="faint">{p.platform}</span>
            </>
          )}
        </div>
        {p.notes && (
          <div className="dsa-prob-notes" title={p.notes}>
            <StickyNote size={12} />
            <span className="truncate">{p.notes}</span>
          </div>
        )}
      </div>
      {own && (
        <div className="dsa-prob-actions">
          <IconButton
            icon={Star}
            size="sm"
            className={cx("dsa-star", p.star ? "on" : "dsa-hover")}
            label={p.star ? `Unstar ${p.name}` : `Star ${p.name}`}
            aria-pressed={!!p.star}
            onClick={() => onStar(p)}
          />
          <IconButton icon={Trash2} size="sm" danger className="dsa-hover" label={`Delete ${p.name}`} onClick={() => onDelete(p)} />
        </div>
      )}
    </div>
  );
}

/* ================================================================ modals */

function LogProblemModal({ ctx, today, onClose }) {
  const toast = useToast();
  const [prefs, setPrefs] = useLocalState("sd_dsa_log_prefs", DEFAULT_PREFS);
  const [form, setForm] = useState(() => ({
    name: "",
    url: "",
    notes: "",
    day: today,
    topic: TOPIC[prefs?.topic] ? prefs.topic : DEFAULT_PREFS.topic,
    difficulty: DIFF[prefs?.difficulty] ? prefs.difficulty : DEFAULT_PREFS.difficulty,
    platform: PLATFORMS.includes(prefs?.platform) ? prefs.platform : DEFAULT_PREFS.platform,
  }));
  const [autoName, setAutoName] = useState(true);
  const [errors, setErrors] = useState({});
  const [keepOpen, setKeepOpen] = useState(false);
  const [logged, setLogged] = useState(0);
  const nameRef = useRef(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const onName = (e) => {
    const name = e.target.value;
    setAutoName(name === "");
    setForm((f) => ({ ...f, name }));
    if (errors.name) setErrors((er) => ({ ...er, name: "" }));
  };

  const onUrl = (e) => {
    const url = e.target.value;
    const info = inspectUrl(url);
    setForm((f) => ({
      ...f,
      url,
      platform: info.platform || f.platform,
      name: autoName && info.name ? info.name : f.name,
    }));
    if (autoName && info.name && errors.name) setErrors((er) => ({ ...er, name: "" }));
  };

  const submit = (e) => {
    e?.preventDefault();
    const name = form.name.trim();
    const next = {};
    if (!name) next.name = "Give the problem a name";
    if (!form.day) next.day = "Pick the day you solved it";
    else if (form.day > today) next.day = "That day hasn't happened yet";
    setErrors(next);
    if (next.name) {
      nameRef.current?.focus();
      return;
    }
    if (next.day) return;

    const id = logProblem(ctx, {
      name,
      url: normalizeUrl(form.url),
      difficulty: form.difficulty,
      topic: form.topic,
      platform: form.platform,
      notes: form.notes.trim(),
      day: form.day,
    });
    if (!id) return;
    setPrefs({ topic: form.topic, difficulty: form.difficulty, platform: form.platform });
    toast({
      title: "Problem logged",
      description: `${name} · ${TOPIC[form.topic].label} · +${POINTS.lc} pts${form.day !== today ? ` (${relativeDayLabel(form.day)})` : ""}`,
      tone: "success",
      emoji: "🧩",
    });
    if (keepOpen) {
      setForm((f) => ({ ...f, name: "", url: "", notes: "" }));
      setAutoName(true);
      setLogged((n) => n + 1);
      nameRef.current?.focus();
    } else {
      onClose();
    }
  };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="Log a solved problem"
      desc={`Adds it to your log, bumps the topic count and earns +${POINTS.lc} duel points.`}
      footer={
        <>
          <label className="dsa-keep small muted">
            <Switch checked={keepOpen} onChange={setKeepOpen} label="Keep this open to log another" />
            <span>Log another{logged > 0 ? ` · ${logged} added` : ""}</span>
          </label>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="dsa-log-form" variant="primary" icon={Plus}>
            Log problem
          </Button>
        </>
      }
    >
      <form id="dsa-log-form" className="dsa-form" onSubmit={submit} noValidate>
        <Field label="Problem name" error={errors.name}>
          {(id) => <Input id={id} ref={nameRef} autoFocus value={form.name} onChange={onName} placeholder="e.g. Longest Substring Without Repeating Characters" invalid={!!errors.name} maxLength={160} />}
        </Field>
        <Field label="Link" hint="Paste a LeetCode, GFG or Codeforces link — the name and platform fill in for you.">
          {(id) => <Input id={id} icon={Link2} type="url" inputMode="url" value={form.url} onChange={onUrl} placeholder="https://leetcode.com/problems/…" />}
        </Field>
        <Field label="Difficulty">
          <Segmented full value={form.difficulty} onChange={(v) => setForm((f) => ({ ...f, difficulty: v }))} options={DIFF_OPTIONS} className="dsa-diff-seg" />
        </Field>
        <div className="dsa-form-grid">
          <Field label="Topic">{(id) => <Select id={id} value={form.topic} onChange={set("topic")} options={TOPIC_OPTIONS} />}</Field>
          <Field label="Platform">{(id) => <Select id={id} value={form.platform} onChange={set("platform")} options={PLATFORMS} />}</Field>
        </div>
        <div className="dsa-form-grid">
          <Field label="Solved on" error={errors.day}>
            {(id) => <Input id={id} type="date" value={form.day} max={today} onChange={set("day")} invalid={!!errors.day} />}
          </Field>
          <div className="dsa-form-note xs faint">Back-dated problems count toward that day's duel.</div>
        </div>
        <Field label="Notes" hint="Approach, edge cases, what tripped you up… (Ctrl + Enter to save)">
          {(id) => (
            <Textarea
              id={id}
              rows={3}
              value={form.notes}
              onChange={set("notes")}
              placeholder="e.g. Sliding window + hashmap of last index. Watch the left pointer jump."
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(e);
              }}
            />
          )}
        </Field>
      </form>
    </Modal>
  );
}

function TotalModal({ me, meSum, ctx, onClose }) {
  const toast = useToast();
  const current = me.dsa.lc;
  const [value, setValue] = useState(String(current));
  const n = Math.floor(Number(value));
  const valid = value !== "" && Number.isFinite(n) && n >= 0 && n <= 10000;
  const delta = valid ? n - current : 0;
  const topicSum = meSum.dsa.topicSum;

  const submit = (e) => {
    e.preventDefault();
    if (!valid) return;
    if (delta !== 0) {
      setLcTotal(ctx, n, current);
      toast({
        title: "Total updated",
        description: delta > 0 ? `${n} solved · +${delta} counted today` : `${n} solved`,
        tone: "success",
        emoji: "🔄",
      });
    }
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Set total solved"
      desc="Sync with your LeetCode (or overall) profile count."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="dsa-total-form" variant="primary" disabled={!valid}>
            Save total
          </Button>
        </>
      }
    >
      <form id="dsa-total-form" className="dsa-form" onSubmit={submit} noValidate>
        <Field label="Total problems solved" error={value !== "" && !valid ? "Enter a whole number between 0 and 10,000" : ""}>
          {(id) => <Input id={id} type="number" min={0} max={10000} inputMode="numeric" autoFocus value={value} onChange={(e) => setValue(e.target.value)} />}
        </Field>
        <div className="dsa-total-facts">
          <div>
            <span className="xs faint">Current counter</span>
            <b className="num">{current}</b>
          </div>
          <div>
            <span className="xs faint">Topic counts add up to</span>
            <b className="num">{topicSum}</b>
          </div>
          <div>
            <span className="xs faint">Shown as solved</span>
            <b className="num text-you">{meSum.dsa.solved}</b>
          </div>
        </div>
        {delta > 0 && (
          <p className="small muted">
            <b className="text-you">+{delta}</b> will count as solved today (+{delta * POINTS.lc} duel points).
          </p>
        )}
        {delta < 0 && <p className="small muted">Lowering your total won't change duel points you've already earned.</p>}
        {valid && n < topicSum && <p className="xs faint">Your solved count never shows lower than your topic counts ({topicSum}).</p>}
      </form>
    </Modal>
  );
}

function TargetModal({ topic, me, partner, ctx, onClose }) {
  const toast = useToast();
  const current = me.dsa.targets[topic.id];
  const solved = me.dsa.topics[topic.id] || 0;
  const [value, setValue] = useState(String(current));
  const n = Math.floor(Number(value));
  const valid = value !== "" && Number.isFinite(n) && n >= 1 && n <= MAX_TARGET;
  const presets = [...new Set([topic.target, 10, 25, 50, 75, 100])].sort((a, b) => a - b);

  const submit = (e) => {
    e.preventDefault();
    if (!valid) return;
    if (n !== current) {
      setTopicTarget(ctx, topic.id, n);
      toast({ title: "Target updated", description: `${topic.label}: ${n} problems`, tone: "success", emoji: "🎯" });
    }
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`${topic.label} target`}
      desc="How many problems do you want to solve in this topic?"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="dsa-target-form" variant="primary" disabled={!valid}>
            Save target
          </Button>
        </>
      }
    >
      <form id="dsa-target-form" className="dsa-form" onSubmit={submit} noValidate>
        <Field
          label="Target problems"
          hint={`Recommended ${topic.target} · you've solved ${solved}`}
          error={value !== "" && !valid ? `Enter a whole number between 1 and ${MAX_TARGET}` : ""}
        >
          {(id) => <Input id={id} type="number" min={1} max={MAX_TARGET} inputMode="numeric" autoFocus value={value} onChange={(e) => setValue(e.target.value)} />}
        </Field>
        <div className="dsa-chips">
          {presets.map((x) => (
            <Chip key={x} active={n === x} onClick={() => setValue(String(x))}>
              {x}
              {x === topic.target ? " · default" : ""}
            </Chip>
          ))}
        </div>
        {valid && (
          <div className="stack tight">
            <ProgressBar value={Math.min(1, solved / n)} />
            <span className="xs faint">
              {solved >= n ? "Already reached with this target 🎉" : `${n - solved} more to go at ${n}`}
            </span>
          </div>
        )}
        {partner && (
          <p className="small muted">
            <span className="text-partner bold">{partner.name}</span> is aiming for <b className="num">{partner.dsa.targets[topic.id]}</b> (
            {partner.dsa.topics[topic.id] || 0} solved).
          </p>
        )}
      </form>
    </Modal>
  );
}
