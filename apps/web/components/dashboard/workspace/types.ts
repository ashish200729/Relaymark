import type { AttemptResult, ConnectedSource, SourceKind, TestAppBehaviour } from "@relaymark/shared";
import type { Delivery, WebhookEvent } from "@/components/events/types";

export type DashboardSource = ConnectedSource & { name: string };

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

export type Behaviours = Record<string, TestAppBehaviour>;
