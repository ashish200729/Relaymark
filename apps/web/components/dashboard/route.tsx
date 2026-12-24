"use client";

import type { Day, DeliveryStatus, DestinationHealth } from "@relaymark/shared";
import Link from "next/link";
import { SourceGlyph } from "@/components/events/source-kinds";
import { Icon } from "@/components/ui/icon";
import { LogoMark } from "@/components/ui/logo";
import { cx } from "@/lib/cx";
import { formatNumber } from "@/lib/format";
import { getPlaygroundApps } from "./find-routes";
import { useWorkspace } from "./workspace/workspace";

const ROW = 56;

const lines: Record<DeliveryStatus | "unused", { className: string; dashes?: string }> = {
  delivered: { className: "stroke-control" },
  delivering: { className: "stroke-control", dashes: "4 4" },
  waiting: { className: "stroke-control", dashes: "4 4" },
  retrying: { className: "stroke-waiting", dashes: "4 4" },
  "needs-you": { className: "stroke-attention" },
  "not-sent": { className: "stroke-control", dashes: "1 5" },
  unused: { className: "stroke-control", dashes: "1 5" },
};

// What to do when one side has nothing on it.
function Missing({ href, children }: { href: string; children: string }) {
  return (
    <li className="flex items-center" style={{ height: ROW }}>
      <Link className={cx(stop, "justify-center border-dashed border-border-strong text-muted-foreground")} href={href}>
        {children}
      </Link>
    </li>
  );
}

interface End {
  id: string;
  line: keyof typeof lines;
}

// Curves from one point in the middle to the row of each end, or back.
function Curves({ ends, height, isArriving = false }: { ends: End[]; height: number; isArriving?: boolean }) {
  const middle = height / 2;
  const top = middle - (ends.length * ROW) / 2;
  return (
    <svg
      aria-hidden="true"
      className={cx("w-full", isArriving && "-scale-x-100")}
      fill="none"
      height={height}
      preserveAspectRatio="none"
      strokeLinecap="round"
      strokeWidth="1.5"
      viewBox={`0 0 100 ${height}`}
    >
      {ends.map(({ id, line }, index) => {
        const y = top + (index + 0.5) * ROW;
        return (
          <path
            className={cx("transition-[stroke] duration-500", lines[line].className)}
            d={`M0 ${middle}C55 ${middle} 45 ${y} 100 ${y}`}
            key={id}
            strokeDasharray={lines[line].dashes}
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
    </svg>
  );
}

const stop =
  "flex h-11 w-full min-w-0 items-center gap-2.5 rounded-xl border bg-card px-3 text-ui transition-colors duration-150 hover:border-control";

// The most urgent of its deliveries decides the line and the words.
function describeEnd(health: DestinationHealth | undefined): { line: End["line"]; words: string } {
  const { needsYou = 0, retrying = 0, waiting = 0, delivered = 0 } = health ?? {};
  if (needsYou > 0) return { line: "needs-you", words: `${formatNumber(needsYou)} ${needsYou === 1 ? "needs" : "need"} you` };
  if (retrying > 0) return { line: "retrying", words: `${formatNumber(retrying)} retrying` };
  if (waiting > 0) return { line: "waiting", words: `${formatNumber(waiting)} waiting` };
  return delivered > 0 ? { line: "delivered", words: "All arrived" } : { line: "unused", words: "No deliveries" };
}

// Where events come from, and how each destination is doing with them.
export function Route({ day, health }: { day: Day; health: DestinationHealth[] }) {
  const { sources: all, destinations: allDestinations, projectName } = useWorkspace();
  const counts = new Map(day.sources.map(({ id, events }) => [id, events]));
  // The playground is part of the picture only while it sends something.
  const sources = all.filter(({ id, isSimulated }) => !isSimulated || counts.has(id));
  const testApps = getPlaygroundApps(all, allDestinations);
  const find = (id: string) => health.find((each) => each.id === id);
  const isBusy = (each: DestinationHealth | undefined) => each !== undefined && describeEnd(each).line !== "unused";
  const destinations = allDestinations.filter((app) => !testApps.includes(app) || isBusy(find(app.id)));
  const height = Math.max(1, sources.length, destinations.length) * ROW;
  const ends = destinations.map((destination) => ({ ...destination, ...describeEnd(find(destination.id)) }));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(1.25rem,0.45fr)_auto_minmax(1.25rem,0.45fr)_minmax(0,1fr)] items-center rounded-2xl border p-4 sm:p-6">
      <ul aria-label="Sources">
        {sources.length === 0 && <Missing href="/dashboard/sources">Add a source</Missing>}
        {sources.map(({ id, kind, name, isEnabled }) => (
          <li className="flex items-center" key={id} style={{ height: ROW }}>
            <Link className={stop} href={`/dashboard/sources/${id}`}>
              <SourceGlyph className="size-3.5 shrink-0 text-muted-foreground max-sm:hidden" kind={kind} />
              <span className="truncate font-medium">{name}</span>
              <span className="ml-auto text-xs text-muted-foreground tabular-nums max-sm:hidden">{isEnabled ? formatNumber(counts.get(id) ?? 0) : "Disabled"}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Curves ends={sources.map(({ id }) => ({ id, line: counts.get(id) ? "delivered" : "unused" }))} height={height} isArriving />
      <span title={projectName}>
        <LogoMark className="size-10 sm:size-12" />
        <span className="sr-only">Saved by Relaymark, then sent to</span>
      </span>
      <Curves ends={ends} height={height} />
      <ul aria-label="Destinations">
        {destinations.length === 0 && <Missing href="/dashboard/destinations">Add a destination</Missing>}
        {ends.map(({ id, name, url, isEnabled, line, words }) => (
          <li className="flex items-center" key={id} style={{ height: ROW }}>
            <Link className={stop} href={`/dashboard/destinations/${id}`}>
              <Icon className="shrink-0 text-muted-foreground max-sm:hidden" name={url === null ? "flask" : "app"} />
              <span className="truncate font-medium">{name}</span>
              <span className={cx("ml-auto text-xs whitespace-nowrap tabular-nums max-sm:hidden", line === "needs-you" ? "font-medium text-attention" : "text-muted-foreground")}>
                {!isEnabled && (line === "delivered" || line === "unused") ? "Disabled" : words}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
