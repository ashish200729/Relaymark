"use client";

import { useState } from "react";
import { AttemptHistory } from "@/components/events/attempt-history";
import { DeliveryPath } from "@/components/events/delivery-path";
import type { WebhookEvent } from "@/components/events/types";
import { cx } from "@/lib/cx";

const payment: WebhookEvent = {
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

export function EventStory() {
  const [selectedId, setSelectedId] = useState("shop");
  const selected = payment.deliveries.find((delivery) => delivery.id === selectedId);

  return (
    <section className="mx-auto w-full max-w-5xl scroll-mt-10 px-5 pt-14 pb-20 sm:pt-20 sm:pb-28" id="follow">
      <div className="reveal grid gap-5 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:items-end md:gap-12">
        <h2 className="text-3xl/[1.12] font-medium tracking-[-0.03em] sm:text-[2.75rem]/[1.1]">
          Follow one payment all the way through.
        </h2>
        <p className="text-soft-foreground md:pb-1">
          What arrived, where it went, and what came back each time. Choose an app to see its tries.
        </p>
      </div>
      <div className="reveal mt-12 rounded-2xl border bg-card">
        <div className="p-5 sm:p-8">
          <DeliveryPath event={payment} onSelect={(delivery) => setSelectedId(delivery.id)} selectedId={selectedId} />
        </div>
        <div className="border-t px-5 py-2 sm:px-8">
          {payment.deliveries.map((delivery) => (
            <div
              className={cx(
                "grid transition-[grid-template-rows,opacity,visibility] duration-[420ms] ease-out",
                delivery === selected ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr] opacity-0",
              )}
              key={delivery.id}
            >
              <div className="min-h-0 overflow-hidden">
                <h3 className="sr-only">Tries for {delivery.app}</h3>
                <AttemptHistory attempts={delivery.attempts} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
