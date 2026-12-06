// Toasts + confirm dialogs + theme, available everywhere (even on auth pages).
/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { Modal, Button } from "../components/ui";

const ToastCtx = createContext(null);
const ConfirmCtx = createContext(null);
const ThemeCtx = createContext(null);

/* ------------------------------------------------------------------ toasts */
let toastSeq = 0;

function ToastStack({ toasts, dismiss }) {
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone || ""}`} role="status">
          {t.emoji && <div className="toast-emoji">{t.emoji}</div>}
          <div className="grow">
            {t.title && <div className="toast-title">{t.title}</div>}
            {t.description && <div className="toast-desc">{t.description}</div>}
          </div>
          <button className="icon-btn sm" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
            <X />
          </button>
        </div>
      ))}
    </div>
  );
}

/* ----------------------------------------------------------------- provider */
export function FeedbackProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef({});

  const dismiss = useCallback((id) => {
    setToasts((ts) => ts.filter((t) => t.id !== id));
    clearTimeout(timers.current[id]);
  }, []);

  /** toast({ title, description, tone: "success"|"danger"|"warn"|"partner"|"you", emoji, duration }) */
  const toast = useCallback(
    (opts) => {
      const t = typeof opts === "string" ? { title: opts } : opts;
      const id = ++toastSeq;
      setToasts((ts) => [...ts.slice(-3), { ...t, id }]);
      timers.current[id] = setTimeout(() => dismiss(id), t.duration || 4200);
      return id;
    },
    [dismiss]
  );

  /* confirm */
  const [dialog, setDialog] = useState(null);
  /** confirm({ title, body, confirmText, danger }) → Promise<boolean> */
  const confirm = useCallback(
    (opts) =>
      new Promise((resolve) => {
        setDialog({ ...opts, resolve });
      }),
    []
  );
  const close = (result) => {
    dialog?.resolve(result);
    setDialog(null);
  };

  /* theme */
  const [theme, setThemeState] = useState(() => document.documentElement.getAttribute("data-theme") || "dark");
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("sd_theme", theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "light" ? "#f5f6f9" : "#08090c");
  }, [theme]);
  const themeValue = useMemo(
    () => ({ theme, setTheme: setThemeState, toggleTheme: () => setThemeState((t) => (t === "dark" ? "light" : "dark")) }),
    [theme]
  );

  return (
    <ThemeCtx.Provider value={themeValue}>
      <ToastCtx.Provider value={toast}>
        <ConfirmCtx.Provider value={confirm}>
          {children}
          <ToastStack toasts={toasts} dismiss={dismiss} />
          <Modal
            open={!!dialog}
            onClose={() => close(false)}
            title={dialog?.title || "Are you sure?"}
            desc={dialog?.body}
            footer={
              <>
                <Button variant="ghost" onClick={() => close(false)}>
                  {dialog?.cancelText || "Cancel"}
                </Button>
                <Button variant={dialog?.danger ? "danger" : "primary"} onClick={() => close(true)} autoFocus>
                  {dialog?.confirmText || "Confirm"}
                </Button>
              </>
            }
          />
        </ConfirmCtx.Provider>
      </ToastCtx.Provider>
    </ThemeCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);
export const useConfirm = () => useContext(ConfirmCtx);
export const useTheme = () => useContext(ThemeCtx);
