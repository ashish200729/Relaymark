"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { RelayDot } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import { formatCount, formatNumber } from "@/lib/format";

interface RecoveryBarProps {
  selected: number;
  // How many events match the current filter, including ones not loaded yet.
  matching: number;
  // Set while events are being resent.
  progress?: { done: number; total: number };
  onSelectAll: () => void;
  onClear: () => void;
  onResend: () => void;
}

export function RecoveryBar({ selected, matching, progress, onSelectAll, onClear, onResend }: RecoveryBarProps) {
  const open = selected > 0 || progress !== undefined;

  // While the bar leaves, it keeps showing what it last said instead of "0 selected".
  const [last, setLast] = useState({ selected, progress });
  if (open && (last.selected !== selected || last.progress !== progress)) setLast({ selected, progress });
  const shown = open ? { selected, progress } : last;

  const view = "col-start-1 row-start-1 flex flex-wrap items-center gap-x-1 gap-y-2 transition duration-300 ease-out";

  return (
    <div
      aria-label="Resend events"
      className={cx(
        "sticky bottom-4 z-10 mx-auto w-full max-w-xl overflow-hidden rounded-[14px] bg-primary p-2 pl-4 text-sm text-primary-foreground shadow-float transition-[opacity,translate,scale,visibility]",
        open
          ? "duration-[460ms] ease-spring"
          : "pointer-events-none invisible translate-y-4 scale-[0.98] opacity-0 duration-200 ease-out",
      )}
      inert={!open}
      role="region"
    >
      <div className="grid">
        <div className={cx(view, shown.progress && "invisible -translate-y-2 opacity-0")} inert={Boolean(shown.progress)}>
          <p className="mr-auto font-medium tabular-nums" role="status">
            {formatNumber(shown.selected)} selected
          </p>
          {shown.selected < matching && (
            <Button onClick={onSelectAll} size="sm" variant="inverseGhost">
              Select all {formatNumber(matching)}
            </Button>
          )}
          <Button onClick={onClear} size="sm" variant="inverseGhost">
            Clear
          </Button>
          <Button
            className="mr-2 w-full sm:mr-0 sm:w-auto"
            icon="retry"
            onClick={onResend}
            size="sm"
            variant="inverse"
          >
            Resend {formatCount(shown.selected, "event")}
          </Button>
        </div>
        <div className={cx(view, !shown.progress && "invisible translate-y-2 opacity-0")}>
          {shown.progress && (
            <p className="flex items-center gap-2.5 font-medium tabular-nums" role="status">
              <RelayDot />
              Resent {formatNumber(shown.progress.done)} of {formatNumber(shown.progress.total)}
            </p>
          )}
        </div>
      </div>
      <span
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-primary-foreground transition-[scale] duration-300 ease-out"
        style={{ scale: `${shown.progress ? shown.progress.done / shown.progress.total : 0} 1` }}
      />
    </div>
  );
}
