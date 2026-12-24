"use client";

import { MAX_REPLAY_IDS, type DeliveryStatus, type EventFilter, type ReplayPreview, type ReplaySelection, type SavedEvent } from "@relaymark/shared";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { EventTable } from "@/components/events/event-table";
import { barPlace, RecoveryBar } from "@/components/events/recovery-bar";
import { useReplays } from "@/components/recovery/replays";
import { ResendButton } from "@/components/recovery/resend-button";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { SidePanel } from "@/components/ui/dialog";
import { Alert, EmptyState, LoadMore, RowsSkeleton } from "@/components/ui/feedback";
import { SearchInput } from "@/components/ui/field";
import { FilterPills } from "@/components/ui/filter-pills";
import { Icon } from "@/components/ui/icon";
import { Menu } from "@/components/ui/menu";
import { cx } from "@/lib/cx";
import { formatCount, formatNumber } from "@/lib/format";
import { explainFailure, sendRequest } from "@/lib/send-request";
import { LIVE_MS, useWhileVisible } from "@/lib/use-live";
import { useSettled } from "@/lib/use-settled";
import { getTitle, OpenedEvent, useEventDetails } from "./opened-event";
import { getEventHref } from "./find-events";
import { LoadFailure, RetryButton } from "./load-failure";
import { DashboardPage } from "./page";
import { RangeFilter, readMoment } from "./range-filter";
import { ScrollArea } from "./scroll-area";
import { useEvents } from "./use-events";
import { useWorkspace } from "./workspace/workspace";

const isRoomy = "(min-width: 80rem)";

function useIsRoomy() {
  return useSyncExternalStore(
    (listener) => {
      const query = matchMedia(isRoomy);
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    () => matchMedia(isRoomy).matches,
    () => false,
  );
}

// The address holds the filters and the opened event, so a link shows someone
// else the same thing. Opening an event is a step of its own, so the back button
// closes it.
function useAddress() {
  const params = useSearchParams();
  function change(next: Record<string, string | undefined>, isStep = false) {
    // Not the ones React holds: two quick changes would undo each other.
    const changed = new URLSearchParams(window.location.search);
    for (const [name, value] of Object.entries(next)) {
      if (value) changed.set(name, value);
      else changed.delete(name);
    }
    const address = changed.size > 0 ? `?${changed}` : window.location.pathname;
    if (isStep) window.history.pushState(null, "", address);
    else window.history.replaceState(null, "", address);
  }
  return { read: (name: string) => params.get(name) ?? undefined, change };
}

const filters: ["all" | EventFilter, string][] = [
  ["all", "All"],
  ["needs-you", "Needs you"],
  ["waiting", "On the way"],
  ["delivered", "Delivered"],
  ["not-sent", "Not sent"],
];

// What can be sent again while each filter is on. Under "Needs you", someone means
// the deliveries that Relaymark gave up on, not the ones it still tries.
const resendable: Record<"all" | EventFilter, DeliveryStatus[]> = {
  all: ["needs-you", "retrying"],
  "needs-you": ["needs-you"],
  waiting: ["retrying"],
  delivered: [],
  "not-sent": [],
};

const countDeliveries = (amount: number) => formatCount(amount, "delivery", "deliveries");

// How many deliveries fit the filters, also those of events that are not loaded.
// It counts only while someone is selecting.
function useMatching(selection: ReplaySelection | undefined): number {
  const [counted, setCounted] = useState<{ key: string; amount: number }>();
  const key = selection ? JSON.stringify(selection) : "";
  useWhileVisible(
    async (signal) => {
      if (!selection) return "done";
      const result = await sendRequest<ReplayPreview>("POST", "/api/replays/preview", { selection });
      if (!signal.aborted && !result.failure) setCounted({ key, amount: result.data.deliveries + result.data.disabled });
    },
    LIVE_MS,
    key,
  );
  return counted?.key === key ? counted.amount : 0;
}

type Selected = "all" | ReadonlySet<string>;
const nothing: Selected = new Set<string>();

interface ChoiceProps {
  label: string;
  all: string;
  options: { id: string; name: string }[];
  value: string | undefined;
  onChange: (id: string | undefined) => void;
}

function Choice({ label, all, options, value, onChange }: ChoiceProps) {
  const chosen = options.find(({ id }) => id === value);
  return (
    <Menu
      align="start"
      items={[
        { label: all, checked: !chosen, onSelect: () => onChange(undefined) },
        ...options.map(({ id, name }, index) => ({
          label: name,
          checked: id === value,
          startsGroup: index === 0,
          onSelect: () => onChange(id),
        })),
      ]}
      label={label}
      trigger={(props) => (
        <Button {...props} aria-label={`${label}: ${chosen?.name ?? all}`} size="sm" variant={chosen ? "secondary" : "ghost"}>
          <span className="max-w-32 truncate">{chosen?.name ?? all}</span>
          <Icon className="text-muted-foreground" name="chevronDown" size={14} />
        </Button>
      )}
    />
  );
}

// What to do when there is nothing to list. An empty project and a filter that
// matches nothing are different problems.
function NoEvents({ search, isFiltered, onReset }: { search: string; isFiltered: boolean; onReset: () => void }) {
  if (!isFiltered) {
    return (
      <EmptyState action={<ButtonLink href="/dashboard/sources">Go to sources</ButtonLink>} title="No events yet">
        Give a service its webhook URL. Each event it sends shows here within seconds.
      </EmptyState>
    );
  }
  return (
    <EmptyState action={<Button onClick={onReset}>Show all events</Button>} title={search ? `Nothing matches “${search}”` : "Nothing here"}>
      {search ? "Try a customer’s email address, or an order number such as 4490." : "No event fits these filters."}
    </EmptyState>
  );
}

export function EventList() {
  const { sources, destinations } = useWorkspace();
  const { read, change } = useAddress();
  const isRoomyNow = useIsRoomy();
  const list = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState(read("q") ?? "");

  const filter = filters.find(([value]) => value === read("status"))?.[0] ?? "all";
  // Someone may follow a link to a source or destination that is gone.
  const sourceId = sources.find(({ id }) => id === read("source"))?.id;
  const destinationId = destinations.find(({ id }) => id === read("to"))?.id;
  const from = readMoment(read("from"));
  const until = readMoment(read("until"));
  // Someone who chooses 12:54 sees the events of that minute too.
  const to = until && new Date(Date.parse(until) + 60_000).toISOString();
  const typed = useSettled(search.trim());

  const query = new URLSearchParams();
  if (sourceId) query.set("source", sourceId);
  if (destinationId) query.set("destination", destinationId);
  if (typed) query.set("q", typed);
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  if (filter !== "all") query.set("status", filter);
  const { page, isOld, failure, isLoadingMore, loadMore, retry } = useEvents(query.toString());
  const events = page?.events ?? [];
  const countAll = page ? Object.values(page.counts).reduce((sum, amount) => sum + amount, 0) : 0;
  const count = (value: "all" | EventFilter) => (value === "all" ? countAll : (page?.counts[value] ?? 0));

  // Only what can be sent again is ever selected. An event that arrives in the
  // meantime is no longer part of it.
  const { replay, dismiss } = useReplays();
  const [selected, setSelected] = useState(nothing);
  const getMissing = ({ deliveries }: SavedEvent) =>
    deliveries.filter(
      (delivery) => resendable[filter].includes(delivery.status) && (!destinationId || delivery.destinationId === destinationId),
    );
  const canSelect = (event: SavedEvent) => getMissing(event).length > 0;
  const selectedEvents = events.filter((event) => canSelect(event) && (selected === "all" || selected.has(event.id)));
  const deliveryIds = selectedEvents.flatMap((event) => getMissing(event).map(({ id }) => id));
  const everything: ReplaySelection = {
    filter: {
      sourceId,
      destinationId,
      search: typed || undefined,
      from,
      to,
      status: filter === "needs-you" ? "needs-you" : filter === "waiting" ? "retrying" : undefined,
    },
  };
  const matching = useMatching(selected === "all" || selectedEvents.length > 0 ? everything : undefined);
  const isSelecting = selected === "all" ? matching > 0 : selectedEvents.length > 0;

  const openedId = read("event");
  // The last one stays while the panel slides away.
  const [lastId, setLastId] = useState(openedId);
  if (openedId && openedId !== lastId) setLastId(openedId);
  const details = useEventDetails(lastId);
  const place = events.findIndex(({ id }) => id === openedId);
  const title = getTitle(events.find(({ id }) => id === lastId) ?? (details.isOld ? undefined : details.data));

  function narrow(next: Record<string, string | undefined>) {
    change(next);
    setSelected(nothing);
    list.current?.scrollTo({ top: 0 });
  }

  const open = (event: SavedEvent | undefined) => change({ event: event?.id }, event !== undefined && openedId === undefined);

  function step(by: 1 | -1) {
    const next = events[place + by];
    if (!openedId || place === -1 || !next) return;
    open(next);
    if (place + by >= events.length - 2) void loadMore();
    list.current?.querySelector(`[data-event="${next.id}"]`)?.scrollIntoView({ block: "nearest" });
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const isTyping = event.target instanceof Element && event.target.closest("input, textarea, [role=menu], [role=radiogroup]");
      if (isTyping || event.metaKey || event.ctrlKey || event.altKey || !openedId) return;
      if (event.key === "j") step(1);
      if (event.key === "k") step(-1);
      if (event.key === "Escape" && isRoomyNow && !document.querySelector("dialog[open], :popover-open")) open(undefined);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  const searchBox = {
    label: "Search events",
    placeholder: "Search events",
    value: search,
    onChange(next: string) {
      setSearch(next);
      narrow({ q: next });
    },
  };

  const steps = (
    <>
      <IconButton disabled={place <= 0} icon="arrowUp" label="Previous event (K)" onClick={() => step(-1)} size="sm" />
      <IconButton
        disabled={place === -1 || place === events.length - 1}
        icon="arrowDown"
        label="Next event (J)"
        onClick={() => step(1)}
        size="sm"
      />
    </>
  );

  let content: ReactNode;
  if (!page) {
    content = failure ? <LoadFailure failure={failure} onRetry={retry} /> : <div className="p-4 sm:p-5"><RowsSkeleton label="Loading events" rows={8} /></div>;
  } else if (events.length === 0) {
    content = (
      <div className="py-10">
        <NoEvents
          isFiltered={page.query !== ""}
          onReset={() => {
            setSearch("");
            narrow({ q: undefined, status: undefined, source: undefined, to: undefined, from: undefined, until: undefined });
          }}
          search={typed}
        />
      </div>
    );
  } else {
    content = (
      <>
        <EventTable
          events={events}
          getHref={getEventHref}
          onOpen={open}
          openedId={openedId}
          selection={
            events.some(canSelect) ? { ids: new Set(selectedEvents.map(({ id }) => id)), canSelect, onChange: setSelected } : undefined
          }
        />
        <div className="border-t px-4 py-3 sm:px-5">
          <LoadMore
            busy={isLoadingMore}
            noun="events"
            onLoadMore={() => void loadMore()}
            shown={events.length}
            total={Math.max(events.length, count(filter))}
          />
        </div>
      </>
    );
  }

  const isTooMany = selected !== "all" && deliveryIds.length > MAX_REPLAY_IDS;
  const selection = isSelecting
    ? {
        label:
          selected === "all"
            ? `All ${countDeliveries(matching)} selected`
            : `${formatCount(selectedEvents.length, "event")} selected${deliveryIds.length > selectedEvents.length ? `, ${countDeliveries(deliveryIds.length)}` : ""}`,
        actions: (
          <>
            {selected !== "all" && matching > deliveryIds.length && (
              <Button onClick={() => setSelected("all")} size="sm" variant="inverseGhost">
                Select all {countDeliveries(matching)}
              </Button>
            )}
            <Button onClick={() => setSelected(nothing)} size="sm" variant="inverseGhost">
              Clear
            </Button>
            {isTooMany ? (
              <span className="px-2.5 text-ui">At most {formatNumber(MAX_REPLAY_IDS)}, or all</span>
            ) : (
              <ResendButton
                onSent={() => {
                  setSelected(nothing);
                  retry();
                  details.retry();
                }}
                selection={selected === "all" ? everything : { deliveryIds }}
                size="sm"
                variant="inverse"
              >
                Resend
              </ResendButton>
            )}
          </>
        ),
      }
    : undefined;

  return (
    <DashboardPage
      actions={<SearchInput {...searchBox} className="w-60 max-md:hidden md:[&_input]:h-8" />}
      isFilled
      title="Events"
    >
      <div className="flex min-h-0 flex-1">
        <div className="relative flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-col gap-2 border-b px-4 py-2.5 sm:px-5">
            <SearchInput {...searchBox} className="md:hidden" />
            <div className="-mx-1 -my-2 flex min-w-0 items-center gap-2 scroll-fade-x overflow-x-auto px-1 py-2">
              <div className="shrink-0">
                <FilterPills
                  label="Status"
                  onChange={(next) => narrow({ status: next === "all" ? undefined : next })}
                  options={filters.map(([value, label]) => ({ value, label, count: count(value) }))}
                  value={filter}
                />
              </div>
              <span aria-hidden="true" className="h-4 shrink-0 border-l" />
              <Choice all="All sources" label="Source" onChange={(id) => narrow({ source: id })} options={sources} value={sourceId} />
              <Choice
                all="All destinations"
                label="Destination"
                onChange={(id) => narrow({ to: id })}
                options={destinations}
                value={destinationId}
              />
              <RangeFilter from={from} onChange={(range) => narrow(range)} until={until} />
            </div>
          </div>
          <ScrollArea className="min-h-0 flex-1 lg:overflow-y-auto lg:overscroll-contain" ref={list}>
            {page && failure && (
              <div className="px-4 pt-3 sm:px-5">
                <Alert action={<RetryButton failure={failure} onRetry={retry} size="sm" />} title={explainFailure(failure).title} tone="waiting">
                  These events may not be the latest. We keep trying.
                </Alert>
              </div>
            )}
            <div aria-busy={isOld} className={cx("transition-opacity duration-150", isOld && "opacity-60", (selection || replay) && "pb-20")}>
              {content}
            </div>
          </ScrollArea>
          <div className={barPlace}>
            <RecoveryBar onDismiss={dismiss} replay={replay} selection={selection} />
          </div>
        </div>
        {isRoomyNow && openedId && (
          <aside aria-label="Event" className="flex w-[27rem] shrink-0 flex-col border-l">
            <header className="flex shrink-0 items-start gap-1 pt-5 pr-3 pb-3 pl-5">
              <h2 className="min-w-0 flex-1 text-lg/6 font-medium tracking-[-0.015em] text-balance wrap-anywhere">{title}</h2>
              <div className="-mt-0.5 flex shrink-0">
                {steps}
                <IconButton icon="close" label="Close (Esc)" onClick={() => open(undefined)} size="sm" />
              </div>
            </header>
            <ScrollArea className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-8" key={openedId}>
              <OpenedEvent details={details} onOpen={open} />
            </ScrollArea>
          </aside>
        )}
        {!isRoomyNow && (
          <SidePanel onClose={() => open(undefined)} open={openedId !== undefined} title={title}>
            {lastId && <OpenedEvent details={details} key={lastId} onOpen={open} />}
          </SidePanel>
        )}
      </div>
    </DashboardPage>
  );
}
