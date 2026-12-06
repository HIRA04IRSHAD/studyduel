import { useMemo, useState } from "react";
import {
  GraduationCap,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Circle,
  Check,
  CheckCheck,
  Crown,
  Plus,
  Minus,
  Trash2,
  Target,
  Search,
  History,
  UserPlus,
  Copy,
  SearchX,
  ListChecks,
  Sparkles,
  Hourglass,
} from "lucide-react";
import { useTeam } from "../context/TeamContext";
import { useToast, useConfirm } from "../context/FeedbackContext";
import {
  Button,
  IconButton,
  Card,
  PageHeader,
  Input,
  Segmented,
  Tag,
  Chip,
  ProgressBar,
  Ring,
  Avatar,
  EmptyState,
  Legend,
  Checkbox,
  cx,
} from "../components/ui";
import { GATE_SUBJECTS, POINTS } from "../lib/constants";
import { subjectProgress } from "../lib/selectors";
import { setTopicStatus, setTopicsStatusBulk, adjustPyq, addWeeklyTarget, toggleWeeklyTarget, deleteWeeklyTarget } from "../lib/actions";
import { dayKey, weekKey, weekdayIndex, formatDay, relativeDayLabel } from "../lib/dates";
import { useNow, useLocalState, useCopy, inviteLink } from "../lib/hooks";
import "./GATETracker.css";

/* ------------------------------------------------------------- constants */

const STATUS = [
  { value: 0, label: "Not started", short: "To do", icon: Circle },
  { value: 1, label: "Studied", short: "Studied", icon: Check },
  { value: 2, label: "Revised", short: "Revised", icon: CheckCheck },
];
const SORT_OPTIONS = [
  { value: "syllabus", label: "Syllabus" },
  { value: "weight", label: "Weightage" },
  { value: "least", label: "Least covered" },
];
const TOTAL_WEIGHT = GATE_SUBJECTS.reduce((a, s) => a + s.weight, 0);
const SUBJECT = Object.fromEntries(GATE_SUBJECTS.map((s) => [s.id, s]));
const HISTORY_WEEKS = 8;

const pct = (v) => Math.round((v || 0) * 100);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const statusOf = (user, subjectId, topicId) => user?.gate.syllabus?.[subjectId]?.[topicId]?.s || 0;
const shortDate = (key) => formatDay(key, { day: "numeric", month: "short" });

/* --------------------------------------------------------------- helpers */

/** Coverage weighted by each subject's approximate marks in the paper. */
function weightedCoverage(user) {
  if (!user) return 0;
  return GATE_SUBJECTS.reduce((a, s) => a + s.weight * subjectProgress(user, s).percent, 0) / TOTAL_WEIGHT;
}

function subjectOrder(sort, me) {
  const list = GATE_SUBJECTS.map((s, i) => ({ id: s.id, i, w: s.weight, p: subjectProgress(me, s).percent }));
  if (sort === "weight") list.sort((a, b) => b.w - a.w || a.i - b.i);
  else if (sort === "least") list.sort((a, b) => a.p - b.p || b.w - a.w || a.i - b.i);
  return list.map((x) => x.id);
}

/** High-yield next steps: biggest (weight × uncovered) gaps first, then revision. */
function suggestTargets(me, existing) {
  const taken = new Set(existing.map((t) => String(t.text).trim().toLowerCase()));
  const ranked = GATE_SUBJECTS.map((s) => ({ s, p: subjectProgress(me, s) })).sort(
    (a, b) => b.s.weight * (1 - b.p.percent) - a.s.weight * (1 - a.p.percent)
  );
  const out = [];
  const push = (text) => {
    if (out.length < 3 && !taken.has(text.toLowerCase())) out.push(text);
  };
  for (const { s } of ranked) {
    const t = s.topics.find((x) => statusOf(me, s.id, x.id) === 0);
    if (t) push(`${s.short}: ${t.label}`);
  }
  if (out.length < 3) {
    for (const { s } of [...ranked].sort((a, b) => b.s.weight - a.s.weight)) {
      const t = s.topics.find((x) => statusOf(me, s.id, x.id) === 1);
      if (t) push(`Revise ${s.short}: ${t.label}`);
    }
  }
  return out;
}

/* ================================================================== page */

export default function GATETracker() {
  const { me } = useTeam();
  if (!me) return null;
  return <GatePage />;
}

function GatePage() {
  const { me, partner, meSum, partnerSum, ctx, teamId, exams } = useTeam();
  const toast = useToast();
  const confirm = useConfirm();
  const now = useNow(60000);
  const today = dayKey(now);
  const wk = weekKey(today);

  const exam = useMemo(() => exams.find((e) => /gate/i.test(e.name || "") && e.daysLeft >= 0) || null, [exams]);
  const myWeekTargets = me.gate.targets.filter((t) => t.week === wk || !t.week);

  const onStatus = (subject, topic, next, prev) => {
    const cur = prev?.s || 0;
    if (next === cur) return;
    setTopicStatus(ctx, subject.id, topic.id, next, prev);
    if (next <= cur) return;
    const p = subjectProgress(me, subject);
    const studied = p.studied + (cur === 0 ? 1 : 0);
    const revised = p.revised + (next === 2 ? 1 : 0);
    if (next === 2 && revised === p.total) {
      toast({ title: `${subject.label} fully revised!`, description: "Every topic studied and revised. Ready for PYQs.", tone: "success", emoji: "🧠" });
    } else if (cur === 0 && studied === p.total) {
      toast({ title: `${subject.label} covered!`, description: `All ${p.total} topics studied — time to revise.`, tone: "success", emoji: "🎉" });
    }
  };

  const onBulk = async (subject) => {
    const pending = subject.topics.filter((t) => statusOf(me, subject.id, t.id) === 0);
    if (!pending.length) return;
    const ok = await confirm({
      title: `Mark ${plural(pending.length, "topic")} as studied?`,
      body: `Every not-started ${subject.label} topic will be marked studied today (+${pending.length * POINTS.topic} duel points).`,
      confirmText: "Mark studied",
    });
    if (!ok) return;
    setTopicsStatusBulk(
      ctx,
      subject.id,
      pending.map((t) => t.id),
      1
    );
    toast({ title: `${subject.label} covered!`, description: `${plural(pending.length, "topic")} marked studied`, tone: "success", emoji: "🎉" });
  };

  const onPyq = (subject, delta) => adjustPyq(ctx, subject.id, delta, me.gate.pyq[subject.id]);

  const jumpToTargets = () => document.getElementById("gate-targets")?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="page gate-page">
      <PageHeader
        title="GATE Tracker"
        sub={partner ? `CS syllabus coverage — you vs ${partner.name}` : "Your GATE CSE syllabus checklist"}
        actions={
          <>
            {exam && (
              <span className="gate-exam-pill" title={`${exam.name} · ${formatDay(exam.date)}`}>
                <Hourglass size={14} />
                <span className="truncate">{exam.daysLeft === 0 ? `${exam.name} is today` : `${exam.name} in ${plural(exam.daysLeft, "day")}`}</span>
              </span>
            )}
            <Button icon={Target} onClick={jumpToTargets}>
              Weekly targets
              <span className="badge neutral num">
                {myWeekTargets.filter((t) => t.done).length}/{myWeekTargets.length}
              </span>
            </Button>
          </>
        }
      />

      <div className="gate-layout">
        <CoverageHero me={me} partner={partner} meSum={meSum} partnerSum={partnerSum} teamId={teamId} exam={exam} />

        <SubjectsSection me={me} partner={partner} onStatus={onStatus} onBulk={onBulk} onPyq={onPyq} />

        <section id="gate-targets" className="gate-targets" aria-label="Weekly targets">
          <TargetsCard user={me} own ctx={ctx} wk={wk} today={today} suggestions={suggestTargets(me, myWeekTargets)} />
          {partner ? (
            <TargetsCard user={partner} wk={wk} today={today} />
          ) : (
            <Card title="Partner's targets" icon={Target}>
              <InviteEmpty teamId={teamId} text="Once your partner joins, their weekly targets show up here so you can keep each other honest." />
            </Card>
          )}
        </section>
      </div>
    </div>
  );
}

/* ================================================================== hero */

function CoverageHero({ me, partner, meSum, partnerSum, teamId, exam }) {
  const mine = meSum.gate;
  const theirs = partnerSum?.gate;
  const diff = theirs ? mine.studied - theirs.studied : 0;
  const leader = !theirs ? null : diff > 0 ? "me" : diff < 0 ? "partner" : "tie";
  const left = mine.total - mine.studied;
  const pace = exam && exam.daysLeft > 0 && left > 0 ? left / exam.daysLeft : null;

  return (
    <Card className="gate-hero" roomy>
      <div className="gate-hero-grid">
        <CoverageSide user={me} sum={meSum} crown={leader === "me"} />
        <div className="gate-hero-vs">
          <span className="vs-badge">VS</span>
          {theirs && (
            <span className={cx("gate-lead", leader)}>
              {leader === "tie" ? "Neck and neck" : leader === "me" ? `${plural(diff, "topic")} ahead` : `${plural(-diff, "topic")} behind`}
            </span>
          )}
        </div>
        {partner ? (
          <CoverageSide user={partner} sum={partnerSum} isPartner crown={leader === "partner"} />
        ) : (
          <div className="gate-side partner gate-invite">
            <InviteEmpty teamId={teamId} text="Invite your partner — their syllabus ring will race yours right here." />
          </div>
        )}
      </div>
      <div className="gate-hero-foot">
        <Legend
          items={[
            { label: "Studied (outer ring)", color: "var(--you)" },
            { label: "Revised (inner ring)", color: "color-mix(in srgb, var(--you) 45%, transparent)" },
          ]}
        />
        {left === 0 ? (
          <span className="small text-you bold">Full syllabus covered — keep revising! 🎓</span>
        ) : pace != null ? (
          <span className="small muted">
            <b className="num">{left}</b> topics left · need <b className="num text-you">{pace < 10 ? pace.toFixed(1) : Math.ceil(pace)}</b> per day to finish before{" "}
            {exam.name}
          </span>
        ) : (
          <span className="small muted">
            <b className="num">{left}</b> of {mine.total} topics still to study
          </span>
        )}
      </div>
    </Card>
  );
}

function CoverageSide({ user, sum, isPartner, crown }) {
  const g = sum.gate;
  const color = isPartner ? "var(--partner)" : "var(--you)";
  const soft = isPartner ? "color-mix(in srgb, var(--partner) 45%, transparent)" : "color-mix(in srgb, var(--you) 45%, transparent)";

  return (
    <div className={cx("gate-side", isPartner && "partner")}>
      <Ring value={g.percent} size={128} stroke={10} color={color} className="gate-ring">
        <Ring value={g.revisedPercent} size={94} stroke={6} color={soft}>
          <span className="gate-ring-num num">{pct(g.percent)}%</span>
          <span className="xs faint">covered</span>
        </Ring>
      </Ring>
      <div className="gate-side-info">
        <div className="gate-side-name">
          <Avatar user={user} partner={isPartner} size="sm" />
          <span className="truncate">{isPartner ? user.name : "You"}</span>
          {crown && (
            <span className="gate-crown" title="Syllabus leader">
              <Crown size={15} />
            </span>
          )}
        </div>
        <dl className="gate-facts">
          <div>
            <dt>Studied</dt>
            <dd className="num">
              {g.studied}
              <small>/{g.total}</small>
            </dd>
          </div>
          <div>
            <dt>Revised</dt>
            <dd className="num">
              {g.revised}
              <small> · {pct(g.revisedPercent)}%</small>
            </dd>
          </div>
          <div>
            <dt>PYQs</dt>
            <dd className="num">{g.pyq}</dd>
          </div>
          <div>
            <dt>This week</dt>
            <dd className="num">
              +{sum.week.topics}
              <small> topics</small>
            </dd>
          </div>
        </dl>
        <div className="xs faint">≈ {pct(weightedCoverage(user))}% of the paper's marks covered</div>
      </div>
    </div>
  );
}

function InviteEmpty({ teamId, text }) {
  const copy = useCopy();
  return (
    <EmptyState
      compact
      icon={UserPlus}
      title="No partner yet"
      text={text}
      action={
        <Button size="sm" variant="partner" icon={Copy} onClick={() => copy(inviteLink(teamId), "Invite link copied")}>
          Copy invite link
        </Button>
      }
    />
  );
}

/* ============================================================== subjects */

function SubjectsSection({ me, partner, onStatus, onBulk, onPyq }) {
  const [sort, setSort] = useLocalState("sd_gate_sort", "syllabus");
  // Snapshot the order when a sort is picked, so cards don't jump while you tick topics.
  const [order, setOrder] = useState(() => subjectOrder(sort, me));
  const [openIds, setOpenIds] = useLocalState("sd_gate_open", []);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const openSet = useMemo(() => new Set(Array.isArray(openIds) ? openIds : []), [openIds]);
  const allOpen = GATE_SUBJECTS.every((s) => openSet.has(s.id));

  const changeSort = (value) => {
    setSort(value);
    setOrder(subjectOrder(value, me));
  };
  const toggle = (id) =>
    setOpenIds((ids) => {
      const arr = Array.isArray(ids) ? ids : [];
      return arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];
    });
  const toggleAll = () => setOpenIds(allOpen ? [] : GATE_SUBJECTS.map((s) => s.id));

  const rows = useMemo(() => {
    const list = order
      .map((id) => SUBJECT[id])
      .filter(Boolean)
      .map((s) => {
        const subjectMatch = !q || s.label.toLowerCase().includes(q) || s.short.toLowerCase() === q;
        return {
          s,
          topics: subjectMatch ? s.topics : s.topics.filter((t) => t.label.toLowerCase().includes(q)),
          mine: subjectProgress(me, s),
          theirs: partner ? subjectProgress(partner, s) : null,
        };
      });
    return q ? list.filter((r) => r.topics.length) : list;
  }, [order, q, me, partner]);

  const legend = [{ label: "You", color: "var(--you)" }];
  if (partner) legend.push({ label: partner.name, color: "var(--partner)" });

  return (
    <Card title="CS subject-wise progress" icon={GraduationCap} sub="Tick topics as you study and revise them · log PYQs per subject">
      <div className="gate-toolbar">
        <div className="gate-search">
          <Input icon={Search} size="sm" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a topic… e.g. cache, deadlock" aria-label="Search syllabus topics" />
        </div>
        <Segmented value={sort} onChange={changeSort} options={SORT_OPTIONS} className="gate-sort" />
        <Button size="sm" variant="ghost" icon={allOpen ? ChevronsDownUp : ChevronsUpDown} onClick={toggleAll} disabled={!!q}>
          {allOpen ? "Collapse all" : "Expand all"}
        </Button>
        <div className="grow" />
        <Legend items={legend} />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          compact
          icon={SearchX}
          title="No topics match"
          text={`Nothing in the syllabus matches “${query.trim()}”.`}
          action={
            <Button size="sm" variant="ghost" onClick={() => setQuery("")}>
              Clear search
            </Button>
          }
        />
      ) : (
        <div className="gate-subjects">
          {rows.map((row) => (
            <SubjectCard
              key={row.s.id}
              row={row}
              me={me}
              partner={partner}
              expanded={!!q || openSet.has(row.s.id)}
              searching={!!q}
              onToggle={() => toggle(row.s.id)}
              onStatus={onStatus}
              onBulk={onBulk}
              onPyq={onPyq}
            />
          ))}
        </div>
      )}
    </Card>
  );
}

function BarLine({ value, partner, lead, label }) {
  return (
    <div className={cx("gate-bar", partner && "partner")} title={label}>
      <ProgressBar value={value} partner={partner} thin={partner} />
      <span className="gate-bar-pct num">
        {lead && <Crown size={12} />}
        {pct(value)}%
      </span>
    </div>
  );
}

function SubjectCard({ row, me, partner, expanded, searching, onToggle, onStatus, onBulk, onPyq }) {
  const { s, topics, mine, theirs } = row;
  const lead = theirs ? (mine.percent > theirs.percent ? "me" : theirs.percent > mine.percent ? "partner" : null) : null;
  const pending = s.topics.filter((t) => statusOf(me, s.id, t.id) === 0).length;
  const bodyId = `gate-body-${s.id}`;
  const complete = mine.studied === mine.total;

  return (
    <section className={cx("gate-subj", expanded && "open", complete && "complete")}>
      <div className="gate-subj-head">
        <button type="button" className="gate-subj-toggle" onClick={onToggle} aria-expanded={expanded} aria-controls={bodyId} disabled={searching}>
          <ChevronDown className="gate-chev" />
          <span className="gate-code">{s.short}</span>
          <span className="gate-subj-main">
            <span className="gate-subj-title">
              <span className="truncate">{s.label}</span>
              <Tag color="var(--tag-gate)" className="gate-weight">
                ~{s.weight} marks
              </Tag>
              {complete && (
                <span className="gate-complete" title="All topics studied">
                  <Check />
                </span>
              )}
            </span>
            <span className="gate-subj-bars">
              <BarLine value={mine.percent} lead={lead === "me"} label={`You: ${mine.studied}/${mine.total} studied`} />
              {theirs && <BarLine value={theirs.percent} partner lead={lead === "partner"} label={`${partner.name}: ${theirs.studied}/${theirs.total} studied`} />}
            </span>
            <span className="gate-subj-meta xs">
              <span className="muted">
                studied <b className="num">{mine.studied}/{mine.total}</b> · revised <b className="num">{mine.revised}</b>
              </span>
              {theirs && (
                <span className="text-partner">
                  {partner.name} {theirs.studied}/{theirs.total} · {theirs.revised}
                </span>
              )}
            </span>
          </span>
        </button>
        <PyqCounter subject={s} value={me.gate.pyq[s.id] || 0} partner={partner} partnerValue={theirs?.pyq} onAdjust={(d) => onPyq(s, d)} />
      </div>

      {expanded && (
        <div className="gate-subj-body" id={bodyId}>
          <ul className="gate-topics">
            {topics.map((t) => (
              <TopicRow key={t.id} subject={s} topic={t} me={me} partner={partner} onStatus={onStatus} />
            ))}
          </ul>
          <div className="gate-subj-foot">
            {partner ? (
              <span className="xs faint gate-key">
                <PartnerMark name={partner.name} status={2} /> = {partner.name}'s status
              </span>
            ) : (
              <span className="xs faint">
                {pending ? `${plural(pending, "topic")} not started` : "Everything here is at least studied"}
              </span>
            )}
            {pending > 0 && (
              <Button size="sm" variant="ghost" icon={ListChecks} onClick={() => onBulk(s)}>
                Mark all studied ({pending})
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function PyqCounter({ subject, value, partner, partnerValue, onAdjust }) {
  return (
    <div className="gate-pyq" role="group" aria-label={`${subject.label} previous-year questions`}>
      <span className="gate-pyq-label">PYQs</span>
      <div className="gate-pyq-ctrl">
        <IconButton icon={Minus} size="sm" label={`Remove one ${subject.short} PYQ`} disabled={!value} onClick={() => onAdjust(-1)} />
        <span className="gate-pyq-val num">{value}</span>
        <IconButton icon={Plus} size="sm" className="gate-pyq-plus" label={`Add one ${subject.short} PYQ`} onClick={() => onAdjust(1)} />
        <button type="button" className="gate-pyq-five" onClick={() => onAdjust(5)} aria-label={`Add five ${subject.short} PYQs`}>
          +5
        </button>
      </div>
      {partner && partnerValue != null && (
        <span className="gate-pyq-partner xs truncate" title={`${partner.name}: ${partnerValue} PYQs`}>
          {partner.name} <b className="num">{partnerValue}</b>
        </span>
      )}
    </div>
  );
}

function TopicRow({ subject, topic, me, partner, onStatus }) {
  const entry = me.gate.syllabus?.[subject.id]?.[topic.id];
  const st = entry?.s || 0;
  const ps = partner ? statusOf(partner, subject.id, topic.id) : 0;

  return (
    <li className={cx("gate-topic", `s${st}`)}>
      <div className="gate-topic-main">
        <span className="gate-topic-label">{topic.label}</span>
        {st > 0 && entry?.d && (
          <span className="xs faint">
            {STATUS[st].label} · {relativeDayLabel(entry.d)}
          </span>
        )}
      </div>
      <div className="gate-topic-side">
        {partner && <PartnerMark name={partner.name} status={ps} />}
        <StatusPicker value={st} label={topic.label} onChange={(v) => onStatus(subject, topic, v, entry)} />
      </div>
    </li>
  );
}

function PartnerMark({ name, status }) {
  const s = STATUS[status] || STATUS[0];
  const Icon = status === 2 ? CheckCheck : status === 1 ? Check : null;
  return (
    <span className={cx("gate-pmark", `s${status}`)} role="img" aria-label={`${name}: ${s.label}`} title={`${name}: ${s.label}`}>
      {Icon && <Icon />}
    </span>
  );
}

function StatusPicker({ value, label, onChange }) {
  return (
    <div className="gate-status" role="group" aria-label={`${label} status`}>
      {STATUS.map((o) => {
        const Icon = o.icon;
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            className={cx(`v${o.value}`, active && "active")}
            aria-pressed={active}
            aria-label={o.label}
            title={o.label}
            onClick={() => onChange(o.value)}
          >
            <Icon />
            <span>{o.short}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ======================================================= weekly targets */

function TargetsCard({ user, own, ctx, wk, today, suggestions = [] }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [showHistory, setShowHistory] = useState(false);

  const current = user.gate.targets.filter((t) => t.week === wk || !t.week);
  const done = current.filter((t) => t.done).length;
  const daysLeft = 6 - weekdayIndex(today);

  const history = useMemo(() => {
    const byWeek = {};
    for (const t of user.gate.targets) {
      if (!t.week || t.week >= wk) continue;
      (byWeek[t.week] ||= []).push(t);
    }
    return Object.entries(byWeek)
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, HISTORY_WEEKS)
      .map(([week, items]) => ({ week, items, done: items.filter((t) => t.done).length }));
  }, [user.gate.targets, wk]);

  const add = (value) => {
    const v = String(value ?? text).trim();
    if (!v) return;
    if (!addWeeklyTarget(ctx, v)) return;
    if (value === undefined) setText("");
    else toast({ title: "Target added", description: v, tone: "success", emoji: "🎯", duration: 2200 });
  };

  const toggle = (t) => {
    toggleWeeklyTarget(ctx, t);
    if (!t.done) toast({ title: "Target hit!", description: t.text, tone: "success", emoji: "🎯", duration: 2600 });
  };

  const remove = (t) => {
    deleteWeeklyTarget(ctx, t.id);
    toast({ title: "Target removed", description: t.text, tone: "warn", emoji: "🗑️", duration: 2600 });
  };

  const title = own ? "My targets this week" : `${user.name}'s targets`;
  const sub = `Week of ${shortDate(wk)} · ${daysLeft === 0 ? "last day!" : `${plural(daysLeft, "day")} left`}`;

  return (
    <Card
      className={cx("gate-tcard", own ? "own" : "partner")}
      title={title}
      icon={Target}
      sub={sub}
      actions={
        current.length > 0 && (
          <span className={cx("gate-tcount num", done === current.length && "all")}>
            {done}/{current.length} done
          </span>
        )
      }
    >
      {current.length > 0 && <ProgressBar value={done / current.length} partner={!own} thin className="gate-tprogress" />}

      {own && (
        <form
          className="gate-add"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a target… e.g. OS: deadlocks + 20 PYQs" aria-label="New weekly target" maxLength={140} />
          <Button type="submit" variant="primary" icon={Plus} disabled={!text.trim()}>
            Add
          </Button>
        </form>
      )}

      {own && suggestions.length > 0 && current.length < 8 && (
        <div className="gate-suggest">
          <span className="xs faint gate-suggest-label">
            <Sparkles size={12} /> Suggested from your gaps
          </span>
          {suggestions.map((sText) => (
            <Chip key={sText} onClick={() => add(sText)} aria-label={`Add target: ${sText}`}>
              <Plus size={12} />
              {sText}
            </Chip>
          ))}
        </div>
      )}

      {current.length === 0 ? (
        own ? (
          <EmptyState compact emoji="🎯" title="No targets yet this week" text="Set 3–5 concrete goals. Your partner can see them — and you can see theirs." />
        ) : (
          <EmptyState compact emoji="🫥" title={`${user.name} hasn't set targets this week`} text="Nudge them from the Battle page." />
        )
      ) : (
        <ul className="gate-tlist">
          {current.map((t) => (
            <li key={t.id} className={cx("gate-target", t.done && "done")}>
              <Checkbox checked={t.done} readOnly={!own} color={own ? undefined : "var(--partner)"} label={t.text} onChange={() => toggle(t)} />
              <span className="gate-target-text">{t.text}</span>
              {!t.week && (
                <span className="xs faint" title="Added before weekly tracking">
                  carried over
                </span>
              )}
              {own && <IconButton icon={Trash2} size="sm" danger className="gate-hover" label={`Delete target ${t.text}`} onClick={() => remove(t)} />}
            </li>
          ))}
        </ul>
      )}

      {history.length > 0 && (
        <div className="gate-history">
          <button type="button" className="gate-history-toggle" aria-expanded={showHistory} onClick={() => setShowHistory((v) => !v)}>
            <History size={14} />
            Previous weeks
            <span className="faint num">({history.length})</span>
            <ChevronDown size={14} className="gate-history-chev" />
          </button>
          {showHistory && (
            <div className="gate-history-list">
              {history.map((h) => (
                <div key={h.week} className="gate-history-week">
                  <div className="gate-history-head xs">
                    <span className="bold">Week of {shortDate(h.week)}</span>
                    <span className={cx("num", h.done === h.items.length ? (own ? "text-you" : "text-partner") : "faint")}>
                      {h.done}/{h.items.length} done
                    </span>
                  </div>
                  <ul>
                    {h.items.map((t) => (
                      <li key={t.id} className={cx("small", t.done ? "done" : "muted")}>
                        {t.done ? <Check size={13} /> : <Circle size={13} />}
                        <span>{t.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
