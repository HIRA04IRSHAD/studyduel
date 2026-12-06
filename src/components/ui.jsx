// StudyDuel UI kit. Small, composable, styled by src/styles/components.css.
/* eslint-disable react-refresh/only-export-components */
import { useEffect, useId } from "react";
import { createPortal } from "react-dom";
import { Check, X, Info, AlertTriangle, CheckCircle2 } from "lucide-react";
import { tagColor } from "../lib/constants";
import { formatDay, todayKey } from "../lib/dates";

const cx = (...a) => a.filter(Boolean).join(" ");
export { cx };

/* ----------------------------------------------------------------- Button */
export function Button({ variant = "secondary", size, icon: Icon, iconRight: IconRight, block, loading, className, children, type = "button", ...props }) {
  return (
    <button
      type={type}
      className={cx("btn", `btn-${variant}`, size && `btn-${size}`, block && "btn-block", !children && "btn-icon", className)}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading ? <span className="spinner" style={{ width: 14, height: 14 }} /> : Icon && <Icon />}
      {children}
      {IconRight && <IconRight />}
    </button>
  );
}

export function IconButton({ icon: Icon, label, danger, size, className, ...props }) {
  return (
    <button type="button" className={cx("icon-btn", danger && "danger", size === "sm" && "sm", className)} aria-label={label} title={label} {...props}>
      <Icon />
    </button>
  );
}

/* ------------------------------------------------------------------- Card */
export function Card({ title, sub, icon: Icon, actions, className, children, tight, roomy, flat, glow, ...props }) {
  return (
    <section className={cx("card", tight && "tight", roomy && "roomy", flat && "flat", glow && `glow-${glow}`, className)} {...props}>
      {(title || actions) && (
        <header className="card-header">
          <div style={{ minWidth: 0 }}>
            {title && (
              <h3 className="card-title">
                {Icon && <Icon size={16} />}
                <span className="truncate">{title}</span>
              </h3>
            )}
            {sub && <p className="card-sub">{sub}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, sub, actions, children }) {
  return (
    <header className="page-header">
      <div style={{ minWidth: 0 }}>
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
        {children}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

/* ------------------------------------------------------------------ Forms */
export function Field({ label, hint, error, children, className }) {
  const id = useId();
  return (
    <label className={cx("field", className)} htmlFor={id}>
      {label && <span className="field-label">{label}</span>}
      {typeof children === "function" ? children(id) : children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

export function Input({ icon: Icon, suffix, size, className, invalid, ...props }) {
  const input = <input className={cx("input", size === "sm" && "input-sm", invalid && "invalid", className)} {...props} />;
  if (!Icon && !suffix) return input;
  return (
    <div className="input-wrap">
      {Icon && <Icon />}
      {input}
      {suffix && <div className="input-suffix">{suffix}</div>}
    </div>
  );
}

export function Textarea({ className, ...props }) {
  return <textarea className={cx("textarea", className)} {...props} />;
}

/** options: string[] | {value,label}[] */
export function Select({ options = [], size, className, ...props }) {
  return (
    <select className={cx("select", size === "sm" && "input-sm", className)} {...props}>
      {options.map((o) => {
        const opt = typeof o === "object" ? o : { value: o, label: o };
        return (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        );
      })}
    </select>
  );
}

export function Checkbox({ checked, onChange, color, round, readOnly, label, className }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={!!checked}
      aria-label={label}
      className={cx("check", checked && "on", round && "round", readOnly && "readonly", className)}
      style={color ? { "--c": color } : undefined}
      onClick={readOnly ? undefined : (e) => onChange?.(!checked, e)}
      tabIndex={readOnly ? -1 : 0}
    >
      <Check />
    </button>
  );
}

export function Switch({ checked, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={!!checked} aria-label={label} className={cx("switch", checked && "on")} onClick={() => onChange?.(!checked)} />
  );
}

/** options: [{ value, label, icon }] */
export function Segmented({ value, onChange, options, full, className }) {
  return (
    <div className={cx("segmented", full && "full", className)} role="tablist">
      {options.map((o) => {
        const Icon = o.icon;
        return (
          <button key={o.value} type="button" role="tab" aria-selected={value === o.value} className={cx(value === o.value && "active")} onClick={() => onChange(o.value)}>
            {Icon && <Icon size={14} />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Tabs({ value, onChange, options, className }) {
  return (
    <div className={cx("tabs", className)} role="tablist">
      {options.map((o) => {
        const Icon = o.icon;
        return (
          <button key={o.value} type="button" role="tab" aria-selected={value === o.value} className={cx(value === o.value && "active")} onClick={() => onChange(o.value)}>
            {Icon && <Icon size={15} />}
            {o.label}
            {o.count != null && <span className="badge neutral">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ----------------------------------------------------------- Tags & chips */
export function Tag({ tag, color, children, dot, solid, className, ...props }) {
  const c = color || (tag ? tagColor(tag) : undefined);
  return (
    <span className={cx("tag", solid && "solid", className)} style={c ? { "--c": c } : undefined} {...props}>
      {dot && <span className="dot" />}
      {children ?? tag}
    </span>
  );
}

export function Chip({ active, children, count, ...props }) {
  return (
    <button type="button" className={cx("chip", active && "active")} {...props}>
      {children}
      {count != null && <span className="count">{count}</span>}
    </button>
  );
}

/* -------------------------------------------------------------- Progress */
export function ProgressBar({ value = 0, color, partner, thin, thick, className, style }) {
  const pct = Math.max(0, Math.min(1, value || 0)) * 100;
  return (
    <div className={cx("progress", partner && "partner", thin && "thin", thick && "thick", className)} style={{ ...(color ? { "--c": color } : null), ...style }}>
      <div className="progress-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Split bar showing share of me vs partner. */
export function DualBar({ me = 0, partner = 0, className }) {
  const total = me + partner;
  const mp = total ? (me / total) * 100 : 50;
  return (
    <div className={cx("dual", className)} role="img" aria-label={`You ${me}, partner ${partner}`}>
      <div className="me" style={{ width: `${mp}%`, opacity: total ? 1 : 0.25 }} />
      <div className="them" style={{ width: `${100 - mp}%`, opacity: total ? 1 : 0.25 }} />
    </div>
  );
}

export function Ring({ value = 0, size = 88, stroke = 8, color = "var(--you)", track, children, className }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value || 0));
  return (
    <div className={cx("ring", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} style={track ? { stroke: track } : undefined} />
        <circle
          className="ring-fill"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
        />
      </svg>
      {children && <div className="ring-label">{children}</div>}
    </div>
  );
}

/* ---------------------------------------------------------------- Avatar */
export function initials(name = "") {
  const parts = String(name).trim().split(/[\s_]+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts[1]?.[0] || parts[0][1] || "")).toUpperCase();
}

/** user = model from useTeam() (needs name/emoji). presence: "online" | "focus" | null */
export function Avatar({ user, partner, size, presence, className, title }) {
  const emoji = user?.emoji;
  return (
    <span className={cx("avatar", partner && "partner", size, emoji && "emoji", className)} title={title || user?.name}>
      {emoji || initials(user?.name)}
      {presence !== undefined && <span className={cx("presence", presence)} />}
    </span>
  );
}

/* ------------------------------------------------------------------ Stat */
export function Stat({ label, icon: Icon, value, unit, sub, tone, className, children }) {
  return (
    <div className={cx("card tight", className)}>
      <div className="stat-label">
        {Icon && <Icon />}
        {label}
      </div>
      <div className="stat-value" style={tone ? { color: tone } : undefined}>
        {value}
        {unit && <small>{unit}</small>}
      </div>
      {sub && <div className="stat-sub">{sub}</div>}
      {children}
    </div>
  );
}

/* ----------------------------------------------------------------- Empty */
export function EmptyState({ icon: Icon, emoji, title, text, action, compact }) {
  return (
    <div className="empty" style={compact ? { padding: "16px 8px" } : undefined}>
      {(Icon || emoji) && <div className="empty-icon">{emoji || <Icon size={20} />}</div>}
      {title && <div className="empty-title">{title}</div>}
      {text && <div className="empty-text">{text}</div>}
      {action && <div className="mt-8">{action}</div>}
    </div>
  );
}

export function Callout({ tone = "info", icon, children, className }) {
  const Icon = icon || (tone === "danger" || tone === "warn" ? AlertTriangle : tone === "success" ? CheckCircle2 : Info);
  return (
    <div className={cx("callout", tone, className)}>
      <Icon />
      <div>{children}</div>
    </div>
  );
}

export function Spinner({ size = 18 }) {
  return <span className="spinner" style={{ width: size, height: size }} />;
}

export function Skeleton({ w = "100%", h = 14, r, style }) {
  return <div className="skeleton" style={{ width: w, height: h, borderRadius: r, ...style }} />;
}

export function Legend({ items }) {
  return (
    <div className="legend">
      {items.map((i) => (
        <span key={i.label}>
          <i style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Modal */
export function Modal({ open, onClose, title, desc, children, footer, wide }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={cx("modal", wide && "wide")} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined}>
        <div className="modal-header">
          <div>
            {title && <h2 className="modal-title">{title}</h2>}
            {desc && <p className="modal-desc">{desc}</p>}
          </div>
          <IconButton icon={X} label="Close" onClick={onClose} />
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

/* ---------------------------------------------------------------- Charts */
function heatLevel(points, max) {
  if (!points) return 0;
  const r = points / Math.max(max, 1);
  if (r > 0.75) return 4;
  if (r > 0.5) return 3;
  if (r > 0.25) return 2;
  return 1;
}

/** days = heatmapDays(stats, weeks) from lib/selectors */
export function Heatmap({ days, partner, className }) {
  const max = Math.max(...days.map((d) => d.points), 1);
  const today = todayKey();
  return (
    <div className={cx("heatmap", partner && "partner", className)}>
      {days.map((d) => (
        <div
          key={d.day}
          className={cx("cell", !d.future && `l${heatLevel(d.points, max)}`, d.future && "future", d.day === today && "today")}
          title={d.future ? "" : `${formatDay(d.day)} · ${d.points} pts`}
        />
      ))}
    </div>
  );
}

/** cols = [{ key, label, me, partner, isToday }] — grouped bars, auto-scaled. */
export function DuelBars({ cols, height = 160, showPartner = true, format = (v) => v }) {
  const max = Math.max(1, ...cols.flatMap((c) => [c.me || 0, showPartner ? c.partner || 0 : 0]));
  return (
    <div className="bars" style={{ height }}>
      {cols.map((c) => (
        <div className="col" key={c.key}>
          <div className="pair">
            <div className={cx("bar", !c.me && "empty")} style={{ height: `${((c.me || 0) / max) * 100}%` }} title={`You: ${format(c.me || 0)}`} />
            {showPartner && <div className={cx("bar partner", !c.partner && "empty")} style={{ height: `${((c.partner || 0) / max) * 100}%` }} title={`Partner: ${format(c.partner || 0)}`} />}
          </div>
          <div className={cx("x", c.isToday && "today")}>{c.label}</div>
        </div>
      ))}
    </div>
  );
}
