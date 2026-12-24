import type { AttemptResult, TestResult } from "./connections.ts";
import type { Incident } from "./incidents.ts";
import type { SourceKind } from "./setup.ts";

// The largest event we take. GitHub can send 25 MB for a huge push, but a few of
// those at once could use up the memory, and that would lose more than one event.
export const MAX_EVENT_BYTES = 10 * 1024 * 1024;

// How much all the events of one project may take up. Everybody shares one
// database, and events are kept for good.
export const MAX_PROJECT_BYTES = 100 * 1024 * 1024;

// Why an event was refused although its address is right.
export type RefusalReason = "bad-signature" | "malformed" | "too-big" | "full";

export interface Refusal {
  at: string;
  reason: RefusalReason;
}

// What the service that sent an event is told.
export interface Received {
  id: string;
  // It was saved before, so nothing is delivered twice.
  duplicate: boolean;
}

// In order of urgency. "needs-you" is when Relaymark has given up, and
// "delivering" while a request is on its way. "not-sent" has nowhere to go: its
// destination was deleted, or there never was one.
export const DELIVERY_STATUSES = ["needs-you", "retrying", "delivering", "waiting", "delivered", "not-sent"] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export interface Attempt {
  number: number;
  startedAt: string;
  // Empty while there is no answer yet, or when Relaymark stopped before it came.
  durationMs: number | null;
  result: AttemptResult | null;
  // Someone asked for this one. Relaymark made every other by itself.
  isManual: boolean;
}

// One event on its way to one destination.
export interface Delivery {
  id: string;
  // Empty once the destination is deleted.
  destinationId: string | null;
  // What the destination was called, or still is.
  app: string;
  status: DeliveryStatus;
}

// How long Relaymark goes on by itself. For several deliveries, both are the
// first of theirs, so nothing needs someone before "triesUntil".
export interface NextTries {
  // Empty when none is planned.
  nextAttemptAt: string | null;
  // When Relaymark gives up. Empty before the first attempt.
  triesUntil: string | null;
}

export interface DeliveryDetails extends Delivery, NextTries {
  attempts: Attempt[];
}

export interface SavedEvent {
  id: string;
  sourceId: string | null;
  source: string;
  kind: SourceKind;
  type: string;
  // What it means in plain words, such as who paid. Not every event says.
  summary: string | null;
  customer: string | null;
  // What ties events together, such as an order number.
  reference: string | null;
  // Made by the playground. It took the same way as any other event.
  isSimulated: boolean;
  receivedAt: string;
  deliveries: Delivery[];
}

export interface EventDetails extends Omit<SavedEvent, "deliveries"> {
  // What the service calls it.
  externalId: string | null;
  headers: Record<string, string>;
  payload: string;
  payloadBytes: number;
  deliveries: DeliveryDetails[];
  // Others about the same thing, newest first.
  related: SavedEvent[];
}

// "waiting" covers everything that is still on its way.
export const EVENT_FILTERS = ["needs-you", "waiting", "delivered", "not-sent"] as const;
export type EventFilter = (typeof EVENT_FILTERS)[number];

export const EVENTS_PER_PAGE = 60;

export interface EventPage {
  events: SavedEvent[];
  hasMore: boolean;
  // How many there are in all, before the status is chosen.
  counts: Record<EventFilter, number>;
}

export const OUTCOMES = ["first", "later", "trying", "needs-you", "not-sent"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export type OutcomeCounts = Record<Outcome, number>;

export const DAY_COLUMNS = 48;
export const COLUMN_MS = 30 * 60_000;

// The last 24 hours, counted.
export interface Day {
  // Where the last column ends, on the half hour.
  endsAt: string;
  // One for each half hour, oldest first.
  columns: OutcomeCounts[];
  sources: { id: string; events: number }[];
}

// Deliveries, not events: an event with two destinations is two of them.
export interface DeliveryCounts {
  // These three are what is open now, however long ago it arrived. "waiting" is
  // everything on its way that did not fail, or is held by a disabled destination.
  needsYou: number;
  retrying: number;
  waiting: number;
  // In the last 24 hours.
  delivered: number;
}

// How one destination is doing, from what it really answered in the last 24 hours.
export interface DestinationHealth extends DeliveryCounts {
  id: string;
  tries: number;
  accepted: number;
  // Half of its answers came faster. Empty when nothing answered.
  typicalMs: number | null;
  lastAnswer: TestResult | null;
}

export type OpenIncident = Pick<
  Incident,
  "id" | "status" | "destination" | "startedAt" | "affected" | "waiting" | "needsYou" | "isSimulated" | "reason" | keyof NextTries
>;

export interface Overview {
  day: Day;
  destinations: DestinationHealth[];
  // The most urgent ones, and how many there are in all.
  incidents: { items: OpenIncident[]; total: number };
  // Whether the worker is running. Without it, events are only saved.
  isDelivering: boolean;
  latest: SavedEvent[];
}
