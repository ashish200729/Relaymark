"use client";

import type { DeliveryStatus, EventDetails, EventFilter, SavedEvent } from "@relaymark/shared";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { EventTable } from "@/components/events/event-table";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { SidePanel } from "@/components/ui/dialog";
import { Alert, EmptyState, LoadMore, RowsSkeleton } from "@/components/ui/feedback";
import { SearchInput } from "@/components/ui/field";
import { FilterPills } from "@/components/ui/filter-pills";
import { Icon } from "@/components/ui/icon";
import { Menu } from "@/components/ui/menu";
import { cx } from "@/lib/cx";
import { explainFailure } from "@/lib/send-request";
import { LIVE_MS, useLive, type Live } from "@/lib/use-live";
import { useSettled } from "@/lib/use-settled";
import { EventDetail } from "./event-detail";
import { getEventHref } from "./find-events";
import { LoadFailure } from "./load-failure";
import { DashboardPage } from "./page";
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
// else the same thing, and the back button works.
function useAddress() {
  const params = useSearchParams();
  function change(next: Record<string, string | undefined>) {
    // Not the ones React holds: two quick changes would undo each other.
    const changed = new URLSearchParams(window.location.search);
    for (const [name, value] of Object.entries(next)) {
      if (value) changed.set(name, value);
      else changed.delete(name);
    }
    window.history.replaceState(null, "", changed.size > 0 ? `?${changed}` : window.location.pathname);
  }
  return { read: (name: string) => params.get(name) ?? undefined, change };
}

const filters: ["all" | EventFilter, string][] = [
  ["all", "All"],
  ["needs-you", "Needs you"],
  ["waiting", "Waiting"],
  ["delivered", "Delivered"],
  ["not-sent", "Not sent"],
];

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

const getTitle = (event: Pick<SavedEvent, "summary" | "type"> | undefined) => event?.summary ?? event?.type ?? "Event";

const isOpen = ({ status }: { status: DeliveryStatus }) => status === "waiting" || status === "delivering" || status === "retrying";
const hasEnded = ({ deliveries }: EventDetails) => !deliveries.some(isOpen);

// One event in full. The list only knows the short version, so this reads the rest.
function OpenedEvent({ details, onOpen }: { details: Live<EventDetails>; onOpen: (event: SavedEvent) => void }) {
  const { destinations } = useWorkspace();
  const { data, isOld, failure, retry } = details;
  if (data && !isOld) {
    const isDisabled = (id: string | null) => destinations.some((destination) => destination.id === id && !destination.isEnabled);
    const deliveries = data.deliveries.map((delivery) => ({ ...delivery, isPaused: isOpen(delivery) && isDisabled(delivery.destinationId) }));
    return <EventDetail event={{ ...data, deliveries }} getHref={getEventHref} onOpen={onOpen} related={data.related} />;
  }
  if (!failure) return <RowsSkeleton label="Loading this event" rows={4} />;
  if (failure.code === "not-found" || failure.code === "invalid-request") {
    return <EmptyState title="This event is not here">It may belong to another project, or the link is not complete.</EmptyState>;
  }
  return <LoadFailure failure={failure} onRetry={retry} />;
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
  const typed = useSettled(search.trim());

  const query = new URLSearchParams();
  if (sourceId) query.set("source", sourceId);
  if (destinationId) query.set("to", destinationId);
  if (typed) query.set("q", typed);
  if (filter !== "all") query.set("status", filter);
  const { page, isOld, failure, isLoadingMore, loadMore, retry } = useEvents(query.toString());
  const events = page?.events ?? [];
  const countAll = page ? Object.values(page.counts).reduce((sum, amount) => sum + amount, 0) : 0;
  const count = (value: "all" | EventFilter) => (value === "all" ? countAll : (page?.counts[value] ?? 0));

  const openedId = read("event");
  // The last one stays while the panel slides away.
  const [lastId, setLastId] = useState(openedId);
  if (openedId && openedId !== lastId) setLastId(openedId);
  const details = useLive<EventDetails>(lastId ? `/api/events/${encodeURIComponent(lastId)}` : undefined, LIVE_MS, hasEnded);
  const place = events.findIndex(({ id }) => id === openedId);
  const title = getTitle(events.find(({ id }) => id === lastId) ?? (details.isOld ? undefined : details.data));

  function narrow(next: Record<string, string | undefined>) {
    change(next);
    list.current?.scrollTo({ top: 0 });
  }

  const open = (event: SavedEvent | undefined) => change({ event: event?.id });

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
            narrow({ q: undefined, status: undefined, source: undefined, to: undefined });
          }}
          search={typed}
        />
      </div>
    );
  } else {
    content = (
      <>
        <EventTable events={events} getHref={getEventHref} onOpen={open} openedId={openedId} />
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

  return (
    <DashboardPage
      actions={<SearchInput {...searchBox} className="w-60 max-md:hidden md:[&_input]:h-8" />}
      isFilled
      title="Events"
    >
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-col gap-2 border-b px-4 py-2.5 sm:px-5">
            <SearchInput {...searchBox} className="md:hidden" />
            <div className="-m-1 flex min-w-0 items-center gap-2 scroll-fade-x overflow-x-auto p-1">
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
            </div>
          </div>
          <ScrollArea className="min-h-0 flex-1 lg:overflow-y-auto lg:overscroll-contain" ref={list}>
            {page && failure && (
              <div className="px-4 pt-3 sm:px-5">
                <Alert action={<Button onClick={retry} size="sm">Try again</Button>} title={explainFailure(failure).title} tone="waiting">
                  These events may not be the latest. We keep trying.
                </Alert>
              </div>
            )}
            <div aria-busy={isOld} className={cx("transition-opacity duration-150", isOld && "opacity-60")}>
              {content}
            </div>
          </ScrollArea>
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
