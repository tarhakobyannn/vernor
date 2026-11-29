"use client";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import type { ActionResult } from "@/app/actions";
import { useI18n } from "@/i18n/client";
import { Icon, type IconName } from "../icons";

// ─── toasts ─────────────────────────────────────────────────────────────────
type Toast = { id: number; text: string; kind: "ok" | "error" };
const ToastCtx = createContext<(text: string, kind?: "ok" | "error") => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((text: string, kind: "ok" | "error" = "ok") => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ id: Date.now(), text, kind });
    timer.current = setTimeout(() => setToast(null), kind === "error" ? 5500 : 3200);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div aria-live="polite" role="status">
        {toast && (
          <div key={toast.id} className={`toast ${toast.kind === "error" ? "toast-err" : ""}`} role={toast.kind === "error" ? "alert" : undefined}>
            {toast.text}
          </div>
        )}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ─── action runner ──────────────────────────────────────────────────────────
export function useAction() {
  const router = useRouter();
  const toast = useToast();
  const { err, locale } = useI18n();
  const [pending, start] = useTransition();
  const call = useCallback(
    <T,>(fn: () => Promise<ActionResult<T>>, opts: { success?: string | ((d: T) => string); onOk?: (d: T) => void; refresh?: boolean } = {}) =>
      new Promise<ActionResult<T>>((resolve) =>
        start(async () => {
          let r: ActionResult<T>;
          try {
            r = await fn();
          } catch {
            r = { ok: false, code: "UNKNOWN" };
          }
          if (r.ok) {
            const msg = typeof opts.success === "function" ? opts.success(r.data) : opts.success;
            if (msg) toast(msg);
            opts.onOk?.(r.data);
            if (opts.refresh !== false) router.refresh();
          } else if (r.code === "LOGIN_REQUIRED") {
            router.push(`/${locale}/login?next=${encodeURIComponent(location.pathname)}`);
          } else {
            toast(err(r.code), "error");
          }
          resolve(r);
        }),
      ),
    [router, toast, err, locale],
  );
  return { call, pending };
}

// ─── confirmation sheet before irreversible steps ───────────────────────────
export interface ConfirmSpec {
  title: string;
  warn: string;
  ok: string;
  rows?: [string, string][];
}

export function ConfirmSheet({ spec, onOk, onClose, pending }: { spec: ConfirmSpec; onOk: () => void; onClose: () => void; pending: boolean }) {
  const { t } = useI18n();
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="cf-title">
        <div className="flex items-start justify-between gap-3">
          <h2 id="cf-title" className="h2 !text-[18px]">
            {spec.title}
          </h2>
          <button type="button" onClick={onClose} aria-label={t("common.close")} className="grid h-11 w-11 flex-none place-items-center rounded-xl border border-line">
            <Icon name="x" />
          </button>
        </div>
        {spec.rows && spec.rows.length > 0 && (
          <ul className="flex flex-col gap-2 rounded-xl bg-surface-2 p-3.5">
            {spec.rows.map(([k, v]) => (
              <li key={k} className="flex justify-between gap-3 text-[14px]">
                <span className="text-muted">{k}</span>
                <b className="num text-right">{v}</b>
              </li>
            ))}
          </ul>
        )}
        <div className="banner banner-warn">
          <Icon name="alert" />
          <div>{spec.warn}</div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t("confirm.back")}
          </button>
          <button type="button" ref={okRef} className="btn btn-cta" onClick={onOk} disabled={pending} aria-busy={pending}>
            {spec.ok}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * One button = one server action. Optional confirmation sheet first; toast + refresh after.
 * `action` is a bound server action passed from a server component.
 */
export function ActionButton({
  action,
  label,
  className = "btn btn-pri",
  icon,
  confirm,
  success,
  disabledReason,
}: {
  action: () => Promise<ActionResult<unknown>>;
  label: string;
  className?: string;
  icon?: IconName;
  confirm?: ConfirmSpec;
  success?: string;
  disabledReason?: string;
}) {
  const { call, pending } = useAction();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const go = () => call(action, { success, onOk: () => setOpen(false) });
  return (
    <>
      <button
        type="button"
        className={className}
        aria-disabled={disabledReason ? true : undefined}
        disabled={pending}
        aria-busy={pending}
        onClick={() => (disabledReason ? toast(disabledReason, "error") : confirm ? setOpen(true) : go())}
      >
        {icon && <Icon name={icon} size={18} />}
        {label}
      </button>
      {open && confirm && <ConfirmSheet spec={confirm} pending={pending} onClose={() => setOpen(false)} onOk={go} />}
    </>
  );
}
