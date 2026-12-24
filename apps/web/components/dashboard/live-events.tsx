"use client";

import type { EventFilter } from "@relaymark/shared";
import { useState } from "react";
import { EventTable } from "@/components/events/event-table";
import { SidePanel } from "@/components/ui/dialog";
import { LoadMore, RowsSkeleton } from "@/components/ui/feedback";
import { getEventHref } from "./find-events";
import { panel } from "./intro";
import { LoadFailure } from "./load-failure";
import { getTitle, OpenedEvent, useEventDetails } from "./opened-event";
import { useEvents } from "./use-events";

// The events that fit a query of /api/events, for a page that is about something
// else, such as an incident. An event opens beside them, so nobody loses their
// place. With a destination, or null for one that was deleted, the list shows only
// how each event did there.
interface LiveEventsProps {
  query: string;
  nothing: string;
  destinationId?: string | null;
  everyMs?: number;
}

export function LiveEvents({ query, nothing, destinationId, everyMs }: LiveEventsProps) {
  const { page, isLoadingMore, loadMore, failure, retry } = useEvents(query, everyMs);
  // Kept while the panel slides away.
  const [openedId, setOpenedId] = useState<string>();
  const [isOpen, setIsOpen] = useState(false);
  const details = useEventDetails(openedId);
  const open = ({ id }: { id: string }) => {
    setOpenedId(id);
    setIsOpen(true);
  };

  if (!page) return failure ? <LoadFailure failure={failure} onRetry={retry} /> : <RowsSkeleton label="Loading events" />;
  const { counts } = page;
  const events = page.events.map((event) =>
    destinationId === undefined ? event : { ...event, deliveries: event.deliveries.filter((delivery) => delivery.destinationId === destinationId) },
  );
  // The counts are of every status, whichever one was asked for.
  const status = new URLSearchParams(page.query).get("status") as EventFilter | null;
  const total = status ? counts[status] : Object.values(counts).reduce((sum, amount) => sum + amount, 0);
  if (events.length === 0) return <p className="rounded-2xl border px-5 py-10 text-center text-ui text-muted-foreground">{nothing}</p>;
  const opened = events.find(({ id }) => id === openedId) ?? (details.isOld ? undefined : details.data);
  return (
    <>
      <div className={panel}>
        <EventTable events={events} getHref={getEventHref} onOpen={open} />
      </div>
      <div className="mt-3 px-1">
        <LoadMore
          busy={isLoadingMore}
          noun="events"
          onLoadMore={() => void loadMore()}
          shown={events.length}
          total={Math.max(events.length, total)}
        />
      </div>
      <SidePanel onClose={() => setIsOpen(false)} open={isOpen} title={getTitle(opened)}>
        {openedId && <OpenedEvent details={details} key={openedId} onOpen={open} />}
      </SidePanel>
    </>
  );
}
