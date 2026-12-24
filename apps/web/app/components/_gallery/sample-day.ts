import { COLUMN_MS, DAY_COLUMNS, type Day } from "@relaymark/shared";
import { createRandom } from "@relaymark/shared/samples";

// A made-up day with one short outage in it.
const OUTAGE = 30;

export function makeDay(now: number): Day {
  const random = createRandom(3);
  const amount = (most: number) => Math.floor(random() * (most + 1));
  const columns = Array.from({ length: DAY_COLUMNS }, (_, index) => {
    const isOut = index === OUTAGE || index === OUTAGE + 1;
    const isLast = index === DAY_COLUMNS - 1;
    return { first: isOut ? 0 : 2 + amount(7), later: isOut ? 6 + amount(5) : 0, trying: isLast ? 3 : 0, "needs-you": isOut ? 2 : 0, "not-sent": 0 };
  });
  return {
    endsAt: new Date(Math.ceil(now / COLUMN_MS) * COLUMN_MS).toISOString(),
    columns,
    sources: [
      { id: "stripe", events: 96 },
      { id: "shopify", events: 121 },
    ],
  };
}
