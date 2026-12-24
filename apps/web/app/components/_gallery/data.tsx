"use client";

import { useState } from "react";
import { StatusBadge } from "@/components/events/status-badge";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, RowsSkeleton } from "@/components/ui/feedback";
import { Tabs } from "@/components/ui/tabs";
import { Example, Section } from "./section";

const tabs = [
  { value: "events", label: "Events", count: 1204 },
  { value: "apps", label: "Apps", count: 3 },
  { value: "sources", label: "Sources", count: 0 },
] as const;

export function Data() {
  const [tab, setTab] = useState<(typeof tabs)[number]["value"]>("events");

  return (
    <Section id="data" title="Status and feedback">
      <Example title="Status" note="Each state has its own icon, so none depends on colour alone.">
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status="needs-you" />
          <StatusBadge status="retrying" />
          <StatusBadge status="delivering" />
          <StatusBadge status="waiting" />
          <StatusBadge status="delivered" />
          <StatusBadge status="not-sent" />
        </div>
      </Example>
      <Example title="Alerts" note="These stay on screen until the problem is gone.">
        <div className="flex flex-col gap-3">
          <Alert
            action={
              <Button size="sm" variant="primary">
                Resend 14 events
              </Button>
            }
            title="Orders is answering again"
            tone="attention"
          >
            14 events are still waiting for you. We stopped trying after 36 minutes.
          </Alert>
          <Alert title="Emails is slow" tone="waiting">
            2 events are being retried. You don’t need to do anything yet.
          </Alert>
          <Alert title="All 312 events were delivered" tone="neutral" />
        </div>
      </Example>
      <Example title="Tabs" note="Use the arrow keys to move between them.">
        <Tabs label="Sample views" onChange={setTab} tabs={tabs} value={tab}>
          <p className="text-sm text-soft-foreground">
            {tab === "sources" ? "No sources yet." : `The ${tab} view goes here.`}
          </p>
        </Tabs>
      </Example>
      <div className="grid gap-10 lg:grid-cols-2">
        <Example title="Nothing yet">
          <div className="rounded-xl border bg-card">
            <EmptyState action={<Button variant="primary">Send a sample event</Button>} title="No events yet">
              Point Stripe, Shopify or GitHub at your Relaymark address, or try it with a sample first.
            </EmptyState>
          </div>
        </Example>
        <Example title="Loading">
          <RowsSkeleton label="Loading events" rows={4} />
        </Example>
      </div>
    </Section>
  );
}
