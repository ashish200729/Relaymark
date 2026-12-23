"use client";

import { useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { EventTable } from "@/components/events/event-table";
import { RecoveryBar } from "@/components/events/recovery-bar";
import { getMostUrgentStatus, type DeliveryStatus } from "@/components/events/types";
import { Button, IconButton } from "@/components/ui/button";
import { SidePanel } from "@/components/ui/dialog";
import { EmptyState, LoadMore } from "@/components/ui/feedback";
import { SearchInput } from "@/components/ui/field";
import { FilterPills } from "@/components/ui/filter-pills";
import { Icon } from "@/components/ui/icon";
import { Menu } from "@/components/ui/menu";
import { EventDetail } from "./event-detail";
import { getEventHref, matchesSearch } from "./find-events";
import { DashboardPage } from "./page";
import { ScrollArea } from "./scroll-area";
import type { DashboardEvent } from "./workspace/types";
import { useWorkspace } from "./workspace/workspace";

const PAGE_SIZE = 60;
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

type Filter = "all" | Exclude<DeliveryStatus, "waiting">;

const filters: [Filter, string][] = [
  ["all", "All"],
  ["needs-you", "Needs you"],
  ["retrying", "Retrying"],
  ["delivered", "Delivered"],
];

function hasStatus({ deliveries }: DashboardEvent, filter: Filter): boolean {
  const status = getMostUrgentStatus(deliveries);
  return filter === "all" || status === filter || (filter === "retrying" && status === "waiting");
}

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

export function EventList() {
  const { events, sources, destinations, resend, resending } = useWorkspace();
  const { read, change } = useAddress();
  const isRoomyNow = useIsRoomy();
  const list = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState(read("q") ?? "");
  const [shown, setShown] = useState(PAGE_SIZE);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());

  const filter = filters.find(([value]) => value === read("status"))?.[0] ?? "all";
  const sourceId = read("source");
  const destinationId = read("to");
  const typed = useDeferredValue(search.trim().toLowerCase());

  const found = useMemo(
    () =>
      events.filter(
        (event) =>
          (!sourceId || event.sourceId === sourceId) &&
          (!destinationId || event.deliveries.some((delivery) => delivery.destinationId === destinationId)) &&
          (!typed || matchesSearch(event, typed)),
      ),
    [events, sourceId, destinationId, typed],
  );
  const matching = useMemo(() => found.filter((event) => hasStatus(event, filter)), [found, filter]);

  const opened = events.find(({ id }) => id === read("event"));
  // The last one stays while the panel slides away.
  const [last, setLast] = useState(opened);
  if (opened && opened !== last) setLast(opened);
  const place = matching.findIndex(({ id }) => id === opened?.id);

  function narrow(next: Record<string, string | undefined>) {
    change(next);
    setShown(PAGE_SIZE);
    setSelectedIds(new Set());
    list.current?.scrollTo({ top: 0 });
  }

  const open = (event: DashboardEvent | undefined) => change({ event: event?.id });

  function step(by: 1 | -1) {
    const next = matching[place + by];
    if (!opened || !next) return;
    open(next);
    if (place + by >= shown) setShown(shown + PAGE_SIZE);
    list.current?.querySelector(`[data-event="${next.id}"]`)?.scrollIntoView({ block: "nearest" });
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const isTyping = event.target instanceof Element && event.target.closest("input, textarea, [role=menu], [role=radiogroup]");
      if (isTyping || event.metaKey || event.ctrlKey || event.altKey || !opened) return;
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
        disabled={place === -1 || place === matching.length - 1}
        icon="arrowDown"
        label="Next event (J)"
        onClick={() => step(1)}
        size="sm"
      />
    </>
  );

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
                  options={filters.map(([value, label]) => ({
                    value,
                    label,
                    count: found.filter((event) => hasStatus(event, value)).length,
                  }))}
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
            {matching.length > 0 ? (
              <>
                <EventTable
                  events={matching.slice(0, shown)}
                  getHref={getEventHref}
                  onOpen={open}
                  openedId={opened?.id}
                  selection={{ ids: selectedIds, onChange: setSelectedIds }}
                />
                <div className="border-t px-4 py-3 sm:px-5">
                  <LoadMore
                    noun="events"
                    onLoadMore={() => setShown(shown + PAGE_SIZE)}
                    shown={Math.min(shown, matching.length)}
                    total={matching.length}
                  />
                </div>
              </>
            ) : (
              <div className="py-10">
                <EmptyState
                  action={
                    <Button
                      onClick={() => {
                        setSearch("");
                        narrow({ q: undefined, status: undefined, source: undefined, to: undefined });
                      }}
                    >
                      Show all events
                    </Button>
                  }
                  title={search ? `Nothing matches “${search}”` : filter === "needs-you" ? "Nothing needs you" : "Nothing here"}
                >
                  {search
                    ? "Try a customer’s email address, or an order number such as 4490."
                    : "No event in the last 24 hours fits these filters."}
                </EmptyState>
              </div>
            )}
            <div className="sticky bottom-4 z-10 px-4">
              <RecoveryBar
                matching={matching.length}
                onClear={() => setSelectedIds(new Set())}
                onResend={() => {
                  resend(events.filter(({ id }) => selectedIds.has(id)));
                  setSelectedIds(new Set());
                }}
                onSelectAll={() => setSelectedIds(new Set(matching.map(({ id }) => id)))}
                progress={resending && resending.total > 1 ? resending : undefined}
                selected={selectedIds.size}
              />
            </div>
          </ScrollArea>
        </div>
        {isRoomyNow && opened && (
          <aside aria-label="Event" className="flex w-[27rem] shrink-0 flex-col border-l">
            <header className="flex shrink-0 items-start gap-1 pt-5 pr-3 pb-3 pl-5">
              <h2 className="min-w-0 flex-1 text-lg/6 font-medium tracking-[-0.015em] text-balance wrap-anywhere">{opened.summary}</h2>
              <div className="-mt-0.5 flex shrink-0">
                {steps}
                <IconButton icon="close" label="Close (Esc)" onClick={() => open(undefined)} size="sm" />
              </div>
            </header>
            <ScrollArea className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-8" key={opened.id}>
              <EventDetail event={opened} onOpen={open} />
            </ScrollArea>
          </aside>
        )}
        {!isRoomyNow && (
          <SidePanel onClose={() => open(undefined)} open={opened !== undefined} title={last?.summary ?? "Event"}>
            {last && <EventDetail event={last} key={last.id} onOpen={open} />}
          </SidePanel>
        )}
      </div>
    </DashboardPage>
  );
}
