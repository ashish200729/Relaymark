import type { EventToSend } from "@relaymark/db";
import { signForStripe, type Outgoing, type SecretBox } from "@relaymark/sending";

// About the connection between the service and us, not about the event.
const OURS = /^(accept(-.*)?|user-agent|content-length)$/;

export interface RequestOptions {
  event: EventToSend;
  deliveryId: string;
  number: number;
  secretBox: SecretBox;
  now: Date;
}

// Writes the event the way the service sent it: the same bytes, headers and
// signature, so an app can check it as if there were nothing in between.
export function makeRequest({ event, deliveryId, number, secretBox, now }: RequestOptions): Outgoing {
  const { id, kind, sourceId, secret, headers, body } = event;
  return {
    headers: {
      "content-type": "application/octet-stream",
      ...Object.fromEntries(Object.entries(headers).filter(([name]) => !OURS.test(name))),
      // Stripe's signature is only good for 5 minutes, so a later attempt would be
      // refused. Stripe signs again each time it sends an event, and so do we.
      ...(kind === "stripe" && sourceId && secret && { "stripe-signature": signForStripe(secretBox.open(secret, sourceId), body, now) }),
      // The same for every attempt, so an app can tell that it has this one already.
      "relaymark-event-id": id,
      "relaymark-delivery-id": deliveryId,
      "relaymark-attempt": String(number),
    },
    body,
  };
}
