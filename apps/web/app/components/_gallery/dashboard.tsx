"use client";

import {
  checkName,
  type Connections,
  type DeliveryStatus,
  type Destination,
  type DestinationHealth,
  type Notification,
  type OpenIncident,
  type TestResult,
} from "@relaymark/shared";
import { useState } from "react";
import { Activity } from "@/components/dashboard/activity";
import { ConnectionRow } from "@/components/dashboard/connection-row";
import { ConnectionSwitches } from "@/components/dashboard/connection-switches";
import { DestinationMark, getDestinationState } from "@/components/dashboard/destinations";
import { Health, HealthKey } from "@/components/dashboard/health";
import { Intro } from "@/components/dashboard/intro";
import { ProjectMark } from "@/components/dashboard/project-mark";
import { Route } from "@/components/dashboard/route";
import { SavedField } from "@/components/dashboard/saved-field";
import { TestAnswer } from "@/components/dashboard/test-answer";
import { SamplesProvider, useSamples } from "@/components/dashboard/workspace/samples";
import { WorkspaceProvider } from "@/components/dashboard/workspace/workspace";
import { RouteMark, statusWords } from "@/components/events/route-mark";
import { NotificationList } from "@/components/notifications/list";
import { HealthTable } from "@/components/overview/destination-health";
import { Figures } from "@/components/overview/figures";
import { OpenIncidents } from "@/components/overview/open-incidents";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/dialog";
import { Menu } from "@/components/ui/menu";
import { DragHandle, SortableList } from "@/components/ui/sortable-list";
import { countDay } from "./count-day";
import { Example, Section } from "./section";

const now = Date.parse("2026-12-22T20:44:00Z");

const tests = {
  worked: { at: "2026-12-22T20:41:00Z", durationMs: 84, result: { kind: "response", status: 200, body: '{"received":true}' } },
  failed: { at: "2026-12-22T20:42:00Z", durationMs: 31, result: { kind: "response", status: 404, body: "<h1>Not Found</h1>" } },
} satisfies Record<string, TestResult>;

const destination = (id: string, name: string, changes: Partial<Destination> = {}): Destination => ({
  id,
  name,
  url: `https://${id}.example.com/webhooks`,
  isEnabled: true,
  retryHours: 24,
  behaviour: "works",
  lastTest: null,
  ...changes,
});

const connections: Connections = {
  sources: (["stripe", "shopify", "github", "custom"] as const).map((kind) => ({
    id: kind,
    kind,
    name: kind === "custom" ? "Warehouse scanner" : null,
    address: `https://relaymark.example/in/${kind}`,
    hasSecret: true,
    isConnected: true,
    lastRefusal: null,
    isSimulated: false,
    isEnabled: true,
    destinationIds: kind === "github" ? ["shop"] : ["shop", "fulfilment"],
  })),
  destinations: [
    destination("shop", "Shop app", { lastTest: tests.worked }),
    destination("fulfilment", "Fulfilment", { lastTest: tests.failed }),
    destination("test", "Test app", { url: null }),
    destination("old", "The old shop, before we moved", { isEnabled: false }),
  ],
};

const idle = { needsYou: 0, retrying: 0, waiting: 0, delivered: 0 };
const health: DestinationHealth[] = [
  { ...idle, id: "shop", delivered: 214, tries: 214, accepted: 214, typicalMs: 84, lastAnswer: tests.worked },
  { ...idle, id: "fulfilment", needsYou: 4, retrying: 12, delivered: 171, tries: 260, accepted: 171, typicalMs: 1_240, lastAnswer: tests.failed },
];

const incident: OpenIncident = {
  id: "outage",
  status: "active",
  destination: "Fulfilment",
  startedAt: "2026-12-22T20:10:00Z",
  affected: 27,
  waiting: 12,
  needsYou: 4,
  isSimulated: false,
};
const openIncidents: OpenIncident[] = [
  incident,
  { ...incident, id: "hiccup", status: "recovering", destination: "Test app", startedAt: "2026-12-22T19:02:00Z", affected: 3, waiting: 1, needsYou: 0, isSimulated: true },
];

const notification: Notification = {
  id: "outage",
  kind: "outage",
  at: "2026-12-22T20:11:00Z",
  isRead: true,
  incidentId: "outage",
  destination: "Fulfilment",
  isSimulated: false,
  affected: 27,
  arrived: 11,
  needsYou: 0,
};
const notifications: Notification[] = [
  { ...notification, id: "gave-up", kind: "needs-you", at: "2026-12-22T20:40:00Z", isRead: false, needsYou: 4 },
  notification,
  { ...notification, id: "over", kind: "resolved", destination: "Test app", at: "2026-12-22T18:30:00Z", isSimulated: true, affected: 3, arrived: 3 },
];

const outcomes: DeliveryStatus[][] = [
  ["delivered"],
  ["delivered", "delivered"],
  ["delivering", "delivered"],
  ["retrying", "delivered"],
  ["needs-you", "delivered"],
  ["waiting", "retrying", "needs-you"],
  ["not-sent"],
];

function Project() {
  const { events } = useSamples();
  const day = countDay(events, now);
  return (
    <>
      <Example title="Destinations" note="Sources have the same rows. Only what needs someone has a colour.">
        <ul className="overflow-hidden rounded-2xl border">
          {connections.destinations.map((each) => (
            <li className="group/row" key={each.id}>
              <ConnectionRow
                actions={<Button size="sm">Send test</Button>}
                detail={each.url ?? "Our test app"}
                href="#dashboard"
                isEnabled={each.isEnabled}
                mark={<DestinationMark destination={each} />}
                name={each.name}
                state={getDestinationState(each, health.find(({ id }) => id === each.id))}
              />
            </li>
          ))}
        </ul>
      </Example>
      <div className="grid gap-10 sm:grid-cols-2">
        <Example title="Test answer" note="What came back, and what to do about it.">
          <div className="flex flex-col gap-3">
            <TestAnswer test={tests.worked} />
            <TestAnswer test={tests.failed} />
          </div>
        </Example>
        <Example title="Changes that save themselves" note="A switch goes back when saving fails. This one cannot save, so it does.">
          <ConnectionSwitches
            connections={[{ sourceId: "stripe", destinationId: "shop", isConnected: true, name: "Shop app", detail: "https://shop.example.com/webhooks" }]}
            label="Sample destinations"
          />
          <div className="mt-5">
            <SavedField check={checkName} label="Name" save={() => Promise.resolve(undefined)} saved="Shop app" />
          </div>
        </Example>
      </div>
      <Example title="Figures" note="Deliveries and events are different things, so each number says what it counts.">
        <div className="rounded-2xl bg-card">
          <Figures deliveries={{ needsYou: 4, retrying: 12, waiting: 1, delivered: 385 }} events={240} />
        </div>
      </Example>
      <div className="grid gap-10 lg:grid-cols-2">
        <Example title="Active incidents" note="The most urgent one first.">
          <div className="rounded-2xl bg-card">
            <OpenIncidents items={openIncidents} />
          </div>
        </Example>
        <Example title="Notifications" note="A dot marks a new one. Only what is still open has a colour.">
          <div className="overflow-hidden rounded-2xl border bg-card">
            <NotificationList isNew={({ isRead }) => !isRead} items={notifications} />
          </div>
        </Example>
      </div>
      <Example title="Activity" note="One day of events. Point at a bar for its half hour.">
        <div className="rounded-2xl bg-card">
          <Activity day={day} />
        </div>
      </Example>
      <Example title="Route" note="Each line is drawn the way its events are doing.">
        <div className="rounded-2xl bg-card">
          <Route day={day} health={health} />
        </div>
      </Example>
      <Example title="Destination health" note="What each destination really answered in the last 24 hours.">
        <div className="rounded-2xl bg-card">
          <HealthTable destinations={connections.destinations} health={health} />
        </div>
      </Example>
      <Example title="Health" note="One day of a destination, a quarter of an hour at a time.">
        <Health destinationId="shop" events={events} />
        <div className="mt-3">
          <HealthKey />
        </div>
      </Example>
    </>
  );
}

const first = ["Stripe", "Shopify", "GitHub", "Warehouse"].map((label) => ({ id: label, label }));

function Order() {
  const [items, setItems] = useState(first);
  return (
    <SortableList items={items} label="Sample sources" onReorder={setItems}>
      {({ label }) => (
        <div className="flex h-10 items-center justify-between rounded-lg bg-card pr-2 pl-3 text-ui font-medium">
          {label}
          <DragHandle />
        </div>
      )}
    </SortableList>
  );
}

export function Dashboard() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Section id="dashboard" title="Dashboard">
      <Example title="Page title" note="The one thing to know, then the rest in a quieter voice.">
        <Intro rest="Everything else arrived." title="27 events have not reached Shop app.">
          They are all saved, so you can send them again once it is fixed.
        </Intro>
      </Example>
      <Example title="Route mark" note="Our logo with an event’s own ending. How each branch stops says what happened.">
        <ul className="flex flex-wrap gap-x-8 gap-y-3 text-ui">
          {outcomes.map((statuses) => (
            <li className="flex items-center gap-2" key={statuses.join()}>
              <RouteMark deliveries={statuses.map((status, index) => ({ id: String(index), app: "", status, attempts: [] }))} />
              {statuses.map((status) => statusWords[status].label).join(", ")}
            </li>
          ))}
        </ul>
      </Example>
      <div className="grid gap-10 sm:grid-cols-3">
        <Example title="Fitted menu" note="Exactly as wide as its button.">
          <Menu
            align="start"
            isFitted
            items={[
              { label: "Juniper Goods", mark: <ProjectMark name="Juniper Goods" />, detail: "4 sources, 2 destinations", checked: true },
              { label: "Project settings", icon: "settings", startsGroup: true },
              { label: "New project", icon: "plus", hint: "One for now", disabled: true },
            ]}
            label="Sample project"
            trigger={(props) => (
              <Button {...props} className="w-full">
                Juniper Goods
              </Button>
            )}
          />
        </Example>
        <Example title="Order by dragging" note="Or with Alt and the arrow keys.">
          <Order />
        </Example>
        <Example title="Drawer" note="The sidebar on narrow screens.">
          <Button onClick={() => setIsOpen(true)}>Open the drawer</Button>
          <Drawer label="Sample drawer" onClose={() => setIsOpen(false)} open={isOpen}>
            <p className="p-5 text-sm">Press outside it, or Escape, to close.</p>
          </Drawer>
        </Example>
      </div>
      <WorkspaceProvider connections={connections} email="" isSample projectName="Juniper Goods" sourceOrder={[]}>
        <SamplesProvider now={now}>
          <Project />
        </SamplesProvider>
      </WorkspaceProvider>
    </Section>
  );
}
