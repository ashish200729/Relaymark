"use client";

import type { IncidentDetails } from "@relaymark/shared";
import { useState, type PointerEvent, type ReactNode } from "react";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { formatCount, formatDuration, formatNumber } from "@/lib/format";
import { getMissing } from "./words";

type Progress = IncidentDetails["progress"];

// Shorter than this, the minutes at both ends could be the same.
const SHOWS_SECONDS_MS = 10 * 60_000;

// A line that stays level until the next change, because nothing happens in between.
const drawSteps = (points: { x: number; y: number }[]) =>
  points.map(({ x, y }, index) => (index === 0 ? `M${x} ${y}` : `H${x}V${y}`)).join("");

const drawBack = (points: { x: number; y: number }[]) =>
  points
    .toReversed()
    .map(({ x, y }, index) => (index === 0 ? `L${x} ${y}` : `V${y}H${x}`))
    .join("");

function describeLine(progress: Progress, affected: number, recovered: number): string {
  const startsAt = Date.parse(progress[0]?.at ?? "");
  const after = (at: string | undefined) => formatDuration(Date.parse(at ?? "") - startsAt);
  const half = progress.find((point) => point.recovered * 2 >= affected);
  return [
    `Events that failed and events that arrived since, over ${after(progress.at(-1)?.at)}.`,
    half && `Half of them had arrived after ${after(half.at)}.`,
    `At the end, ${formatNumber(affected)} had failed and ${formatNumber(recovered)} of them had arrived.`,
  ]
    .filter(Boolean)
    .join(" ");
}

function Key({ mark, children }: { mark: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <span aria-hidden="true" className={cx("w-3 shrink-0", mark)} />
      {children}
    </li>
  );
}

// How many events failed, and how many of those came back, over time. The space
// between the two lines is what is still missing.
function RecoveryLine({ progress, acceptedAt, waiting, needsYou }: Pick<IncidentDetails, "progress" | "acceptedAt" | "waiting" | "needsYou">) {
  const [pointed, setPointed] = useState<number>();
  const [first, last] = [progress[0], progress.at(-1)];
  if (!first || !last) return null;

  const start = Date.parse(first.at);
  const length = Date.parse(last.at) - start;
  const place = (at: string) => ((Date.parse(at) - start) / length) * 100;
  const getPoints = (line: "affected" | "recovered") =>
    progress.map((point) => ({ x: place(point.at), y: 100 - (point[line] / last.affected) * 100 }));
  const failed = getPoints("affected");
  const arrived = getPoints("recovered");
  const isShort = length >= SHOWS_SECONDS_MS;
  const shown = pointed === undefined ? undefined : progress.findLast(({ at }) => place(at) <= pointed);

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    setPointed(Math.min(100, Math.max(0, ((event.clientX - left) / width) * 100)));
  }

  return (
    <div className="border-t px-4 pt-5 pb-5 sm:px-6">
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <Key mark="h-0.5 bg-foreground">Failed</Key>
        <Key mark="h-2 rounded-xs bg-control/45">Arrived</Key>
        <Key mark="h-2 rounded-xs border border-border-strong bg-muted">Missing</Key>
        {acceptedAt && (
          <Key mark="h-3 w-0! border-l border-dashed border-foreground">
            <span>
              Accepted events again, <Time iso={acceptedAt} isShort={isShort} near={first.at} />
            </span>
          </Key>
        )}
      </ul>
      <div
        aria-label={describeLine(progress, last.affected, last.recovered)}
        className="relative mt-6 h-36 touch-pan-y border-b sm:h-44"
        onPointerLeave={() => setPointed(undefined)}
        onPointerMove={handlePointerMove}
        role="img"
      >
        <svg aria-hidden="true" className="absolute inset-0 size-full overflow-visible" fill="none" preserveAspectRatio="none" viewBox="0 0 100 100">
          <path
            className="fill-muted"
            d={`${drawSteps(failed)}${drawBack(arrived)}Z`}
          />
          <path className="fill-control/45" d={`${drawSteps(arrived)}V100H0Z`} />
          <path className="stroke-control" d={drawSteps(arrived)} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          <path className="stroke-foreground" d={drawSteps(failed)} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          {acceptedAt && (
            <path
              className="stroke-foreground"
              d={`M${place(acceptedAt)} -6V100`}
              strokeDasharray="3 3"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {pointed !== undefined && <path className="stroke-control" d={`M${pointed} 0V100`} vectorEffect="non-scaling-stroke" />}
        </svg>
        {/* Only what is missing now has a colour. The rest of the space is history. */}
        <div aria-hidden="true" className="absolute inset-y-0 right-0 w-1">
          {waiting > 0 && <span className="block min-h-1 bg-waiting" style={{ height: `${(waiting / last.affected) * 100}%` }} />}
          {needsYou > 0 && <span className="block min-h-1 bg-attention" style={{ height: `${(needsYou / last.affected) * 100}%` }} />}
        </div>
        {shown && pointed !== undefined && (
          <div
            className="pointer-events-none absolute bottom-full z-10 mb-2 w-44 -translate-x-1/2 rounded-xl bg-card p-3 text-xs shadow-float"
            style={{ left: `clamp(5.5rem, ${pointed}%, calc(100% - 5.5rem))` }}
          >
            <p className="font-medium">
              <Time iso={new Date(start + (pointed / 100) * length).toISOString()} isShort={isShort} near={first.at} />
            </p>
            <dl className="mt-1.5 grid grid-cols-[1fr_auto] gap-y-1 text-soft-foreground tabular-nums [&_dd]:text-right">
              <dt>Failed</dt>
              <dd>{formatNumber(shown.affected)}</dd>
              <dt>Arrived</dt>
              <dd>{formatNumber(shown.recovered)}</dd>
              <dt>Missing</dt>
              <dd>{formatNumber(shown.affected - shown.recovered)}</dd>
            </dl>
          </div>
        )}
      </div>
      <p aria-hidden="true" className="mt-2 flex justify-between text-xs text-muted-foreground">
        <Time iso={first.at} isShort={isShort} withDate="if-not-today" />
        <Time iso={last.at} isShort={isShort} near={first.at} />
      </p>
    </div>
  );
}

function Figure({ label, value, note, className }: { label: string; value: number; note?: string; className?: string }) {
  return (
    <div className="flex flex-col justify-between border-t px-4 py-4 first:col-span-2 first:border-t-0 even:border-r sm:px-6 md:border-t-0 md:border-r md:first:col-span-1 md:last:border-r-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
        <span className={cx("text-2xl font-medium tracking-[-0.02em]", value > 0 && className)}>{formatNumber(value)}</span>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </dd>
    </div>
  );
}

// What failed, what came back by itself or because of someone, and what did not.
export function Recovery({ incident }: { incident: IncidentDetails }) {
  const { status, affected, recoveredAutomatically, recoveredManually, waiting, needsYou, customers, progress } = incident;
  // Not every event says who it is about.
  const about = customers > 0 ? `from ${formatCount(customers, "customer")}` : undefined;
  return (
    <section aria-label="Recovery" className="mt-9 rounded-2xl border">
      <dl className="grid grid-cols-2 md:grid-cols-5">
        <Figure label={affected === 1 ? "Event affected" : "Events affected"} note={about} value={affected} />
        <Figure label="Recovered automatically" value={recoveredAutomatically} />
        <Figure label="Recovered by resending" value={recoveredManually} />
        <Figure className="text-waiting" label="Retrying" value={waiting} />
        {status === "closed" ? (
          <Figure label="Never arrived" value={getMissing(incident)} />
        ) : (
          <Figure className="text-attention" label="Needs you" value={needsYou} />
        )}
      </dl>
      {/* Until something comes back it would be a full box, which only repeats the
          number. And one event is a dot, not a line. */}
      {affected > 1 && progress.length > 1 && affected > getMissing(incident) && <RecoveryLine {...incident} />}
    </section>
  );
}
