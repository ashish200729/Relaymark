"use client";

import type { Connections, DeliveryStatus, Destination, PlaygroundProgress } from "@relaymark/shared";
import { useState } from "react";
import { WorkspaceProvider } from "@/components/dashboard/workspace/workspace";
import { Composer } from "@/components/playground/composer";
import { Scenarios } from "@/components/playground/scenarios";
import { TestApp } from "@/components/playground/test-app";
import { Example, Section } from "./section";

const testApp = (id: string, name: string, behaviour: Destination["behaviour"]): Destination => ({
  id,
  name,
  url: null,
  isEnabled: true,
  retryHours: 24,
  behaviour,
  lastTest: null,
});

const apps = [testApp("shop", "Test shop", "offline"), testApp("emails", "Test emails", "works"), testApp("search", "Test search", "works")];
const connections: Connections = { sources: [], destinations: apps };

type Counts = PlaygroundProgress["destinations"][number];
const none: Record<DeliveryStatus, number> = { "needs-you": 0, retrying: 0, delivering: 0, waiting: 0, delivered: 0, "not-sent": 0 };
const counts: Record<string, Counts | undefined> = {
  shop: { id: "shop", deliveries: { ...none, delivered: 24, retrying: 10, "needs-you": 2 }, nextAttemptAt: "2026-12-22T20:44:10Z" },
  emails: { id: "emails", deliveries: { ...none, delivered: 30, delivering: 5, waiting: 1 }, nextAttemptAt: null },
};

export function Playground() {
  const [runningId, setRunningId] = useState<string>();
  const run = ({ id }: { id: string }) => {
    setRunningId(id);
    setTimeout(() => setRunningId(undefined), 1_500);
  };
  return (
    <Section id="playground" title="Playground">
      <WorkspaceProvider connections={connections} email="" isSample projectName="Juniper Goods" sourceOrder={[]}>
        <Example title="Scenarios" note="One press each. Here they only show that they are busy.">
          <Scenarios hasGivenUp={false} apps={apps.slice(0, 2)} onRun={run} runningId={runningId} />
        </Example>
        <Example title="Test app" note="How it answers, how far its events are, and what happens next.">
          <ul className="grid gap-3 md:grid-cols-2">
            {apps.map((app) => (
              <TestApp app={app} counts={counts[app.id]} key={app.id} />
            ))}
          </ul>
        </Example>
        <Example title="Composer" note="JSON is checked before it is sent.">
          <div className="max-w-84">
            <Composer isBusy={runningId !== undefined} isRunning={runningId === "own"} onRun={run} source={undefined} />
          </div>
        </Example>
      </WorkspaceProvider>
    </Section>
  );
}
