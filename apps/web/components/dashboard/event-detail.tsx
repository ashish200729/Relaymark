"use client";

import type { SourceKind } from "@relaymark/shared";
import { useState, type ReactNode } from "react";
import { AttemptHistory } from "@/components/events/attempt-history";
import { describeDelivery } from "@/components/events/delivery-path";
import { EventTable } from "@/components/events/event-table";
import { PayloadViewer } from "@/components/events/payload-viewer";
import { RouteMark, statusWords } from "@/components/events/route-mark";
import { SourceGlyph } from "@/components/events/source-kinds";
import type { Delivery, EventSummary, WebhookEvent } from "@/components/events/types";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { DetailsList } from "@/components/ui/details-list";
import { Icon } from "@/components/ui/icon";
import { Segmented } from "@/components/ui/segmented";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { formatCount } from "@/lib/format";
import { panel } from "./intro";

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

function Nothing({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-border-strong px-4 py-3.5 text-ui">
      <p className="font-medium">{title}</p>
      <p className="text-pretty text-muted-foreground">{children}</p>
    </div>
  );
}

function DeliveryBlock({ delivery, onResend }: { delivery: Delivery; onResend?: () => void }) {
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
        {onResend && (
          <Button
            busyLabel="Sending…"
            onClick={onResend}
            size="sm"
            state={delivery.status === "waiting" ? "busy" : "idle"}
            variant={hasArrived ? "ghost" : "secondary"}
          >
            {hasArrived ? "Send again" : "Resend"}
          </Button>
        )}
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

function Received({ payload, payloadBytes, headers }: Pick<ShownEvent, "payload" | "payloadBytes" | "headers">) {
  const [view, setView] = useState<(typeof views)[number]["value"]>("data");
  return (
    <Block end={<Segmented label="What to show" onChange={setView} options={views} value={view} />} title="What arrived">
      {view === "data" ? (
        <PayloadViewer bytes={payloadBytes} payload={payload} />
      ) : (
        <div className="rounded-xl border px-4 font-mono text-xs [&_dl]:text-xs">
          <DetailsList items={Object.entries(headers).map(([label, value]) => ({ label, value }))} />
        </div>
      )}
    </Block>
  );
}

// Both an event that really arrived and a sample look like this.
export interface ShownEvent extends WebhookEvent {
  kind: SourceKind;
  customer?: string | null;
  reference?: string | null;
  // What the service calls it.
  externalId?: string | null;
  headers: Record<string, string>;
  payloadBytes?: number;
}

interface EventDetailProps<Related extends EventSummary> {
  event: ShownEvent;
  related: Related[];
  getHref: (event: Related) => string;
  onOpen: (event: Related) => void;
  // Without it, nothing can be sent again.
  onResend?: (delivery: Delivery) => void;
}

// Everything about one event: where it went, what came back each time, and
// what it said.
export function EventDetail<Related extends EventSummary>({ event, related, getHref, onOpen, onResend }: EventDetailProps<Related>) {
  const { deliveries, externalId } = event;
  const waiting = deliveries.filter(({ status }) => status === "waiting").length;
  const isUntried = !onResend && waiting > 0 && deliveries.every(({ attempts }) => attempts.length === 0);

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
      <Block title="Where it goes">
        {deliveries.length > 0 ? (
          <ul className={panel}>
            {deliveries.map((delivery) => (
              <DeliveryBlock delivery={delivery} key={delivery.id} onResend={onResend && (() => onResend(delivery))} />
            ))}
          </ul>
        ) : (
          <Nothing title="Nowhere">It is saved, but {event.source} had no enabled destination when it arrived.</Nothing>
        )}
      </Block>
      {isUntried && (
        <Block title="Tries">
          <Nothing title="No tries yet">
            Relaymark does not deliver events yet. This one is saved, and waits for {formatCount(waiting, "destination")}. Each try
            and its answer will show here.
          </Nothing>
        </Block>
      )}
      {related.length > 0 && (
        <Block title={`More about ${event.reference?.replace(/^Order/, "order")}`}>
          <div className={panel}>
            <EventTable events={related} getHref={getHref} hidesHeader onOpen={onOpen} />
          </div>
        </Block>
      )}
      <Received headers={event.headers} key={event.id} payload={event.payload} payloadBytes={event.payloadBytes} />
      <div className="flex items-center justify-between gap-3 border-t pt-3 text-xs text-muted-foreground">
        <span className="min-w-0 truncate font-mono">{externalId ?? event.id}</span>
        <CopyButton label="Copy ID" text={externalId ?? event.id} />
      </div>
    </div>
  );
}
