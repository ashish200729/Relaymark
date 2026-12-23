import type { DeliveryStatus } from "@/components/events/types";
import { cx } from "@/lib/cx";
import type { DashboardDelivery, DashboardEvent } from "./workspace/types";

const CELLS = 96;
const CELL_MS = 15 * 60_000;

type Cell = "quiet" | "good" | "recovered" | "bad";

const looks: Record<Cell, string> = {
  quiet: "h-1.5 bg-border",
  good: "h-full bg-control/35",
  recovered: "h-full bg-control",
  bad: "h-full bg-attention",
};

export function getDeliveriesTo(events: DashboardEvent[], destinationId: string): DashboardDelivery[] {
  return events.flatMap(({ deliveries }) => deliveries.filter((delivery) => delivery.destinationId === destinationId));
}

function describeCell(deliveries: DashboardDelivery[]): Cell {
  if (deliveries.length === 0) return "quiet";
  if (deliveries.some(({ status }) => status === "needs-you" || status === "retrying")) return "bad";
  return deliveries.some(({ attempts }) => attempts.length > 1) ? "recovered" : "good";
}

// One day of a destination, a quarter of an hour at a time.
export function Health({ events, destinationId, className }: { events: DashboardEvent[]; destinationId: string; className?: string }) {
  const end = Math.ceil((Date.parse(events[0]?.receivedAt ?? "") || 0) / CELL_MS) * CELL_MS;
  const cells = Array.from({ length: CELLS }, (): DashboardDelivery[] => []);
  for (const { receivedAt, deliveries } of events) {
    const cell = cells[CELLS - 1 - Math.floor((end - Date.parse(receivedAt)) / CELL_MS)];
    cell?.push(...deliveries.filter((delivery) => delivery.destinationId === destinationId));
  }
  const kinds = cells.map(describeCell);
  const count = (kind: Cell) => kinds.filter((each) => each === kind).length / 4;

  return (
    <div
      aria-label={`The last 24 hours: ${count("bad")} hours with events still missing, ${count("recovered")} hours where some needed another try`}
      className={cx("flex h-7 items-end gap-[2px]", className)}
      role="img"
    >
      {kinds.map((kind, index) => (
        <span className={cx("min-w-0 flex-1 rounded-full max-sm:odd:hidden transition-colors duration-500", looks[kind])} key={index} />
      ))}
    </div>
  );
}

const key: [Cell, string][] = [
  ["good", "Arrived first time"],
  ["recovered", "Arrived on retry"],
  ["bad", "Still missing"],
];

export function HealthKey() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
      {key.map(([kind, label]) => (
        <li className="flex items-center gap-2" key={kind}>
          <span aria-hidden="true" className={cx("size-2! rounded-xs", looks[kind])} />
          {label}
        </li>
      ))}
    </ul>
  );
}

export function getTypicalAnswerMs(deliveries: DashboardDelivery[]): number | undefined {
  const durations = deliveries
    .filter(({ status }) => status === "delivered" satisfies DeliveryStatus)
    .map(({ attempts }) => attempts.at(-1)?.durationMs ?? 0)
    .toSorted((a, b) => a - b);
  return durations[Math.floor(durations.length / 2)];
}
