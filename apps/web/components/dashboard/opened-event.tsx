"use client";

import type { DeliveryStatus, EventDetails, SavedEvent } from "@relaymark/shared";
import { EmptyState, RowsSkeleton } from "@/components/ui/feedback";
import { LIVE_MS, useLive, type Live } from "@/lib/use-live";
import { EventDetail } from "./event-detail";
import { getEventHref } from "./find-events";
import { LoadFailure } from "./load-failure";
import { useWorkspace } from "./workspace/workspace";

export const getTitle = (event: Pick<SavedEvent, "summary" | "type"> | undefined) => event?.summary ?? event?.type ?? "Event";

const isOpen = ({ status }: { status: DeliveryStatus }) => status === "waiting" || status === "delivering" || status === "retrying";
const hasEnded = ({ deliveries }: EventDetails) => !deliveries.some(isOpen);

export const useEventDetails = (id: string | undefined) =>
  useLive<EventDetails>(id ? `/api/events/${encodeURIComponent(id)}` : undefined, LIVE_MS, hasEnded);

// One event in full. The list only knows the short version, so this reads the rest.
export function OpenedEvent({ details, onOpen }: { details: Live<EventDetails>; onOpen: (event: SavedEvent) => void }) {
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
