"use client";

import { COLUMN_MS, DAY_COLUMNS, OUTCOMES, type Day, type Outcome, type OutcomeCounts } from "@relaymark/shared";
import Link from "next/link";
import { useMemo, useState, type PointerEvent } from "react";
import { Icon } from "@/components/ui/icon";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { formatCount, formatNumber } from "@/lib/format";
import { incidentStates } from "./incidents";
import type { IncidentView } from "./workspace/samples";

const LABELS_EVERY = 12;
const MAX_INCIDENTS = 3;
const urgency: IncidentView["status"][] = ["needs-you", "retrying", "delivering", "waiting", "delivered"];

const outcomes: Record<Outcome, { label: string; href: string; bar: string }> = {
  first: { label: "Arrived first time", href: "?status=delivered", bar: "bg-control/35" },
  later: { label: "Arrived on retry", href: "?status=delivered", bar: "bg-control" },
  trying: { label: "Waiting", href: "?status=waiting", bar: "bg-waiting" },
  "needs-you": { label: "Need you", href: "?status=needs-you", bar: "bg-attention" },
  "not-sent": { label: "Not sent", href: "?status=not-sent", bar: "bg-border-strong" },
};

export const getTotal = (counts: OutcomeCounts) => OUTCOMES.reduce((sum, outcome) => sum + counts[outcome], 0);

export const addUp = (columns: OutcomeCounts[]) =>
  Object.fromEntries(OUTCOMES.map((outcome) => [outcome, columns.reduce((sum, column) => sum + column[outcome], 0)])) as OutcomeCounts;

const incidentBars: Record<IncidentView["status"], string> = {
  "needs-you": "bg-attention",
  retrying: "bg-waiting",
  delivering: "bg-waiting",
  waiting: "bg-waiting",
  delivered: "bg-control",
};

interface Span {
  start: number;
  end: number;
}

// An incident lasts until its last event arrived, or until now.
const getSpan = ({ startedAt, endedAt }: IncidentView, now: number): Span => ({
  start: Date.parse(startedAt),
  end: Math.max(Date.parse(startedAt), endedAt ? Date.parse(endedAt) : now),
});

// When each incident was, on the same scale as the bars above it.
function Timeline({ incidents, day, now }: { incidents: IncidentView[]; day: Span; now: number }) {
  const place = (time: number) => Math.min(100, Math.max(0, ((time - day.start) / (day.end - day.start)) * 100));
  return (
    <div aria-hidden="true" className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
      {/* The first is the most urgent, so it is drawn last, on top. */}
      {incidents.toReversed().map((incident) => {
        const span = getSpan(incident, now);
        const from = place(span.start);
        return (
          <span
            className={cx("absolute inset-y-0 min-w-1.5 rounded-full ring-2 ring-card", incidentBars[incident.status])}
            key={incident.id}
            style={{ left: `min(${from}%, 100% - 0.375rem)`, width: `${place(span.end) - from}%` }}
          />
        );
      })}
    </div>
  );
}

interface IncidentsProps {
  incidents: IncidentView[];
  onPoint: (incident: IncidentView | undefined) => void;
}

function Incidents({ incidents, onPoint }: IncidentsProps) {
  const hidden = incidents.length - MAX_INCIDENTS;
  return (
    <>
      <ul aria-label="Incidents in this time" className="border-t md:flex">
        {incidents.slice(0, MAX_INCIDENTS).map((incident) => {
          const { id, title, status, startedAt, endedAt } = incident;
          const { label, className } = incidentStates[status];
          return (
            <li
              className="relative min-w-0 flex-1 border-t px-4 py-3.5 transition-colors duration-150 first:border-t-0 hover:bg-background sm:px-6 md:border-t-0 md:border-l md:first:border-l-0"
              key={id}
              onPointerEnter={() => onPoint(incident)}
              onPointerLeave={() => onPoint(undefined)}
            >
              <Link
                className="block truncate text-ui font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-lg focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-foreground"
                href={`/dashboard/incidents/${id}`}
                title={title}
              >
                {title}
              </Link>
              <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                <span aria-hidden="true" className={cx("size-2 shrink-0 rounded-xs", incidentBars[status])} />
                <span className={cx("font-medium", className)}>{label}</span>
                <span className="truncate">
                  {endedAt ? "all arrived by " : "since "}
                  <Time iso={endedAt ?? startedAt} isShort />
                </span>
              </p>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <Link
          className="flex h-10 items-center gap-1 border-t px-4 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:bg-background hover:text-foreground focus-visible:-outline-offset-2 sm:px-6"
          href="/dashboard/incidents"
        >
          {formatCount(hidden, "more incident")}
          <Icon name="chevronRight" size={12} />
        </Link>
      )}
    </>
  );
}

// Open ones first, then the most recent.
const sortByUrgency = (incidents: IncidentView[]) =>
  incidents.toSorted((a, b) => urgency.indexOf(a.status) - urgency.indexOf(b.status) || b.startedAt.localeCompare(a.startedAt));

// The last day at a glance: what arrived, what had to be tried again, and what
// is still missing. The numbers above it are also its key.
export function Activity({ day, incidents = [] }: { day: Day; incidents?: IncidentView[] }) {
  const { columns } = day;
  const end = Date.parse(day.endsAt);
  const start = end - DAY_COLUMNS * COLUMN_MS;
  const total = addUp(columns);
  const highest = Math.max(1, ...columns.map(getTotal));
  // Most projects never see one of these, so it only takes up room when there is one.
  const order = OUTCOMES.filter((outcome) => outcome !== "not-sent" || total[outcome] > 0);
  const [pointed, setPointed] = useState<number>();
  const [pointedIncident, setPointedIncident] = useState<IncidentView>();
  const sorted = useMemo(() => sortByUrgency(incidents), [incidents]);
  const span = pointedIncident && getSpan(pointedIncident, end);
  const shown = pointed === undefined ? undefined : columns[pointed];

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    setPointed(Math.min(DAY_COLUMNS - 1, Math.max(0, Math.floor(((event.clientX - left) / width) * DAY_COLUMNS))));
  }

  // Pointing at a bar or at an incident leaves the rest of the day quieter.
  function isQuiet(index: number): boolean {
    const from = start + index * COLUMN_MS;
    if (span) return from + COLUMN_MS <= span.start || from > span.end;
    return pointed !== undefined && pointed !== index;
  }

  // The parts at the top and bottom are cut to the corners of the card. The card
  // itself is not, because the box above a bar can reach outside it.
  return (
    <section aria-label="The last 24 hours" className="rounded-2xl border">
      <dl
        className={cx(
          "grid grid-cols-2 overflow-hidden rounded-t-[calc(var(--radius-2xl)-1px)] border-b",
          order.length > 4 ? "md:grid-cols-[1.1fr_1fr_1fr_1fr_1fr_1fr]" : "md:grid-cols-[1.1fr_1fr_1fr_1fr_1fr]",
        )}
      >
        <Figure href="/dashboard/events" label="Events in 24 hours" value={getTotal(total)} />
        {order.map((outcome) => (
          <Figure {...outcomes[outcome]} href={`/dashboard/events${outcomes[outcome].href}`} key={outcome} value={total[outcome]} />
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
                isQuiet(index) && "opacity-45",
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
        {sorted.length > 0 && <Timeline day={{ start, end }} incidents={sorted} now={end} />}
      </div>
      {sorted.length > 0 && (
        <div className="overflow-hidden rounded-b-[calc(var(--radius-2xl)-1px)]">
          <Incidents incidents={sorted} onPoint={setPointedIncident} />
        </div>
      )}
    </section>
  );
}

function Figure({ label, value, href, bar }: { label: string; value: number; href: string; bar?: string }) {
  return (
    <div className="relative border-t px-4 py-4 transition-colors duration-150 first:col-span-2 first:border-t-0 even:border-r hover:bg-background sm:px-6 md:border-t-0 md:border-r md:first:col-span-1 md:last:border-r-0">
      <dt className="flex items-center gap-2 text-xs whitespace-nowrap text-muted-foreground">
        {bar && <span aria-hidden="true" className={cx("size-2 shrink-0 rounded-xs", bar)} />}
        <Link className="after:absolute after:inset-0" href={href}>
          {label}
        </Link>
      </dt>
      <dd className="mt-1 text-2xl font-medium tracking-[-0.02em] tabular-nums">{formatNumber(value)}</dd>
    </div>
  );
}
