"use client";

import { useState } from "react";
import { EventTable } from "@/components/events/event-table";
import { SidePanel } from "@/components/ui/dialog";
import { LoadMore } from "@/components/ui/feedback";
import { EventDetail } from "./event-detail";
import { panel } from "./intro";
import { useSamples } from "./workspace/samples";
import type { SampleEvent } from "./workspace/types";

const PAGE_SIZE = 12;
const RELATED = 5;
// A sample has no page of its own, so its link stays on this one.
const getHref = ({ id }: SampleEvent) => `#${id}`;

// The sample events of an incident or of the playground. An event opens beside
// them, so nobody loses their place.
export function SampleEvents({ events }: { events: SampleEvent[] }) {
  const { events: all, resend } = useSamples();
  const [shown, setShown] = useState(PAGE_SIZE);
  // Kept while the panel slides away.
  const [openedId, setOpenedId] = useState<string>();
  const [isOpen, setIsOpen] = useState(false);
  const opened = all.find(({ id }) => id === openedId);
  const related = opened?.reference
    ? all
        .filter(({ id, reference, isTest }) => reference === opened.reference && id !== opened.id && isTest === opened.isTest)
        .slice(0, RELATED)
    : [];

  function open({ id }: SampleEvent) {
    setOpenedId(id);
    setIsOpen(true);
  }

  if (events.length === 0) {
    return <p className="rounded-2xl border px-5 py-10 text-center text-ui text-muted-foreground">No events in the last 24 hours.</p>;
  }
  return (
    <>
      <div className={panel}>
        <EventTable events={events.slice(0, shown)} getHref={getHref} onOpen={open} />
      </div>
      {events.length > PAGE_SIZE && (
        <div className="mt-3 px-1">
          <LoadMore noun="events" onLoadMore={() => setShown(shown + 50)} shown={Math.min(shown, events.length)} total={events.length} />
        </div>
      )}
      <SidePanel onClose={() => setIsOpen(false)} open={isOpen} title={opened?.summary ?? "Event"}>
        {opened && (
          <EventDetail
            event={opened}
            getHref={getHref}
            key={opened.id}
            onOpen={open}
            onResend={async ({ id }) => {
              resend([opened], opened.deliveries.find((delivery) => delivery.id === id)?.destinationId);
              return undefined;
            }}
            related={related}
          />
        )}
      </SidePanel>
    </>
  );
}
