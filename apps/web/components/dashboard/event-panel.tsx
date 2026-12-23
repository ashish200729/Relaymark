"use client";

import { useState } from "react";
import { EventTable } from "@/components/events/event-table";
import { SidePanel } from "@/components/ui/dialog";
import { LoadMore } from "@/components/ui/feedback";
import { EventDetail } from "./event-detail";
import { getEventHref } from "./find-events";
import { panel } from "./intro";
import type { DashboardEvent } from "./workspace/types";
import { useWorkspace } from "./workspace/workspace";

const PAGE_SIZE = 12;

// The events of one incident, source or destination. An event opens beside
// them, so nobody loses their place.
export function EventsOf({ events }: { events: DashboardEvent[] }) {
  const { events: all } = useWorkspace();
  const [shown, setShown] = useState(PAGE_SIZE);
  // Kept while the panel slides away.
  const [openedId, setOpenedId] = useState<string>();
  const [isOpen, setIsOpen] = useState(false);
  const opened = all.find(({ id }) => id === openedId);

  function open({ id }: DashboardEvent) {
    setOpenedId(id);
    setIsOpen(true);
  }

  if (events.length === 0) {
    return <p className="rounded-2xl border px-5 py-10 text-center text-ui text-muted-foreground">No events in the last 24 hours.</p>;
  }
  return (
    <>
      <div className={panel}>
        <EventTable events={events.slice(0, shown)} getHref={getEventHref} onOpen={open} />
      </div>
      {events.length > PAGE_SIZE && (
        <div className="mt-3 px-1">
          <LoadMore noun="events" onLoadMore={() => setShown(shown + 50)} shown={Math.min(shown, events.length)} total={events.length} />
        </div>
      )}
      <SidePanel onClose={() => setIsOpen(false)} open={isOpen} title={opened?.summary ?? "Event"}>
        {opened && <EventDetail event={opened} key={opened.id} onOpen={open} />}
      </SidePanel>
    </>
  );
}
