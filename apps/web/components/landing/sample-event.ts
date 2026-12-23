import type { WebhookEvent } from "@/components/events/types";

export const payment: WebhookEvent = {
  id: "evt_sample",
  source: "Stripe",
  type: "checkout.session.completed",
  receivedAt: "2026-12-22T02:14:07Z",
  payload: JSON.stringify({ type: "checkout.session.completed", order: "10482", amount_total: 8450, currency: "eur" }),
  deliveries: [
    {
      id: "shop",
      app: "Shop app",
      status: "delivered",
      attempts: [
        {
          number: 1,
          startedAt: "2026-12-22T02:14:07Z",
          durationMs: 84,
          result: { kind: "no-response", reason: "Couldn’t connect" },
        },
        {
          number: 2,
          startedAt: "2026-12-22T02:19:07Z",
          durationMs: 212,
          result: { kind: "response", status: 503, body: "Service temporarily unavailable" },
        },
        {
          number: 3,
          startedAt: "2026-12-22T02:34:08Z",
          durationMs: 146,
          result: { kind: "response", status: 200, body: '{"received":true}' },
        },
      ],
    },
    {
      id: "warehouse",
      app: "Warehouse",
      status: "delivered",
      attempts: [
        {
          number: 1,
          startedAt: "2026-12-22T02:14:07Z",
          durationMs: 118,
          result: { kind: "response", status: 200, body: '{"received":true}' },
        },
      ],
    },
  ],
};
