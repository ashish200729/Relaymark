import type { AttemptResult } from "./connections.ts";
import type { NextTries } from "./events.ts";

// One outage of one destination. "active" while the last thing the destination
// did was to fail, and "recovering" once it accepts events again but some have
// not arrived yet. "closed" is when the destination was deleted before the rest
// could arrive: nothing more will happen, and it is not a recovery.
export const INCIDENT_STATUSES = ["active", "recovering", "resolved", "closed"] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

// A failure that several events had in common.
export interface IncidentReason {
  result: AttemptResult;
  deliveries: number;
}

// Every number counts deliveries to this destination. One event is one delivery
// here, because a destination gets each event once.
export interface Incident extends NextTries {
  id: string;
  status: IncidentStatus;
  // Empty once the destination is deleted.
  destinationId: string | null;
  destination: string;
  startedAt: string;
  lastFailedAt: string;
  // When the destination accepted an event again. Empty while it is failing.
  acceptedAt: string | null;
  resolvedAt: string | null;
  affected: number;
  // Arrived because Relaymark kept trying.
  recoveredAutomatically: number;
  // Arrived after someone sent them again.
  recoveredManually: number;
  // Still being tried, so nobody has to do anything yet.
  waiting: number;
  // Relaymark gave up on these.
  needsYou: number;
  customers: number;
  // Every event in it was made by the playground.
  isSimulated: boolean;
  // The most common one. Empty when Relaymark stopped before an answer came.
  reason: IncidentReason | null;
}

export const INCIDENTS_PER_PAGE = 20;

export interface IncidentPage {
  // The open ones first, then the newest.
  incidents: Incident[];
  hasMore: boolean;
  total: number;
  // Active or recovering.
  open: number;
  // How many deliveries of the open ones wait for someone.
  needsYou: number;
}

// What happened, in a few words. Only made from facts, so the same incident has
// the same name everywhere.
export function nameIncident({ destination, reason }: { destination: string; reason: Pick<IncidentReason, "result"> | null }): string {
  if (!reason) return `${destination} missed events`;
  if (reason.result.kind === "no-response") return `${destination} did not answer`;
  return `${destination} answered ${reason.result.status}`;
}

// Something that happened during an incident.
export type IncidentStep =
  | { kind: "started"; at: string; event: string }
  | { kind: "accepted"; at: string }
  // The first and the last time. Those that were sent again since do not count.
  | { kind: "gave-up"; at: string; until: string; deliveries: number }
  | { kind: "replayed"; at: string; deliveries: number }
  | { kind: "resolved"; at: string }
  // Nobody keeps when a destination was deleted.
  | { kind: "closed"; at: null };

export interface IncidentDetails extends Incident {
  reasons: IncidentReason[];
  // Oldest first.
  steps: IncidentStep[];
  // How many had failed and how many had arrived by then, for the recovery line.
  // It ends when the incident did, or a while after the last change. A moment
  // without a change is left out.
  progress: { at: string; affected: number; recovered: number }[];
}
