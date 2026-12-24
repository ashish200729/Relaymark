import { createSendEvent, type Outgoing, type Sent } from "./send-event.ts";

export type SendToTestApp = (appId: string, event: Outgoing) => Promise<Sent>;

// Sends to our own test app, which is part of the API and may well be on a private
// network. That is allowed here only because we build the whole address ourselves:
// one that a person typed must never come this way.
export function createSendToTestApp(getApiUrl: () => string): SendToTestApp {
  const send = createSendEvent({ isAllowed: () => true });
  return (appId, event) => send(new URL(`/test-app/${appId}`, getApiUrl()).href, event);
}
