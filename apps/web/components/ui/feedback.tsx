import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import { formatNumber } from "@/lib/format";
import { Button } from "./button";
import { Icon, type IconName } from "./icon";

const tones = {
  attention: { surface: "bg-attention-surface", mark: "bg-attention text-attention-foreground", icon: "bang" },
  waiting: { surface: "bg-waiting-surface", mark: "text-waiting", icon: "retry" },
  neutral: { surface: "bg-muted", mark: "text-soft-foreground", icon: "check" },
} satisfies Record<string, { surface: string; mark: string; icon: IconName }>;

interface AlertProps {
  tone: keyof typeof tones;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}

export function Alert({ tone, title, children, action }: AlertProps) {
  const { surface, mark, icon } = tones[tone];
  return (
    <div
      className={cx("flex flex-col gap-4 rounded-xl p-4 sm:flex-row sm:items-center", surface)}
      role={tone === "attention" ? "alert" : "status"}
    >
      <div className="flex min-w-0 flex-1 gap-3">
        <span className={cx("flex size-5 shrink-0 items-center justify-center rounded-full", mark)}>
          <Icon name={icon} size={14} />
        </span>
        <div className="min-w-0 text-sm">
          <p className="font-medium">{title}</p>
          {children && <div className="mt-0.5 text-soft-foreground">{children}</div>}
        </div>
      </div>
      {action && <div className="flex shrink-0 gap-2 pl-8 sm:pl-0">{action}</div>}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}

// The picture is a delivery line with nothing on it yet.
export function EmptyState({ title, children, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <svg aria-hidden="true" className="text-control" fill="none" height="24" viewBox="0 0 120 24" width="120">
        <circle cx="12" cy="12" r="5.25" stroke="currentColor" strokeWidth="1.5" />
        <path d="M24 12h72" stroke="currentColor" strokeDasharray="2 6" strokeLinecap="round" strokeWidth="1.5" />
        <circle cx="108" cy="12" r="5.25" stroke="currentColor" strokeDasharray="2 3" strokeWidth="1.5" />
      </svg>
      <h3 className="mt-5 text-base font-medium">{title}</h3>
      {children && <div className="mt-1 max-w-[44ch] text-sm text-pretty text-muted-foreground">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function RowsSkeleton({ rows = 5, label }: { rows?: number; label: string }) {
  return (
    <div aria-label={label} className="overflow-hidden rounded-xl border bg-card" role="status">
      {Array.from({ length: rows }, (_, index) => (
        <div className="flex h-15 animate-pulse items-center gap-4 border-t px-4 first:border-t-0" key={index}>
          <div className="flex flex-1 flex-col gap-2">
            <div className="h-3 rounded bg-muted" style={{ width: `${[46, 32, 58, 38, 50][index % 5]}%` }} />
            <div className="h-2.5 w-20 rounded bg-muted" />
          </div>
          <div className="h-5 w-20 rounded-md bg-muted" />
        </div>
      ))}
    </div>
  );
}

interface LoadMoreProps {
  shown: number;
  total: number;
  noun: string;
  busy?: boolean;
  onLoadMore: () => void;
}

export function LoadMore({ shown, total, noun, busy = false, onLoadMore }: LoadMoreProps) {
  return (
    <div className="flex items-center justify-between gap-4 text-ui text-muted-foreground">
      <p aria-live="polite" className="tabular-nums">
        Showing {formatNumber(shown)} of {formatNumber(total)} {noun}
      </p>
      {shown < total && (
        <Button onClick={onLoadMore} busyLabel="Loading…" size="sm" state={busy ? "busy" : "idle"}>
          Load more
        </Button>
      )}
    </div>
  );
}
