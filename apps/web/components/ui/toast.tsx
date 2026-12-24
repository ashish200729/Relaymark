"use client";

import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { IconButton } from "./button";
import { DrawnCheck, Icon } from "./icon";

const VISIBLE_MS = 5_000;
const EXIT_MS = 260;
const MAX_VISIBLE = 3;

interface Toast {
  id: number;
  title: string;
  description?: string;
  // Something that did not work, so it gets no tick.
  isProblem?: boolean;
  leaving?: boolean;
}

type ShowToast = (toast: Pick<Toast, "title" | "description" | "isProblem">) => void;

const ToastContext = createContext<ShowToast | null>(null);

// For confirming that something finished, or that a switch went back to where it
// was. A problem the user must act on belongs in an Alert, which does not disappear.
export function useToast(): ShowToast {
  const show = use(ToastContext);
  if (!show) throw new Error("useToast needs a ToastProvider above it");
  return show;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [paused, setPaused] = useState(false);
  const nextId = useRef(0);
  const region = useRef<HTMLDivElement>(null);
  const staying = toasts.filter((toast) => !toast.leaving);
  const oldest = staying[0]?.id;
  const crowded = staying.length > MAX_VISIBLE;

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast)));
    setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), EXIT_MS);
  }, []);

  const show = useCallback<ShowToast>((toast) => {
    nextId.current += 1;
    const id = nextId.current;
    setToasts((current) => [...current, { ...toast, id }]);
  }, []);

  const newest = toasts.at(-1)?.id;
  useEffect(() => {
    const element = region.current;
    if (!element) return;
    // Reopening lifts the messages above a dialog, but replays their entrance,
    // so it happens only when there is a dialog to be above.
    if (newest === undefined || document.querySelector("dialog[open]")) element.hidePopover();
    if (newest !== undefined && !element.matches(":popover-open")) element.showPopover();
  }, [newest]);

  useEffect(() => {
    if (oldest === undefined || (paused && !crowded)) return;
    const timer = setTimeout(() => dismiss(oldest), crowded ? 0 : VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [oldest, paused, crowded, dismiss]);

  return (
    <ToastContext value={show}>
      {children}
      <div
        aria-label="Notifications"
        aria-live="polite"
        className="fixed inset-auto right-4 bottom-4 left-4 m-0 w-auto flex-col overflow-visible bg-transparent transition-[bottom] duration-300 ease-out open:flex sm:left-auto sm:w-90 [:root:has([data-bottom-bar])_&]:bottom-22"
        onBlur={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onPointerEnter={() => setPaused(true)}
        onPointerLeave={() => setPaused(false)}
        popover="manual"
        ref={region}
        role="region"
      >
        {toasts.map((toast) => (
          // The row closes its own height, so the messages above settle smoothly.
          <div
            className={cx(
              "grid transition-[grid-template-rows,opacity,translate] duration-[260ms] ease-out starting:translate-y-3 starting:opacity-0",
              toast.leaving ? "translate-y-1 grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]",
            )}
            inert={toast.leaving}
            key={toast.id}
          >
            <div className={cx("min-h-0", toast.leaving && "overflow-hidden")}>
              <div className="mt-2 flex items-start gap-2.5 rounded-xl bg-card py-3 pr-2 pl-3.5 text-foreground shadow-float">
                <span className="mt-0.5 shrink-0">
                  {toast.isProblem ? <Icon className="text-attention" name="alert" /> : <DrawnCheck drawn />}
                </span>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium wrap-anywhere">{toast.title}</p>
                  {toast.description && <p className="text-ui text-muted-foreground">{toast.description}</p>}
                </div>
                <IconButton
                  className="-my-1"
                  icon="close"
                  label="Dismiss"
                  onClick={() => {
                    setPaused(false);
                    dismiss(toast.id);
                  }}
                  size="sm"
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </ToastContext>
  );
}
