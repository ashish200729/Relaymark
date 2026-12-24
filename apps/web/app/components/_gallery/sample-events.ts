// Made-up events with awkward shapes on purpose: long names, huge and empty
// payloads, many tries, many apps and no apps.
import type { AttemptResult, DeliveryStatus } from "@relaymark/shared";
import type { Delivery, ShownAttempt, WebhookEvent } from "@/components/events/types";

const start = Date.parse("2026-12-22T20:44:07Z");
const at = (seconds: number) => new Date(start + seconds * 1_000).toISOString();

const unavailable: AttemptResult = {
  kind: "response",
  status: 503,
  body: "<html>\n<head><title>503 Service Temporarily Unavailable</title></head>\n<body>\n<center><h1>503 Service Temporarily Unavailable</h1></center>\n<hr><center>nginx/1.27.3</center>\n</body>\n</html>",
};
const ok: AttemptResult = { kind: "response", status: 200, body: '{"received":true}' };
const timedOut: AttemptResult = { kind: "no-response", reason: "No answer within 10 seconds" };
const refused: AttemptResult = { kind: "no-response", reason: "Couldn’t connect" };

function makeAttempts(offset: number, results: [wait: number, durationMs: number, result: AttemptResult][]): ShownAttempt[] {
  let elapsed = offset;
  return results.map(([wait, durationMs, result], index) => {
    elapsed += wait;
    const startedAt = at(elapsed);
    elapsed += durationMs / 1_000;
    return { number: index + 1, startedAt, durationMs, result };
  });
}

export const paymentEvent: WebhookEvent = {
  id: "evt_01",
  source: "Stripe",
  type: "checkout.session.completed",
  receivedAt: at(0),
  payload: JSON.stringify({
    id: "evt_1QYb2nLkdIwHu7ix4c0mVt9e",
    type: "checkout.session.completed",
    created: 1798058647,
    livemode: false,
    data: {
      object: {
        id: "cs_test_b1kQpX0u8n2S",
        amount_total: 8450,
        currency: "eur",
        customer_details: { email: "customer@example.com", name: "Sample Customer", tax_exempt: "none" },
        metadata: { order: "10482", note: null },
        line_items: Array.from({ length: 40 }, (_, index) => ({
          sku: `MUG-${String(index + 1).padStart(3, "0")}`,
          quantity: (index % 3) + 1,
          price: 1200 + index * 35,
        })),
      },
    },
  }),
  deliveries: [
    {
      id: "dlv_1",
      app: "Orders",
      status: "needs-you",
      attempts: makeAttempts(0.4, [
        [0, 84, refused],
        [10, 91, refused],
        [60, 10_000, timedOut],
        [300, 212, unavailable],
        [1_800, 198, unavailable],
      ]),
    },
    {
      id: "dlv_2",
      app: "Warehouse",
      status: "delivered",
      attempts: makeAttempts(0.4, [[0, 212, ok]]),
    },
    {
      id: "dlv_3",
      app: "Emails",
      status: "retrying",
      attempts: makeAttempts(0.4, [
        [0, 10_000, timedOut],
        [30, 10_000, timedOut],
      ]),
      nextAttemptAt: at(360),
    },
  ],
};

export const longPayload = JSON.stringify({
  id: "evt_large",
  note: "One very long value with no spaces: " + "a1b2c3d4".repeat(60),
  items: Array.from({ length: 900 }, (_, index) => ({ position: index + 1, sku: `SKU-${index}` })),
});

const sources = [
  { source: "Stripe", types: ["checkout.session.completed", "invoice.paid", "charge.refunded"] },
  { source: "Shopify", types: ["orders/updated", "orders/create", "fulfillments/create"] },
  { source: "GitHub", types: ["push", "workflow_run.completed", "deployment_status"] },
  {
    source: "Warehouse partner with a rather long name",
    types: ["customer.subscription.pending_update_expired.with_an_unusually_long_name"],
  },
];

function pick<Item>(items: Item[], index: number): Item {
  return items[index % items.length] as Item;
}

function makeDelivery(id: string, app: string, status: DeliveryStatus, offset: number): Delivery {
  const results: Record<DeliveryStatus, [number, number, AttemptResult][]> = {
    delivered: [[0, 180, ok]],
    waiting: [],
    delivering: [],
    "not-sent": [],
    retrying: [[0, 10_000, timedOut]],
    "needs-you": [
      [0, 90, refused],
      [60, 204, unavailable],
      [600, 198, unavailable],
    ],
  };
  return {
    id,
    app,
    status,
    attempts: makeAttempts(offset, results[status]),
    nextAttemptAt: status === "retrying" ? at(offset + 40) : undefined,
  };
}

export const events: WebhookEvent[] = Array.from({ length: 320 }, (_, index) => {
  const { source, types } = pick(sources, index * 7 + (index >> 2));
  const type = pick(types, index);
  const orders: DeliveryStatus =
    index < 3 ? "waiting" : index % 9 === 4 ? "retrying" : index % 5 === 0 ? "needs-you" : "delivered";
  const offset = -index * 11;
  return {
    id: `evt_${index}`,
    source,
    type,
    receivedAt: at(offset),
    payload: JSON.stringify({ id: `evt_${index}`, type, source }),
    deliveries: [
      makeDelivery(`dlv_${index}_a`, "Orders", orders, offset),
      makeDelivery(`dlv_${index}_b`, "Warehouse", "delivered", offset),
    ],
  };
});
