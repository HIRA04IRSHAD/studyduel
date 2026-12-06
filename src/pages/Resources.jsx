// Shared library of links — both partners add, each keeps their own stars and
// "done" marks. Search, filter by category / who added it, and sort.
import { useMemo, useRef, useState } from "react";
import {
  Plus,
  Search,
  Star,
  ExternalLink,
  Pencil,
  Trash2,
  CheckCircle2,
  Circle,
  Check,
  Code2,
  GraduationCap,
  MonitorPlay,
  Newspaper,
  NotebookPen,
  Target,
  Link2,
  Library,
  ArrowDownAZ,
  Clock,
  X,
  Crown,
  Users,
  Sparkles,
} from "lucide-react";
import { useTeam } from "../context/TeamContext";
import { useToast, useConfirm } from "../context/FeedbackContext";
import { addResource, updateResource, deleteResource, setResourceFlag, normalizeUrl } from "../lib/actions";
import { RESOURCE_CATEGORIES, resourceColor } from "../lib/constants";
import { timeAgo } from "../lib/dates";
import { useHotkey } from "../lib/hooks";
import {
  Avatar,
  Button,
  Callout,
  Card,
  Chip,
  DualBar,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  PageHeader,
  ProgressBar,
  Segmented,
  Select,
  Tag,
  Textarea,
  cx,
} from "../components/ui";
import "./Resources.css";

const CAT_ICONS = {
  DSA: Code2,
  GATE: GraduationCap,
  YouTube: MonitorPlay,
  Articles: Newspaper,
  Notes: NotebookPen,
  Practice: Target,
  Other: Link2,
};
const CATEGORY_OPTIONS = RESOURCE_CATEGORIES.map((c) => c.id);

/** Well-known picks offered (one click each) while the library is empty. */
const STARTER_PICKS = [
  {
    title: "Striver's A2Z DSA Sheet",
    url: "https://takeuforward.org/strivers-a2z-dsa-course/strivers-a2z-dsa-course-sheet-2",
    category: "DSA",
    note: "Topic-wise roadmap from basics to advanced — a solid backbone for placement prep.",
  },
  {
    title: "NeetCode 150",
    url: "https://neetcode.io/practice",
    category: "Practice",
    note: "Curated interview problems with video walkthroughs.",
  },
  {
    title: "GATE Overflow — previous year questions",
    url: "https://gateoverflow.in",
    category: "GATE",
    note: "GATE CSE PYQs with community-discussed solutions.",
  },
  {
    title: "NPTEL — CS lecture series",
    url: "https://nptel.ac.in",
    category: "GATE",
    note: "IIT courses for OS, DBMS, CN, TOC and more.",
  },
];

/* ------------------------------------------------------------- url utils */

function parseUrl(url) {
  const n = normalizeUrl(url);
  if (!n) return null;
  try {
    const u = new URL(n);
    if (!/^https?:$/.test(u.protocol)) return null;
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
    return u;
  } catch {
    return null;
  }
}

const hostOf = (url) => parseUrl(url)?.hostname.replace(/^www\./, "") || "";

/** Comparable form of a link, for duplicate detection. */
function urlKey(url) {
  const u = parseUrl(url);
  if (!u) return String(url || "").trim().toLowerCase();
  return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${u.search}`.toLowerCase();
}

function guessCategory(url) {
  const h = hostOf(url);
  if (!h) return null;
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(h)) return "YouTube";
  if (/nptel|gateoverflow|gatecse|madeeasy|testbook|unacademy|gate/.test(h)) return "GATE";
  if (/leetcode|codeforces|codechef|hackerrank|hackerearth|interviewbit|naukri|codingninjas|atcoder|spoj|geeksforgeeks/.test(h)) return "Practice";
  if (/takeuforward|neetcode|cp-algorithms|visualgo|algo/.test(h)) return "DSA";
  if (/medium\.com|dev\.to|substack|hashnode|blog/.test(h)) return "Articles";
  if (/notion|docs\.google|drive\.google|github|gist/.test(h)) return "Notes";
  return null;
}

/* ============================================================ add / edit */

function ResourceModal({ initial, existing, partnerName, onClose, onSave }) {
  const editing = !!initial?.id;
  const [title, setTitle] = useState(initial?.title || "");
  const [url, setUrl] = useState(initial?.url || "");
  const [category, setCategory] = useState(initial?.category || "DSA");
  const [note, setNote] = useState(initial?.note || "");
  const [catTouched, setCatTouched] = useState(editing);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const parsed = parseUrl(url);
  const host = parsed ? parsed.hostname.replace(/^www\./, "") : "";
  const titleErr = tried && !title.trim() ? "Give it a short, recognisable title." : null;
  const urlErr = tried && !parsed ? (url.trim() ? "That doesn't look like a valid link — try something like leetcode.com/problemset" : "Paste the link.") : null;
  const dupe = parsed ? existing.find((r) => r.id !== initial?.id && urlKey(r.url) === urlKey(url)) : null;
  const Icon = CAT_ICONS[category] || Link2;

  function onUrlChange(v) {
    setUrl(v);
    if (!catTouched) {
      const g = guessCategory(v);
      if (g) setCategory(g);
    }
  }

  async function submit(e) {
    e?.preventDefault();
    setTried(true);
    if (!title.trim() || !parsed || busy) return;
    setBusy(true);
    try {
      await onSave({ title: title.trim(), url: normalizeUrl(url), category, note: note.trim() });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? "Edit resource" : "Add a resource"}
      desc={editing ? "Changes show up for both of you instantly." : partnerName ? `Saved to the shared library — ${partnerName} sees it too.` : "Saved to your team's shared library."}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="res-form" icon={editing ? Check : Plus} loading={busy}>
            {editing ? "Save changes" : "Add resource"}
          </Button>
        </>
      }
    >
      <form id="res-form" className="stack" onSubmit={submit} noValidate>
        <Field label="Link" error={urlErr}>
          {(id) => (
            <Input
              id={id}
              icon={Link2}
              value={url}
              onChange={(e) => onUrlChange(e.target.value)}
              placeholder="takeuforward.org/strivers-a2z-dsa-course"
              inputMode="url"
              autoComplete="off"
              invalid={!!urlErr}
              autoFocus={!editing}
            />
          )}
        </Field>
        <Field label="Title" error={titleErr}>
          {(id) => (
            <Input
              id={id}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Striver's A2Z DSA Sheet"
              maxLength={120}
              invalid={!!titleErr}
              autoFocus={editing}
            />
          )}
        </Field>
        <div className="res-form-row">
          <Field label="Category" hint={!catTouched && guessCategory(url) ? "Picked from the link" : undefined}>
            {(id) => (
              <Select
                id={id}
                value={category}
                options={CATEGORY_OPTIONS}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setCatTouched(true);
                }}
              />
            )}
          </Field>
          <div className="res-preview" style={{ "--c": resourceColor(category) }} aria-hidden="true">
            <span className="res-tile sm">
              <Icon />
            </span>
            <div className="grow">
              <div className="truncate bold small">{title.trim() || "Your resource"}</div>
              <div className="truncate xs faint">{host || "domain.com"}</div>
            </div>
          </div>
        </div>
        <Field label="Note" hint="Optional — why it's worth it, which part to start with…">
          {(id) => (
            <Textarea
              id={id}
              value={note}
              rows={3}
              maxLength={280}
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(e);
              }}
              placeholder="Do the graph section before the mock on Sunday."
            />
          )}
        </Field>
        {dupe && (
          <Callout tone="warn">
            Already in the library as <b>“{dupe.title}”</b>
            {dupe.addedBy ? ` (added by ${dupe.addedBy})` : ""}. You can still save it.
          </Callout>
        )}
      </form>
    </Modal>
  );
}

/* ================================================================= card */

function ResourceCard({ r, flags, mine, owner, ownerIsPartner, onStar, onDone, onEdit, onDelete }) {
  const Icon = CAT_ICONS[r.category] || Link2;
  const host = hostOf(r.url);
  const color = resourceColor(r.category);
  const who = mine ? "You" : owner?.name || r.addedBy || "Former member";
  return (
    <article className={cx("res-card", flags.done && "is-done", flags.star && "is-starred")} style={{ "--c": color }}>
      <div className="res-card-top">
        <a className="res-tile" href={r.url} target="_blank" rel="noreferrer" tabIndex={-1} aria-hidden="true">
          <Icon />
          {flags.done && (
            <span className="res-tile-check">
              <Check />
            </span>
          )}
        </a>
        <div className="grow">
          <a className="res-title" href={r.url} target="_blank" rel="noreferrer" title={r.title}>
            <span className="res-title-text">{r.title}</span>
            <ExternalLink className="res-ext" />
          </a>
          <div className="res-domain truncate">{host || r.url}</div>
        </div>
        <button
          type="button"
          className={cx("icon-btn res-star", flags.star && "on")}
          aria-label={flags.star ? `Unstar ${r.title}` : `Star ${r.title}`}
          aria-pressed={!!flags.star}
          title={flags.star ? "Starred" : "Star"}
          onClick={onStar}
        >
          <Star />
        </button>
      </div>

      {r.note && <p className="res-note">{r.note}</p>}

      <div className="res-meta">
        <Tag color={color}>{r.category}</Tag>
        <span className="res-by">
          <Avatar
            user={owner || { name: r.addedBy || "?" }}
            partner={ownerIsPartner}
            className={!mine && !ownerIsPartner ? "res-av-neutral" : undefined}
            size="xs"
          />
          <span className={cx("truncate bold", mine ? "text-you" : ownerIsPartner ? "text-partner" : "muted")}>{who}</span>
          {r.createdAt ? <span className="faint">· {timeAgo(r.createdAt)}</span> : null}
        </span>
      </div>

      <div className="res-actions">
        <button type="button" className={cx("res-done-btn", flags.done && "on")} aria-pressed={!!flags.done} onClick={onDone}>
          {flags.done ? <CheckCircle2 /> : <Circle />}
          {flags.done ? "Done" : "Mark done"}
        </button>
        {mine && (
          <div className="row" style={{ gap: 2 }}>
            <IconButton icon={Pencil} label={`Edit ${r.title}`} size="sm" onClick={onEdit} />
            <IconButton icon={Trash2} label={`Delete ${r.title}`} size="sm" danger onClick={onDelete} />
          </div>
        )}
      </div>
    </article>
  );
}

/* ======================================================== starter picks */

function StarterPicks({ picks, onAdd, compact }) {
  if (!picks.length) return null;
  return (
    <div className={cx("res-starters", compact && "compact")}>
      <div className="section-label row" style={{ gap: 6 }}>
        <Sparkles size={13} /> Popular picks — one click to add
      </div>
      <div className="res-starter-grid">
        {picks.map((p) => {
          const Icon = CAT_ICONS[p.category] || Link2;
          return (
            <div key={p.url} className="res-starter" style={{ "--c": resourceColor(p.category) }}>
              <span className="res-tile sm">
                <Icon />
              </span>
              <div className="grow">
                <div className="small bold truncate">{p.title}</div>
                <div className="xs faint truncate">{hostOf(p.url)}</div>
              </div>
              <Button size="sm" icon={Plus} onClick={() => onAdd(p)} aria-label={`Add ${p.title}`}>
                Add
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ================================================================ stats */

function LibraryStats({ resources, uid, partner, meta }) {
  const mine = resources.filter((r) => r.uid === uid).length;
  const theirs = partner ? resources.filter((r) => r.uid === partner.uid).length : 0;
  const done = resources.filter((r) => meta[r.id]?.done).length;
  const starred = resources.filter((r) => meta[r.id]?.star).length;
  const leader = partner ? (mine > theirs ? "me" : theirs > mine ? "partner" : null) : null;
  const usedCats = RESOURCE_CATEGORIES.filter((c) => resources.some((r) => r.category === c.id));

  return (
    <div className="res-stats">
      <div className="card tight">
        <div className="stat-label">
          <Library />
          Library
        </div>
        <div className="stat-value">
          {resources.length}
          <small>links</small>
        </div>
        <div className="res-catdots">
          {usedCats.map((c) => (
            <span key={c.id} className="res-catdot" style={{ "--c": c.color }} title={c.id} />
          ))}
          <span className="xs faint">
            {usedCats.length} categor{usedCats.length === 1 ? "y" : "ies"}
          </span>
        </div>
      </div>

      <div className="card tight">
        <div className="stat-label">
          <Users />
          Contributions
        </div>
        {partner ? (
          <>
            <div className="res-vs">
              <span className="res-vs-side text-you">
                {leader === "me" && <Crown className="res-crown" aria-label="Top contributor" />}
                <span className="num">{mine}</span>
                <span className="xs muted">You</span>
              </span>
              <span className="vs-badge">VS</span>
              <span className="res-vs-side partner text-partner">
                <span className="xs muted truncate">{partner.name}</span>
                <span className="num">{theirs}</span>
                {leader === "partner" && <Crown className="res-crown" aria-label="Top contributor" />}
              </span>
            </div>
            <DualBar me={mine} partner={theirs} className="mt-8" />
          </>
        ) : (
          <>
            <div className="stat-value">
              {mine}
              <small>by you</small>
            </div>
            <div className="stat-sub">Invite your partner to grow it together.</div>
          </>
        )}
      </div>

      <div className="card tight">
        <div className="stat-label">
          <CheckCircle2 />
          Your progress
        </div>
        <div className="stat-value">
          {done}
          <small>/ {resources.length} done</small>
        </div>
        <ProgressBar value={resources.length ? done / resources.length : 0} className="mt-8" />
        <div className="stat-sub">
          <Star size={12} /> {starred} starred
        </div>
      </div>
    </div>
  );
}

/* ================================================================= page */

export default function Resources() {
  const { resources, me, partner, uid, ctx } = useTeam();
  const toast = useToast();
  const confirm = useConfirm();

  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("All");
  const [starredOnly, setStarredOnly] = useState(false);
  const [by, setBy] = useState("all");
  const [sort, setSort] = useState("new");
  const [modal, setModal] = useState(null); // { resource? }
  const searchRef = useRef(null);

  const meta = useMemo(() => me?.resourceMeta || {}, [me]);
  const flagsOf = (id) => meta[id] || {};

  useHotkey("n", () => setModal({}), !modal);
  useHotkey("/", () => searchRef.current?.focus(), !modal);

  const q = query.trim().toLowerCase();
  const base = useMemo(
    () =>
      resources.filter((r) => {
        if (by === "me" && r.uid !== uid) return false;
        if (by === "partner" && r.uid === uid) return false;
        if (starredOnly && !meta[r.id]?.star) return false;
        if (q && ![r.title, r.url, r.note, r.addedBy, r.category].some((s) => String(s || "").toLowerCase().includes(q))) return false;
        return true;
      }),
    [resources, by, uid, starredOnly, meta, q]
  );

  const counts = useMemo(() => {
    const c = { All: base.length };
    for (const r of base) c[r.category] = (c[r.category] || 0) + 1;
    return c;
  }, [base]);
  const starredCount = useMemo(() => resources.filter((r) => meta[r.id]?.star).length, [resources, meta]);

  const list = useMemo(() => {
    const out = cat === "All" ? [...base] : base.filter((r) => r.category === cat);
    if (sort === "az") out.sort((a, b) => String(a.title).localeCompare(String(b.title), undefined, { sensitivity: "base" }));
    return out;
  }, [base, cat, sort]);

  const filtersActive = !!q || cat !== "All" || starredOnly || by !== "all";
  const clearFilters = () => {
    setQuery("");
    setCat("All");
    setStarredOnly(false);
    setBy("all");
  };

  const remainingPicks = useMemo(() => {
    const have = new Set(resources.map((r) => urlKey(r.url)));
    return STARTER_PICKS.filter((p) => !have.has(urlKey(p.url)));
  }, [resources]);

  async function handleSave(data) {
    if (modal?.resource) {
      try {
        await updateResource(ctx, modal.resource.id, data);
        toast({ title: "Resource updated", tone: "success", emoji: "✏️", duration: 2600 });
        setModal(null);
      } catch (err) {
        toast({ title: "Couldn't save changes", description: err?.message || "Please try again.", tone: "danger" });
      }
      return;
    }
    const id = addResource(ctx, data);
    if (!id) {
      toast({ title: "Couldn't add that link", description: "Check the title and URL.", tone: "warn" });
      return;
    }
    toast({
      title: "Added to the library",
      description: partner ? `${partner.name} can see “${data.title}” now.` : `“${data.title}” is saved.`,
      tone: "success",
      emoji: "📚",
    });
    setModal(null);
  }

  function addStarter(pick) {
    const id = addResource(ctx, pick);
    if (id) toast({ title: "Added to the library", description: pick.title, tone: "success", emoji: "📚", duration: 2400 });
  }

  async function toggleFlag(r, flag) {
    const next = !meta[r.id]?.[flag];
    try {
      await setResourceFlag(ctx, r.id, flag, next);
      if (flag === "done" && next) toast({ title: "Marked as done", description: r.title, tone: "success", emoji: "✅", duration: 2200 });
    } catch (err) {
      toast({ title: "Couldn't update", description: err?.message || "Please try again.", tone: "danger" });
    }
  }

  async function remove(r) {
    const ok = await confirm({
      title: "Delete this resource?",
      body: `“${r.title}” will be removed from the shared library for both of you.`,
      confirmText: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteResource(ctx, r.id);
      if (meta[r.id]?.star) setResourceFlag(ctx, r.id, "star", false);
      if (meta[r.id]?.done) setResourceFlag(ctx, r.id, "done", false);
      toast({ title: "Resource deleted", tone: "danger", emoji: "🗑️", duration: 2400 });
    } catch (err) {
      toast({ title: "Couldn't delete", description: err?.message || "Please try again.", tone: "danger" });
    }
  }

  const byOptions = partner
    ? [
        { value: "all", label: "All" },
        { value: "me", label: "Mine" },
        { value: "partner", label: `${partner.name}'s` },
      ]
    : null;

  return (
    <div className="page res-page">
      <PageHeader
        title="Resources"
        sub="Saved links — sheets, playlists and notes you both can add."
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setModal({})} title="Add resource (N)">
            Add resource
          </Button>
        }
      />

      {resources.length === 0 ? (
        <Card className="res-empty-card">
          <EmptyState
            emoji="📚"
            title="Build your shared library"
            text={`Save the sheets, playlists and notes you swear by. ${partner ? `${partner.name} sees` : "Your partner will see"} everything here instantly — and you each keep your own stars and done marks.`}
            action={
              <Button variant="primary" icon={Plus} onClick={() => setModal({})}>
                Add your first resource
              </Button>
            }
          />
          <StarterPicks picks={remainingPicks} onAdd={addStarter} />
        </Card>
      ) : (
        <>
          <LibraryStats resources={resources} uid={uid} partner={partner} meta={meta} />

          <div className="card tight res-toolbar">
            <div className="res-toolbar-top">
              <div className="res-search">
                <Input
                  ref={searchRef}
                  icon={Search}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setQuery("");
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder="Search titles, links, notes…"
                  aria-label="Search resources"
                  suffix={
                    query ? (
                      <IconButton icon={X} label="Clear search" size="sm" onClick={() => setQuery("")} />
                    ) : (
                      <span className="kbd res-kbd">/</span>
                    )
                  }
                />
              </div>
              {byOptions && <Segmented value={by} onChange={setBy} options={byOptions} />}
              <Segmented
                value={sort}
                onChange={setSort}
                options={[
                  { value: "new", label: "Newest", icon: Clock },
                  { value: "az", label: "A–Z", icon: ArrowDownAZ },
                ]}
              />
            </div>
            <div className="res-chips" role="group" aria-label="Filter by category">
              <Chip active={cat === "All"} count={counts.All || 0} onClick={() => setCat("All")}>
                All
              </Chip>
              {RESOURCE_CATEGORIES.map((c) => (
                <Chip key={c.id} active={cat === c.id} count={counts[c.id] || 0} onClick={() => setCat(cat === c.id ? "All" : c.id)}>
                  <span className="res-chip-dot" style={{ "--c": c.color }} />
                  {c.id}
                </Chip>
              ))}
              <span className="res-chip-sep" aria-hidden="true" />
              <Chip active={starredOnly} count={starredCount} onClick={() => setStarredOnly((s) => !s)} aria-pressed={starredOnly}>
                <Star size={13} className="res-chip-star" />
                Starred
              </Chip>
            </div>
          </div>

          {list.length === 0 ? (
            <Card>
              <EmptyState
                icon={starredOnly ? Star : Search}
                title={starredOnly && !q && cat === "All" ? "No starred resources yet" : "No matches"}
                text={
                  starredOnly && !q && cat === "All"
                    ? "Tap the star on any resource to pin your favourites here."
                    : "Nothing fits these filters. Try a different search or category."
                }
                action={
                  filtersActive && (
                    <Button size="sm" icon={X} onClick={clearFilters}>
                      Clear filters
                    </Button>
                  )
                }
              />
            </Card>
          ) : (
            <>
              <div className="res-count xs faint">
                Showing {list.length} of {resources.length}
                {filtersActive && (
                  <button type="button" className="res-clear" onClick={clearFilters}>
                    Clear filters
                  </button>
                )}
              </div>
              <div className="res-grid">
                {list.map((r) => {
                  const mine = r.uid === uid;
                  const ownerIsPartner = !!partner && r.uid === partner.uid;
                  return (
                    <ResourceCard
                      key={`${r.uid}-${r.id}`}
                      r={r}
                      flags={flagsOf(r.id)}
                      mine={mine}
                      owner={mine ? me : ownerIsPartner ? partner : null}
                      ownerIsPartner={ownerIsPartner}
                      onStar={() => toggleFlag(r, "star")}
                      onDone={() => toggleFlag(r, "done")}
                      onEdit={() => setModal({ resource: r })}
                      onDelete={() => remove(r)}
                    />
                  );
                })}
              </div>
            </>
          )}

          {resources.length < 4 && remainingPicks.length > 0 && !filtersActive && (
            <Card flat className="mt-16">
              <StarterPicks picks={remainingPicks} onAdd={addStarter} compact />
            </Card>
          )}
        </>
      )}

      {modal && (
        <ResourceModal
          key={modal.resource?.id || "new"}
          initial={modal.resource}
          existing={resources}
          partnerName={partner?.name}
          onClose={() => setModal(null)}
          onSave={handleSave}
        />
      )}
    </div>
  );
}
