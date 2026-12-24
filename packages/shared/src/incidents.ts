import type { AttemptResult } from "./connections.ts";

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
export interface Incident {
  id: string;
  status: IncidentStatus;
  // Empty once the destination is deleted.
  destinationId: string | null;
  destination: string;
  startedAt: string;
  lastFailedAt: string;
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
  isSimulated: boolean;
  // The most common one.
  reason: IncidentReason | null;
}

// Something that happened during an incident.
export type IncidentStep =
  | { kind: "started"; at: string; event: string }
  | { kind: "accepted"; at: string }
  | { kind: "gave-up"; at: string; deliveries: number }
  | { kind: "replayed"; at: string; deliveries: number }
  | { kind: "resolved"; at: string }
  | { kind: "closed"; at: string | null };

export interface IncidentDetails extends Incident {
  reasons: IncidentReason[];
  // Oldest first.
  steps: IncidentStep[];
  // How many had failed and how many had arrived by then, for the recovery line.
  progress: { at: string; affected: number; recovered: number }[];
}
