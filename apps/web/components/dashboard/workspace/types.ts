import type { SourceKind } from "@relaymark/shared";
import type { AttemptResult, Delivery, WebhookEvent } from "@/components/events/types";

export interface DashboardSource {
  id: string;
  kind: SourceKind;
  name: string;
  address: string | null;
  isConnected: boolean;
  // Made up, to stand beside the ones someone really set up.
  isSample: boolean;
}

export interface Destination {
  id: string;
  name: string;
  // Without an address of its own, it is our test app.
  url: string | null;
  isSample: boolean;
}

export interface DashboardDelivery extends Delivery {
  destinationId: string;
  incidentId?: string;
  // When the try that is planned or running gets its answer, in milliseconds.
  answerAt?: number;
  // What the destination answers to this event until someone resends it.
  fault?: AttemptResult;
}

export interface DashboardEvent extends WebhookEvent {
  kind: SourceKind;
  sourceId: string;
  summary: string;
  customer?: string;
  // What ties events together, such as an order number.
  reference?: string;
  headers: Record<string, string>;
  isTest: boolean;
  deliveries: DashboardDelivery[];
}

// Failures with one cause, at one destination.
export interface Incident {
  id: string;
  destinationId: string;
  title: string;
  cause: string;
  startedAt: string;
}

export type Behaviour = "works" | "slow" | "fails" | "offline";
