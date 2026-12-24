import { COLUMN_MS, DAY_COLUMNS, OUTCOMES, type Day, type Outcome, type OutcomeCounts } from "@relaymark/shared";
import type { SampleEvent } from "@/components/dashboard/workspace/types";
import { getMostUrgentStatus } from "@/components/events/types";

function getOutcome({ deliveries }: SampleEvent): Outcome {
  const status = getMostUrgentStatus(deliveries);
  if (status === "needs-you" || status === "not-sent") return status;
  if (status !== "delivered") return "trying";
  return deliveries.some(({ attempts }) => attempts.length > 1) ? "later" : "first";
}

// Counts sample events the way the API counts real ones.
export function countDay(events: SampleEvent[], now: number): Day {
  const end = Math.ceil(now / COLUMN_MS) * COLUMN_MS;
  const columns = Array.from(
    { length: DAY_COLUMNS },
    () => Object.fromEntries(OUTCOMES.map((outcome) => [outcome, 0])) as OutcomeCounts,
  );
  for (const event of events) {
    const column = columns[DAY_COLUMNS - 1 - Math.floor((end - Date.parse(event.receivedAt)) / COLUMN_MS)];
    if (column) column[getOutcome(event)] += 1;
  }
  const count = (ids: string[]) => [...new Set(ids)].map((id) => ({ id, amount: ids.filter((each) => each === id).length }));
  const deliveries = events.flatMap((event) => event.deliveries);
  return {
    endsAt: new Date(end).toISOString(),
    columns,
    sources: count(events.map(({ sourceId }) => sourceId)).map(({ id, amount }) => ({ id, events: amount })),
    destinations: count(deliveries.map(({ destinationId }) => destinationId)).map(({ id }) => {
      const mine = deliveries.filter(({ destinationId }) => destinationId === id);
      return { id, status: getMostUrgentStatus(mine), missing: mine.filter(({ status }) => status !== "delivered").length };
    }),
  };
}
