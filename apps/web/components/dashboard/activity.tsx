"use client";

import { COLUMN_MS, DAY_COLUMNS, OUTCOMES, type Day, type Outcome, type OutcomeCounts } from "@relaymark/shared";
import Link from "next/link";
import { useState, type PointerEvent } from "react";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { formatCount, formatNumber } from "@/lib/format";

const LABELS_EVERY = 12;

const outcomes: Record<Outcome, { label: string; href: string; bar: string }> = {
  first: { label: "Arrived first time", href: "?status=delivered", bar: "bg-control/35" },
  later: { label: "Arrived on retry", href: "?status=delivered", bar: "bg-control" },
  trying: { label: "On the way", href: "?status=waiting", bar: "bg-waiting" },
  "needs-you": { label: "Needs you", href: "?status=needs-you", bar: "bg-attention" },
  "not-sent": { label: "Not sent", href: "?status=not-sent", bar: "bg-border-strong" },
};

export const getStart = (day: Day) => new Date(Date.parse(day.endsAt) - DAY_COLUMNS * COLUMN_MS).toISOString();

export const getTotal = (counts: OutcomeCounts) => OUTCOMES.reduce((sum, outcome) => sum + counts[outcome], 0);

export const addUp = (columns: OutcomeCounts[]) =>
  Object.fromEntries(OUTCOMES.map((outcome) => [outcome, columns.reduce((sum, column) => sum + column[outcome], 0)])) as OutcomeCounts;

// The last day at a glance: what arrived, what had to be tried again, and what
// is still missing. An event counts once here, by its most urgent delivery.
export function Activity({ day }: { day: Day }) {
  const { columns } = day;
  const end = Date.parse(day.endsAt);
  const start = end - DAY_COLUMNS * COLUMN_MS;
  const total = addUp(columns);
  const highest = Math.max(1, ...columns.map(getTotal));
  // Most projects never see one of these, so it only takes up room when there is one.
  const order = OUTCOMES.filter((outcome) => outcome !== "not-sent" || total[outcome] > 0);
  const [pointed, setPointed] = useState<number>();
  const shown = pointed === undefined ? undefined : columns[pointed];

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    setPointed(Math.min(DAY_COLUMNS - 1, Math.max(0, Math.floor(((event.clientX - left) / width) * DAY_COLUMNS))));
  }

  return (
    <section aria-label="The last 24 hours" className="rounded-2xl border">
      <dl className="flex flex-wrap gap-x-6 gap-y-2 border-b px-4 py-3.5 text-ui sm:px-6 pointer-coarse:gap-y-0 pointer-coarse:py-0.5">
        {order.map((outcome) => (
          <Key {...outcomes[outcome]} key={outcome} value={total[outcome]} />
        ))}
      </dl>
      <div className="px-4 pt-7 pb-5 sm:px-6">
        <div
          aria-label={`Events every half hour. ${order.map((outcome) => `${outcomes[outcome].label}: ${total[outcome]}`).join(". ")}.`}
          className="relative flex h-40 touch-pan-y items-end sm:h-44"
          onPointerLeave={() => setPointed(undefined)}
          onPointerMove={handlePointerMove}
          role="img"
        >
          <span aria-hidden="true" className="absolute inset-x-0 bottom-0 border-b" />
          <span aria-hidden="true" className="absolute inset-x-0 top-0 border-t border-dashed" />
          <span aria-hidden="true" className="absolute -top-5 right-0 text-xs text-muted-foreground tabular-nums">
            {highest}
          </span>
          {columns.map((counts, index) => (
            <div
              className={cx(
                "relative flex h-full flex-1 flex-col-reverse gap-px px-px transition-opacity duration-150 sm:px-[2px]",
                pointed !== undefined && pointed !== index && "opacity-45",
              )}
              key={index}
            >
              {order.map(
                (outcome) =>
                  counts[outcome] > 0 && (
                    <span
                      className={cx("shrink-0 last:rounded-t-[3px]", outcomes[outcome].bar)}
                      key={outcome}
                      style={{ height: `calc(${(counts[outcome] / highest) * 100}% - 1px)` }}
                    />
                  ),
              )}
            </div>
          ))}
          {shown && pointed !== undefined && (
            <div
              className="pointer-events-none absolute bottom-full z-10 mb-2 w-52 -translate-x-1/2 rounded-xl bg-card p-3 text-xs shadow-float"
              style={{ left: `clamp(6.5rem, ${((pointed + 0.5) / DAY_COLUMNS) * 100}%, calc(100% - 6.5rem))` }}
            >
              <p className="flex justify-between font-medium">
                <span>
                  <Time iso={new Date(start + pointed * COLUMN_MS).toISOString()} isShort />
                  {" to "}
                  <Time iso={new Date(start + (pointed + 1) * COLUMN_MS).toISOString()} isShort />
                </span>
                <span className="tabular-nums">{formatCount(getTotal(shown), "event")}</span>
              </p>
              {order
                .filter((outcome) => shown[outcome] > 0)
                .map((outcome) => (
                  <p className="mt-1.5 flex items-center gap-2 text-soft-foreground" key={outcome}>
                    <span className={cx("size-2 rounded-xs", outcomes[outcome].bar)} />
                    {outcomes[outcome].label}
                    <span className="ml-auto tabular-nums">{shown[outcome]}</span>
                  </p>
                ))}
            </div>
          )}
        </div>
        <div aria-hidden="true" className="mt-2 grid grid-cols-4 text-xs text-muted-foreground">
          {Array.from({ length: DAY_COLUMNS / LABELS_EVERY }, (_, index) => (
            <Time iso={new Date(start + index * LABELS_EVERY * COLUMN_MS).toISOString()} isShort key={index} />
          ))}
        </div>
      </div>
    </section>
  );
}

// What a colour in the chart means, and how many events have it.
function Key({ label, value, href, bar }: { label: string; value: number; href: string; bar: string }) {
  return (
    <div className="flex items-center gap-2">
      <span aria-hidden="true" className={cx("size-2 shrink-0 rounded-xs", bar)} />
      <dt>
        <Link className="inline-block rounded text-muted-foreground transition-colors duration-150 hover:text-foreground pointer-coarse:py-3" href={`/dashboard/events${href}`}>
          {label}
        </Link>
      </dt>
      <dd className="font-medium tabular-nums">{formatNumber(value)}</dd>
    </div>
  );
}
