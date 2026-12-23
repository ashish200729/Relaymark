import type { DeliveryStatus } from "@/components/events/types";

// A small model of an outage for the home page. Nothing is sent. Each step is a
// fraction of a second, and the same steps always give the same result.
export const STEP_MS = 280;

const STEPS_BETWEEN_EVENTS = 3;
const STEPS_UNTIL_RETRY = 3;
const EVENTS_PER_OUTAGE = 6;

const samples = [
  { type: "orders/create", source: "Shopify" },
  { type: "invoice.paid", source: "Stripe" },
  { type: "release", source: "GitHub" },
  { type: "orders/paid", source: "Shopify" },
  { type: "charge.succeeded", source: "Stripe" },
  { type: "refunds/create", source: "Shopify" },
  { type: "push", source: "GitHub" },
];

interface OutageEvent {
  id: number;
  type: string;
  source: string;
  age: number;
  shop: DeliveryStatus;
  warehouse: DeliveryStatus;
}

export interface Outage {
  online: boolean;
  step: number;
  // How many more events arrive before the outage goes quiet.
  toArrive: number;
  hasHappened: boolean;
  // Newest first.
  events: OutageEvent[];
}

function makeEvent(id: number, status: DeliveryStatus): OutageEvent {
  const sample = samples[id % samples.length] as (typeof samples)[number];
  return { ...sample, id, age: 0, shop: status, warehouse: status };
}

export const calm: Outage = {
  online: true,
  step: 0,
  toArrive: 0,
  hasHappened: false,
  events: Array.from({ length: 6 }, (_, index) => makeEvent(5 - index, "delivered")),
};

export const countWaiting = (outage: Outage) => outage.events.filter((event) => event.shop !== "delivered").length;

export const isMoving = (outage: Outage) =>
  outage.online ? countWaiting(outage) > 0 : outage.toArrive > 0 || outage.events.some((event) => event.shop === "waiting");

export function setOnline(outage: Outage, online: boolean): Outage {
  return { ...outage, online, step: 0, toArrive: online ? 0 : EVENTS_PER_OUTAGE, hasHappened: true };
}

export function takeStep(outage: Outage): Outage {
  const oldestWaiting = outage.events.findLast((event) => event.shop !== "delivered")?.id;

  const events = outage.events.map((event): OutageEvent => {
    const age = event.age + 1;
    const shop: DeliveryStatus =
      outage.online && event.id === oldestWaiting
        ? "delivered"
        : !outage.online && event.shop === "waiting" && age >= STEPS_UNTIL_RETRY
          ? "retrying"
          : event.shop;
    // The other app never notices the outage.
    return { ...event, age, shop, warehouse: age >= 2 ? "delivered" : event.warehouse };
  });

  const arrives = !outage.online && outage.toArrive > 0 && outage.step % STEPS_BETWEEN_EVENTS === 0;
  if (arrives) events.unshift(makeEvent((events[0]?.id ?? 0) + 1, "waiting"));

  return { ...outage, events, step: outage.step + 1, toArrive: outage.toArrive - (arrives ? 1 : 0) };
}
