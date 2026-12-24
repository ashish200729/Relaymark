import type { DeliveryStatus } from "./events.ts";
import type { SourceKind } from "./setup.ts";

export const MAX_PLAYGROUND_BATCH = 100;

// What the playground can send. "custom" is JSON that someone writes.
export const PLAYGROUND_EVENTS = {
  payment: { kind: "stripe", type: "checkout.session.completed" },
  refund: { kind: "stripe", type: "charge.refunded" },
  order: { kind: "shopify", type: "orders/create" },
  parcel: { kind: "shopify", type: "fulfillments/create" },
  push: { kind: "github", type: "push" },
  checks: { kind: "github", type: "workflow_run.completed" },
  custom: { kind: "custom", type: "custom" },
} as const satisfies Record<string, { kind: SourceKind; type: string }>;
export type PlaygroundEvent = keyof typeof PLAYGROUND_EVENTS;

const PAYLOAD_MAX_LENGTH = 100_000;

// The rule for JSON that someone writes. The page uses it to help, and the API to
// refuse. Returns what is wrong, or nothing.
export function checkPayload(text: string): string | undefined {
  if (!text) return "Write some JSON first.";
  if (text.length > PAYLOAD_MAX_LENGTH) return `Use ${PAYLOAD_MAX_LENGTH.toLocaleString("en")} characters or fewer.`;
  try {
    JSON.parse(text);
  } catch {
    return "This is not valid JSON. Check the quotes, commas and brackets.";
  }
}

// What to send, and how often. JSON is sent as it was written, so it is text here.
export type PlaygroundRequest =
  | { event: Exclude<PlaygroundEvent, "custom">; count: number }
  | { event: "custom"; count: number; payload: string };

export interface PlaygroundSent {
  // The events that were saved, in the order they were sent.
  eventIds: string[];
  // How many the receiving address refused. Never hidden.
  refused: number;
}

// How far the simulated events have come.
export interface PlaygroundProgress {
  // Every one that was ever sent.
  events: number;
  // Only the test apps that were sent something.
  destinations: {
    id: string;
    deliveries: Record<DeliveryStatus, number>;
    // The first of the tries that are planned.
    nextAttemptAt: string | null;
  }[];
}
