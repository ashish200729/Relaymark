"use client";

import { useState } from "react";
import { Activity } from "@/components/dashboard/activity";
import { Health, HealthKey } from "@/components/dashboard/health";
import { Intro } from "@/components/dashboard/intro";
import { ProjectMark } from "@/components/dashboard/project-mark";
import { Route } from "@/components/dashboard/route";
import { useWorkspace, WorkspaceProvider } from "@/components/dashboard/workspace/workspace";
import { RouteMark, statusWords } from "@/components/events/route-mark";
import type { DeliveryStatus } from "@/components/events/types";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/dialog";
import { Menu } from "@/components/ui/menu";
import { DragHandle, SortableList } from "@/components/ui/sortable-list";
import { Example, Section } from "./section";

const now = Date.parse("2026-12-22T20:44:00Z");

const outcomes: DeliveryStatus[][] = [
  ["delivered"],
  ["delivered", "delivered"],
  ["retrying", "delivered"],
  ["needs-you", "delivered"],
  ["waiting", "retrying", "needs-you"],
];

function Figures() {
  const { events, incidents } = useWorkspace();
  return (
    <>
      <Example title="Activity" note="One day. The numbers above the chart are also its key. Point at a bar for its half hour.">
        <div className="rounded-2xl bg-card">
          <Activity events={events} incidents={incidents} />
        </div>
      </Example>
      <Example title="Route" note="Each line is drawn the way its events are doing.">
        <div className="rounded-2xl bg-card">
          <Route />
        </div>
      </Example>
      <Example title="Health" note="One day of a destination, a quarter of an hour at a time.">
        <Health destinationId="app" events={events} />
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
      <WorkspaceProvider app={{ name: "Shop app", url: null }} email="" now={now} projectName="Juniper Goods" sourceOrder={[]} sources={[]}>
        <Figures />
      </WorkspaceProvider>
    </Section>
  );
}
