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

export interface PlaygroundSent {
  // The events that were saved, in the order they were sent.
  eventIds: string[];
  // How many the receiving address refused. Never hidden.
  refused: number;
}
