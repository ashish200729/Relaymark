import type { AttemptResult } from "./connections.ts";
import type { SourceKind } from "./setup.ts";

export const MAX_REPLAY_IDS = 500;

export interface ReplayFilter {
  sourceId?: string;
  destinationId?: string;
  incidentId?: string;
  search?: string;
  // When the event arrived.
  from?: string;
  to?: string;
  // Those that Relaymark gave up on, those it still retries, or both when left out.
  status?: "needs-you" | "retrying";
}

// What to send again. Only deliveries that did not arrive are ever chosen,
// whichever way they are named: one that arrived is never sent twice by accident.
export type ReplaySelection =
  | { deliveryIds: string[] }
  | { eventIds: string[]; destinationId?: string }
  | { filter: ReplayFilter };

// What would happen, before anyone confirms.
export interface ReplayPreview {
  deliveries: number;
  events: number;
  destinations: { id: string; name: string; deliveries: number }[];
  // Left out, because their destination is disabled.
  disabled: number;
}

export interface Replay {
  id: string;
  at: string;
  total: number;
  // Waiting, being sent, or retried by itself.
  waiting: number;
  delivered: number;
  // Relaymark gave up on these again.
  needsYou: number;
}

// One delivery that needs someone.
export interface AttentionItem {
  deliveryId: string;
  eventId: string;
  summary: string | null;
  type: string;
  kind: SourceKind;
  source: string;
  isSimulated: boolean;
  receivedAt: string;
  destinationId: string;
  destination: string;
  isDestinationEnabled: boolean;
  incidentId: string | null;
  attempts: number;
  lastAttemptAt: string | null;
  gaveUpAt: string;
  // The last answer.
  result: AttemptResult | null;
}

export interface AttentionPage {
  items: AttentionItem[];
  hasMore: boolean;
  total: number;
}
