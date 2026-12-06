import { useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Swords,
  ListTodo,
  Timer,
  Code2,
  GraduationCap,
  Brain,
  CalendarDays,
  Library,
  Settings,
  Bell,
  Sun,
  Moon,
  Menu,
  PanelLeftClose,
  PanelLeft,
  Flame,
  Pause,
  Play,
  Coffee,
  LogOut,
  MoreHorizontal,
} from "lucide-react";
import { useTeam } from "../context/TeamContext";
import { useAuth } from "../context/AuthContext";
import { useFocus } from "../context/FocusContext";
import { useTheme } from "../context/FeedbackContext";
import { Avatar, IconButton, cx } from "./ui";
import { formatClock, timeAgo } from "../lib/dates";
import { isOnline, focusingNow } from "../lib/selectors";

const NAV = [
  {
    group: "Overview",
    items: [
      { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
      { to: "/battle", label: "Battle", icon: Swords, badge: "challenges" },
    ],
  },
  {
    group: "Study",
    items: [
      { to: "/tasks", label: "Daily Tasks", icon: ListTodo, badge: "tasks" },
      { to: "/focus", label: "Focus", icon: Timer },
      { to: "/dsa", label: "DSA Tracker", icon: Code2 },
      { to: "/gate", label: "GATE Tracker", icon: GraduationCap },
      { to: "/revision", label: "Revision", icon: Brain, badge: "cards" },
    ],
  },
  {
    group: "Plan",
    items: [
      { to: "/schedule", label: "Schedule", icon: CalendarDays },
      { to: "/resources", label: "Resources", icon: Library },
    ],
  },
];

const MOBILE_NAV = [
  { to: "/", label: "Home", icon: LayoutDashboard, end: true },
  { to: "/tasks", label: "Tasks", icon: ListTodo, badge: "tasks" },
  { to: "/focus", label: "Focus", icon: Timer },
  { to: "/battle", label: "Battle", icon: Swords, badge: "challenges" },
];

function presenceOf(status) {
  if (focusingNow(status)) return "focus";
  if (isOnline(status)) return "online";
  return null;
}

/* ------------------------------------------------------------ focus mini */
function FocusMini() {
  const f = useFocus();
  if (!f.isActive) return null;
  const isBreak = f.phase !== "focus";
  return (
    <Link to="/focus" className={cx("focus-mini", isBreak && "break", !f.running && "paused")} title="Open focus timer">
      {isBreak ? <Coffee size={18} /> : <Timer size={18} className="text-you" />}
      <div className="grow focus-mini-meta">
        <div className="xs muted">{isBreak ? "Break" : f.running ? "Focusing" : "Paused"}{f.label ? ` · ${f.label}` : ""}</div>
        <div className="focus-mini-time">{formatClock(f.remainingSec)}</div>
      </div>
      <span
        className="icon-btn sm focus-mini-meta"
        role="button"
        aria-label={f.running ? "Pause" : "Resume"}
        onClick={(e) => {
          e.preventDefault();
          f.running ? f.pause() : f.resume();
        }}
      >
        {f.running ? <Pause /> : <Play />}
      </span>
    </Link>
  );
}

/* --------------------------------------------------------------- sidebar */
function Sidebar({ collapsed, onToggle, onNavigate, badges }) {
  const { me, meSum } = useTeam();
  const { signOut } = useAuth();
  return (
    <aside className="sidebar" aria-label="Main navigation">
      <div className="sidebar-brand">
        <div className="brand-mark">
          <Swords />
        </div>
        <div className="brand-name">
          Study<span>Duel</span>
        </div>
      </div>
      <FocusMini />
      <nav className="sidebar-scroll">
        {NAV.map((g) => (
          <div className="nav-group" key={g.group}>
            <div className="nav-group-label">{g.group}</div>
            {g.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => cx("nav-item", isActive && "active")}
                onClick={onNavigate}
                title={collapsed ? item.label : undefined}
              >
                <item.icon />
                <span className="nav-label">{item.label}</span>
                {item.badge && badges[item.badge] > 0 && <span className="badge neutral">{badges[item.badge]}</span>}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="sidebar-footer">
        <NavLink to="/settings" className={({ isActive }) => cx("nav-item", isActive && "active")} onClick={onNavigate} title={collapsed ? "Settings" : undefined}>
          <Settings />
          <span className="nav-label">Settings</span>
        </NavLink>
        <div className="sidebar-user mt-8">
          <Avatar user={me} size="sm" />
          <div className="sidebar-user-meta">
            <div className="sidebar-user-name truncate">{me?.name}</div>
            <div className="sidebar-user-sub">
              🔥 {meSum?.streak.current || 0}-day streak
            </div>
          </div>
          <IconButton icon={LogOut} label="Log out" size="sm" className="sidebar-user-meta" onClick={signOut} />
        </div>
        <button className="nav-item hide-mobile mt-4" style={{ width: "100%" }} onClick={onToggle} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
          {collapsed ? <PanelLeft /> : <PanelLeftClose />}
          <span className="nav-label">Collapse</span>
        </button>
      </div>
    </aside>
  );
}

/* ----------------------------------------------------------- activity */
function ActivityPopover({ onClose }) {
  const { feed, taunts, me, partner, uid } = useTeam();
  const ref = useRef(null);
  useEffect(() => {
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && onClose();
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  const items = useMemo(() => {
    const t = taunts.map((x) => ({ id: "t" + x.id, uid: x.fromUid || (x.from === me?.name ? uid : partner?.uid), text: `“${x.msg}”`, time: x.time, taunt: true }));
    return [...feed.map((f) => ({ ...f, id: "f" + f.id })), ...t].sort((a, b) => b.time - a.time).slice(0, 40);
  }, [feed, taunts, me, partner, uid]);
  return (
    <div className="popover" ref={ref} role="dialog" aria-label="Activity">
      <div className="popover-header">
        <span>Activity</span>
        <Link to="/battle" className="xs text-you" onClick={onClose}>
          Open battle →
        </Link>
      </div>
      {items.length === 0 && <div className="empty small">Nothing yet — get studying!</div>}
      {items.map((it) => {
        const mine = it.uid === uid;
        const who = mine ? me : partner;
        return (
          <div className="feed-item" key={it.id}>
            <Avatar user={who} partner={!mine} size="xs" />
            <div className="grow">
              <span className="bold" style={{ color: mine ? "var(--you)" : "var(--partner)" }}>
                {mine ? "You" : who?.name || "Partner"}
              </span>{" "}
              <span className={it.taunt ? "" : "muted"}>{it.taunt ? `sent ${it.text}` : it.text}</span>
              <div className="xs faint">{timeAgo(it.time)}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- topbar */
function Topbar({ onMenu }) {
  const { me, partner, meSum, partnerSum, feed, taunts, uid, isDemo } = useTeam();
  const { theme, toggleTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [lastSeen, setLastSeen] = useState(() => Number(localStorage.getItem(`sd_activity_seen_${uid}`)) || 0);
  const unread =
    feed.filter((f) => f.uid !== uid && f.time > lastSeen).length +
    taunts.filter((t) => t.fromUid !== uid && t.from !== me?.name && t.time > lastSeen).length;
  const toggle = () => {
    if (!open) {
      const t = Date.now();
      setLastSeen(t);
      localStorage.setItem(`sd_activity_seen_${uid}`, String(t));
    }
    setOpen((o) => !o);
  };
  const myPts = meSum?.today.points || 0;
  const theirPts = partnerSum?.today.points || 0;
  const pStatus = partner?.status;
  const presence = presenceOf(pStatus);

  return (
    <header className="topbar">
      <IconButton icon={Menu} label="Open menu" className="only-mobile" onClick={onMenu} />
      <Link to="/battle" className="topbar-score" title="Today's duel points">
        <Avatar user={me} size="xs" />
        <span className="pts text-you">{myPts}</span>
        <span className="sep">VS</span>
        <span className="pts text-partner">{partner ? theirPts : "–"}</span>
        <Avatar user={partner || { name: "?" }} partner size="xs" />
      </Link>
      {partner && (
        <div className="row hide-mobile small muted" style={{ gap: 6 }}>
          <span className="avatar xs partner" style={{ width: 8, height: 8, minWidth: 8, border: "none", background: presence === "focus" ? "var(--warn)" : presence === "online" ? "var(--you)" : "var(--text-3)" }} />
          <span className="truncate" style={{ maxWidth: 260 }}>
            {presence === "focus"
              ? `${partner.name} is focusing${pStatus.label ? ` on ${pStatus.label}` : ""}`
              : presence === "online"
              ? `${partner.name} is online`
              : `${partner.name} was active ${timeAgo(pStatus?.lastSeen) || "a while ago"}`}
          </span>
        </div>
      )}
      <div className="topbar-spacer" />
      {isDemo && <span className="topbar-pill hide-mobile" style={{ color: "var(--partner)" }}>Demo</span>}
      <span className="topbar-pill streak" title="Current streak">
        <Flame size={15} className={meSum?.streak.activeToday ? "flame" : ""} />
        <span className="num">{meSum?.streak.current || 0}</span>
      </span>
      <div style={{ position: "relative" }}>
        <button className="icon-btn" aria-label="Activity" onClick={toggle} style={{ position: "relative" }}>
          <Bell />
          {unread > 0 && (
            <span className="badge" style={{ position: "absolute", top: -3, right: -5 }}>
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
        {open && <ActivityPopover onClose={() => setOpen(false)} />}
      </div>
      <IconButton icon={theme === "dark" ? Sun : Moon} label="Toggle theme" onClick={toggleTheme} />
    </header>
  );
}

function DemoBanner() {
  const { exitDemo } = useAuth();
  return (
    <div className="demo-banner">
      <span>👋 You're exploring the demo as <b>Rahul</b> vs <b>Aryan</b> — data stays in this browser and Aryan plays live.</span>
      <button onClick={exitDemo}>Exit demo</button>
    </div>
  );
}

/* ------------------------------------------------------------------ shell */
export default function AppShell({ children }) {
  const { meSum, challenges, uid, isDemo } = useTeam();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("sd_sidebar") === "collapsed");
  const [drawer, setDrawer] = useState(false);
  const location = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  const toggleCollapsed = () =>
    setCollapsed((c) => {
      localStorage.setItem("sd_sidebar", c ? "open" : "collapsed");
      return !c;
    });

  const badges = {
    tasks: meSum ? meSum.todayTasks.filter((t) => !t.done).length : 0,
    cards: meSum?.dueCards.length || 0,
    challenges: challenges.filter((c) => c.status === "pending" && c.to === uid).length,
  };

  return (
    <div className={cx("app", collapsed && "collapsed", drawer && "drawer-open")}>
      <Sidebar collapsed={collapsed} onToggle={toggleCollapsed} onNavigate={() => setDrawer(false)} badges={badges} />
      <div className="sidebar-backdrop" onClick={() => setDrawer(false)} />
      <div className="main">
        {isDemo && <DemoBanner />}
        <Topbar onMenu={() => setDrawer(true)} />
        <main>{children}</main>
      </div>
      <nav className="mobile-nav" aria-label="Quick navigation">
        {MOBILE_NAV.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cx(isActive && "active")}>
            <item.icon />
            {item.label}
            {item.badge && badges[item.badge] > 0 && <span className="badge">{badges[item.badge]}</span>}
          </NavLink>
        ))}
        <a href="#menu" onClick={(e) => (e.preventDefault(), setDrawer(true))}>
          <MoreHorizontal />
          More
        </a>
      </nav>
    </div>
  );
}
