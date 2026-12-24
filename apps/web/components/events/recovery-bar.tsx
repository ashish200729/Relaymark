"use client";

import type { Replay } from "@relaymark/shared";
import { useState, type ReactNode } from "react";
import { IconButton } from "@/components/ui/button";
import { Icon, RelayDot } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import { formatNumber } from "@/lib/format";
import { NextTries } from "./next-tries";

// The bottom of the page, whatever scrolls behind it.
export const barPlace = "pointer-events-none fixed inset-x-4 bottom-4 z-20 lg:absolute";

// How far a replay is. What failed again is not hidden behind the good news.
export function describeReplay({ total, waiting, delivered, retrying, needsYou, ...tries }: Replay): ReactNode {
  const failed = retrying + needsYou;
  if (delivered === total) return total === 1 ? "It arrived" : `All ${formatNumber(total)} arrived`;
  if (total === 1 && waiting > 0) return "On its way";
  const soFar =
    total === 1
      ? "It failed again"
      : failed === total
        ? `All ${formatNumber(total)} failed again`
        : `${formatNumber(delivered)} of ${formatNumber(total)} arrived${failed > 0 ? `, ${formatNumber(failed)} failed again` : ""}`;
  if (waiting > 0 || failed === 0) return soFar;
  if (needsYou === 0) {
    return (
      <>
        {soFar}. <NextTries {...tries} />
      </>
    );
  }
  return `${soFar}. ${total === 1 ? "It" : formatNumber(needsYou)} ${needsYou === 1 ? "needs" : "need"} you.`;
}

interface RecoveryBarProps {
  // What is selected, and what can be done with it. It goes before the progress.
  selection?: { label: string; actions: ReactNode };
  replay?: Replay;
  onDismiss: () => void;
}

export function RecoveryBar({ selection, replay, onDismiss }: RecoveryBarProps) {
  const open = selection !== undefined || replay !== undefined;

  // While the bar leaves, it keeps showing what it last said.
  const [last, setLast] = useState({ selection, replay });
  if (open && (last.selection !== selection || last.replay !== replay)) setLast({ selection, replay });
  const shown = open ? { selection, replay } : last;
  const isReplay = shown.selection === undefined;

  const view = "col-start-1 row-start-1 flex min-h-7 flex-wrap items-center gap-x-1 gap-y-2 transition duration-300 ease-out";

  return (
    <div
      aria-label="Resend events"
      data-bottom-bar={open || undefined}
      className={cx(
        "relative mx-auto w-full max-w-xl overflow-hidden rounded-[14px] bg-primary p-2 pl-4 text-sm text-primary-foreground shadow-float transition-[opacity,translate,scale,visibility]",
        open
          ? "pointer-events-auto duration-[460ms] ease-spring"
          : "invisible translate-y-4 scale-[0.98] opacity-0 duration-200 ease-out",
      )}
      inert={!open}
      role="region"
    >
      <div className="grid">
        <div className={cx(view, isReplay && "invisible -translate-y-2 opacity-0")} inert={isReplay}>
          <p className="mr-auto font-medium tabular-nums" role="status">
            {shown.selection?.label}
          </p>
          {shown.selection?.actions}
        </div>
        <div className={cx(view, "flex-nowrap", !isReplay && "invisible translate-y-2 opacity-0")} inert={!isReplay}>
          {shown.replay && (
            <>
              <span className="mr-1.5 shrink-0">
                {shown.replay.waiting > 0 ? (
                  <RelayDot />
                ) : (
                  <Icon name={shown.replay.delivered === shown.replay.total ? "check" : shown.replay.needsYou > 0 ? "alert" : "retry"} />
                )}
              </span>
              <p className="mr-auto min-w-0 font-medium text-pretty tabular-nums" role="status">
                {describeReplay(shown.replay)}
              </p>
              <IconButton icon="close" label="Hide" onClick={onDismiss} size="sm" variant="inverseGhost" />
            </>
          )}
        </div>
      </div>
      <span
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-primary-foreground transition-[scale] duration-300 ease-out"
        style={{ scale: `${isReplay && shown.replay ? shown.replay.delivered / shown.replay.total : 0} 1` }}
      />
    </div>
  );
}
