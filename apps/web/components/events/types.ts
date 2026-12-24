import { DELIVERY_STATUSES, type Attempt, type AttemptResult, type DeliveryStatus, type SourceKind } from "@relaymark/shared";

// What the event components draw. Both what the API returns and the samples fit
// these shapes.
export interface Delivery {
  id: string;
  app: string;
  status: DeliveryStatus;
  attempts: Attempt[];
  nextAttemptAt?: string;
}

// Enough to list an event.
export interface EventSummary {
  id: string;
  source: string;
  kind?: SourceKind;
  type: string;
  // What it means in plain words, such as who paid. Not every event says.
  summary?: string | null;
  receivedAt: string;
  deliveries: Pick<Delivery, "id" | "status">[];
}

export interface WebhookEvent extends EventSummary {
  payload: string;
  deliveries: Delivery[];
}

export const getMostUrgentStatus = (deliveries: Pick<Delivery, "status">[]): DeliveryStatus =>
  DELIVERY_STATUSES.find((status) => deliveries.some((delivery) => delivery.status === status)) ?? "not-sent";

const statusNames: Record<number, string> = {
  200: "OK",
  201: "Created",
  202: "Accepted",
  204: "No Content",
  301: "Moved Permanently",
  302: "Found",
  307: "Temporary Redirect",
  308: "Permanent Redirect",
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  408: "Request Timeout",
  410: "Gone",
  422: "Unprocessable Content",
  429: "Too Many Requests",
  500: "Internal Server Error",
  502: "Bad Gateway",
  503: "Service Unavailable",
  504: "Gateway Timeout",
};

export function describeResult(result: AttemptResult): string {
  if (result.kind === "no-response") return result.reason;
  return `${result.status} ${statusNames[result.status] ?? ""}`.trim();
}

export const isSuccess = (result: AttemptResult) =>
  result.kind === "response" && result.status >= 200 && result.status < 300;
