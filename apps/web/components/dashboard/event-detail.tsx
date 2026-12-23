"use client";

import { useState, type ReactNode } from "react";
import { AttemptHistory } from "@/components/events/attempt-history";
import { describeDelivery } from "@/components/events/delivery-path";
import { EventTable } from "@/components/events/event-table";
import { PayloadViewer } from "@/components/events/payload-viewer";
import { RouteMark, statusWords } from "@/components/events/route-mark";
import { SourceGlyph } from "@/components/events/source-kinds";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { DetailsList } from "@/components/ui/details-list";
import { Icon } from "@/components/ui/icon";
import { Segmented } from "@/components/ui/segmented";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { getEventHref } from "./find-events";
import { panel } from "./intro";
import type { DashboardDelivery, DashboardEvent } from "./workspace/types";
import { useWorkspace } from "./workspace/workspace";

function Block({ title, end, children }: { title: string; end?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="mb-2.5 flex min-h-7 items-center justify-between gap-3">
        <h3 className="text-ui font-medium">{title}</h3>
        {end}
      </div>
      {children}
    </section>
  );
}

function DeliveryBlock({ event, delivery }: { event: DashboardEvent; delivery: DashboardDelivery }) {
  const { resend } = useWorkspace();
  const { label, className } = statusWords[delivery.status];
  const hasArrived = delivery.status === "delivered";
  // What someone chose to see stays as they left it while tries come in.
  const [isOpen, setIsOpen] = useState(!hasArrived);

  return (
    <li className="border-t first:border-t-0">
      <div className="flex items-center gap-3 py-3 pr-3 pl-4">
        <RouteMark deliveries={[delivery]} />
        <div className="min-w-0 flex-1 text-ui">
          <p className="truncate font-medium">
            {delivery.app} <span className={cx("ml-1", className)}>{label}</span>
          </p>
          <p className="text-muted-foreground">{describeDelivery(delivery)}</p>
        </div>
        <Button
          busyLabel="Sending…"
          onClick={() => resend([event], delivery.destinationId)}
          size="sm"
          state={delivery.status === "waiting" ? "busy" : "idle"}
          variant={hasArrived ? "ghost" : "secondary"}
        >
          {hasArrived ? "Send again" : "Resend"}
        </Button>
      </div>
      {delivery.attempts.length > 0 && (
        <details
          className="group border-t"
          onToggle={(change) => setIsOpen(change.currentTarget.open)}
          open={isOpen}
        >
          <summary className="flex h-9 cursor-pointer list-none items-center gap-1.5 px-4 text-xs text-muted-foreground hover:text-foreground focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
            <Icon className="transition-transform duration-150 group-open:rotate-90" name="chevronRight" size={12} />
            {delivery.attempts.length === 1 ? "What came back" : `All ${delivery.attempts.length} tries`}
          </summary>
          <div className="px-4 pb-1">
            <AttemptHistory attempts={delivery.attempts} />
          </div>
        </details>
      )}
    </li>
  );
}

const views = [
  { value: "data", label: "Data" },
  { value: "headers", label: "Headers" },
] as const;

function Received({ event }: { event: DashboardEvent }) {
  const [view, setView] = useState<(typeof views)[number]["value"]>("data");
  return (
    <Block end={<Segmented label="What to show" onChange={setView} options={views} value={view} />} title="What arrived">
      {view === "data" ? (
        <PayloadViewer payload={event.payload} />
      ) : (
        <div className="rounded-xl border px-4 font-mono text-xs [&_dl]:text-xs">
          <DetailsList items={Object.entries(event.headers).map(([label, value]) => ({ label, value }))} />
        </div>
      )}
    </Block>
  );
}

// Everything about one event: where it went, what came back each time, and
// what it said.
export function EventDetail({ event, onOpen }: { event: DashboardEvent; onOpen: (event: DashboardEvent) => void }) {
  const { events } = useWorkspace();
  const related = event.reference
    ? events.filter(({ id, reference, isTest }) => reference === event.reference && id !== event.id && isTest === event.isTest).slice(0, 5)
    : [];

  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-col gap-1 text-ui text-muted-foreground">
        <p className="flex items-center gap-2">
          <SourceGlyph className="size-3.5" kind={event.kind} />
          <span>
            {event.source}, <Time iso={event.receivedAt} withDate />
          </span>
        </p>
        <p className="font-mono text-xs/5 wrap-anywhere">{event.type}</p>
        {event.customer && <p className="wrap-anywhere">{event.customer}</p>}
      </div>
      <Block title="Where it went">
        <ul className={panel}>
          {event.deliveries.map((delivery) => (
            <DeliveryBlock delivery={delivery} event={event} key={delivery.id} />
          ))}
        </ul>
      </Block>
      {related.length > 0 && (
        <Block title={`More about ${event.reference?.replace(/^Order/, "order")}`}>
          <div className={panel}>
            <EventTable events={related} getHref={getEventHref} hidesHeader onOpen={onOpen} />
          </div>
        </Block>
      )}
      <Received event={event} key={event.id} />
      <div className="flex items-center justify-between gap-3 border-t pt-3 text-xs text-muted-foreground">
        <span className="min-w-0 truncate font-mono">{event.id}</span>
        <CopyButton label="Copy ID" text={event.id} />
      </div>
    </div>
  );
}
