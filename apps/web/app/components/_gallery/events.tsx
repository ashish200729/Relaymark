"use client";

import type { DeliveryStatus, Source } from "@relaymark/shared";
import { useEffect, useState } from "react";
import { AttemptHistory } from "@/components/events/attempt-history";
import { DeliveryPath } from "@/components/events/delivery-path";
import { EventTable } from "@/components/events/event-table";
import { PayloadViewer } from "@/components/events/payload-viewer";
import { RecoveryBar } from "@/components/events/recovery-bar";
import { RouteMap } from "@/components/events/route-map";
import { SourceSignal } from "@/components/events/source-signal";
import { getMostUrgentStatus, type WebhookEvent } from "@/components/events/types";
import { Button } from "@/components/ui/button";
import { SidePanel } from "@/components/ui/dialog";
import { EmptyState, LoadMore } from "@/components/ui/feedback";
import { SearchInput } from "@/components/ui/field";
import { FilterPills } from "@/components/ui/filter-pills";
import { useToast } from "@/components/ui/toast";
import { formatCount } from "@/lib/format";
import { events, longPayload, paymentEvent } from "./sample-events";
import { Example, Section } from "./section";

const signal: Source = { id: "", kind: "stripe", name: null, address: "", hasSecret: true, isConnected: false, isSimulated: false, lastRefusal: null };
const signals: Source[] = [
  signal,
  { ...signal, isConnected: true },
  { ...signal, lastRefusal: { at: "2026-12-22T20:42:00Z", reason: "bad-signature" } },
];

const PAGE_SIZE = 8;

type Filter = DeliveryStatus | "all";

const filterLabels: [Filter, string][] = [
  ["all", "All"],
  ["needs-you", "Needs you"],
  ["retrying", "Retrying"],
  ["delivering", "Sending"],
  ["waiting", "Waiting"],
  ["delivered", "Delivered"],
  ["not-sent", "Not sent"],
];

const hasStatus = (event: WebhookEvent, filter: Filter) =>
  filter === "all" || getMostUrgentStatus(event.deliveries) === filter;

function EventList() {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE_SIZE);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  const [opened, setOpened] = useState<WebhookEvent>();
  const [panelOpen, setPanelOpen] = useState(false);
  const showToast = useToast();

  const found = events.filter((event) => `${event.type} ${event.source}`.toLowerCase().includes(search.toLowerCase()));
  const matching = found.filter((event) => hasStatus(event, filter));

  useEffect(() => {
    if (!progress) return;
    const timer = setTimeout(() => {
      if (progress.done < progress.total) {
        const step = Math.ceil(progress.total / 12);
        setProgress({ ...progress, done: Math.min(progress.done + step, progress.total) });
      } else {
        setProgress(undefined);
        setSelectedIds(new Set());
        showToast({ title: `Sample: ${formatCount(progress.total, "event")} resent` });
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [progress, showToast]);

  function changeFilter(next: Filter) {
    setFilter(next);
    setShown(PAGE_SIZE);
    setSelectedIds(new Set());
  }

  function changeSearch(next: string) {
    setSearch(next);
    setShown(PAGE_SIZE);
    setSelectedIds(new Set());
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <FilterPills
          label="Filter events by status"
          onChange={changeFilter}
          options={filterLabels.map(([value, label]) => ({
            value,
            label,
            count: found.filter((event) => hasStatus(event, value)).length,
          }))}
          value={filter}
        />
        <SearchInput
          className="md:w-60"
          label="Search sample events"
          onChange={changeSearch}
          placeholder="Search events"
          value={search}
        />
      </div>
      {matching.length > 0 ? (
        <>
          <div className="overflow-hidden rounded-2xl border bg-card">
            <EventTable
              events={matching.slice(0, shown)}
              getHref={() => "#events"}
              onOpen={(event) => {
                setOpened(event);
                setPanelOpen(true);
              }}
              selection={{ ids: selectedIds, onChange: setSelectedIds }}
            />
          </div>
          <LoadMore
            noun="events"
            onLoadMore={() => setShown(shown + 50)}
            shown={Math.min(shown, matching.length)}
            total={matching.length}
          />
        </>
      ) : (
        <div className="rounded-xl border bg-card">
          <EmptyState
            action={
              <Button
                onClick={() => {
                  changeSearch("");
                  setFilter("all");
                }}
              >
                Show all events
              </Button>
            }
            title={search ? `Nothing matches “${search}”` : "Nothing here"}
          >
            Try an event name such as invoice.paid, or a source such as Shopify.
          </EmptyState>
        </div>
      )}
      <RecoveryBar
        matching={matching.length}
        onClear={() => setSelectedIds(new Set())}
        onResend={() => setProgress({ done: 0, total: selectedIds.size })}
        onSelectAll={() => setSelectedIds(new Set(matching.map((event) => event.id)))}
        progress={progress}
        selected={selectedIds.size}
      />
      <SidePanel onClose={() => setPanelOpen(false)} open={panelOpen} title={opened?.type ?? "Event"}>
        {opened && (
          <div className="flex flex-col gap-6">
            <DeliveryPath event={opened} />
            <PayloadViewer key={opened.id} payload={opened.payload} />
          </div>
        )}
      </SidePanel>
    </div>
  );
}

export function Events() {
  const [selectedId, setSelectedId] = useState("dlv_1");
  const selected = paymentEvent.deliveries.find((delivery) => delivery.id === selectedId);

  return (
    <Section id="events" title="Events">
      <Example
        title="Delivery path"
        note="One event, three apps, three outcomes. Choose an app to see its tries. A solid line arrived, a dashed one is still trying, and a stopped one never got there."
      >
        <DeliveryPath event={paymentEvent} onSelect={(delivery) => setSelectedId(delivery.id)} selectedId={selectedId} />
      </Example>
      <Example title="Source signal" note="What we last heard from a source.">
        <div className="flex flex-col gap-3">
          {signals.map((source, index) => (
            <SourceSignal key={index} source={source} />
          ))}
        </div>
      </Example>
      <Example title="Route map" note="Where events come from and go to. A line is dotted until something has come that way.">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div className="rounded-2xl border bg-card p-6">
            <RouteMap projectName="" sources={[]} />
          </div>
          <div className="rounded-2xl border bg-card p-6">
            <RouteMap
              app={{ name: "A shop app with a very long name that does not fit", isReady: true }}
              projectName="Juniper Goods"
              sources={[
                { kind: "stripe", isConnected: true },
                { kind: "shopify", isConnected: false },
                { kind: "github", isConnected: true },
                { kind: "custom", isConnected: false },
              ]}
            />
          </div>
        </div>
      </Example>
      <div className="grid gap-10 lg:grid-cols-2">
        <Example title={`Tries for ${selected?.app ?? ""}`}>
          <div className="rounded-xl border bg-card px-4 py-1">
            <AttemptHistory attempts={selected?.attempts ?? []} key={selectedId} nextAttemptAt={selected?.nextAttemptAt} />
          </div>
        </Example>
        <Example title="Event data">
          <PayloadViewer payload={paymentEvent.payload} />
        </Example>
      </div>
      <Example
        title="Event list and recovery"
        note="320 sample events. Select some, or all of them, then resend. Nothing here is really sent."
      >
        <EventList />
      </Example>
      <Example title="Difficult data" note="3,600 lines, one very long value, an event that is not JSON, and an empty one.">
        <div className="flex flex-col gap-4">
          <PayloadViewer payload={longPayload} />
          <PayloadViewer payload="order=10482&status=paid&total=84.50" />
          <PayloadViewer payload="" />
        </div>
      </Example>
    </Section>
  );
}
