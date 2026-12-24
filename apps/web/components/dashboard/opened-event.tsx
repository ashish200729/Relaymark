"use client";

import type { DeliveryStatus, EventDetails, SavedEvent } from "@relaymark/shared";
import { useState } from "react";
import { EmptyState, RowsSkeleton } from "@/components/ui/feedback";
import { sendRequest } from "@/lib/send-request";
import { LIVE_MS, useLive, type Live } from "@/lib/use-live";
import { EventDetail } from "./event-detail";
import { getEventHref } from "./find-events";
import { LoadFailure } from "./load-failure";
import { useWorkspace } from "./workspace/workspace";

export const getTitle = (event: Pick<SavedEvent, "summary" | "type"> | undefined) => event?.summary ?? event?.type ?? "Event";

const isOpen = ({ status }: { status: DeliveryStatus }) => status === "waiting" || status === "delivering" || status === "retrying";
const hasEnded = ({ deliveries }: EventDetails) => !deliveries.some(isOpen);

// While something is on its way, an answer can come any moment.
const SOON_MS = 1_000;

export function useEventDetails(id: string | undefined) {
  const [everyMs, setEveryMs] = useState(LIVE_MS);
  const details = useLive<EventDetails>(id ? `/api/events/${encodeURIComponent(id)}` : undefined, everyMs, hasEnded);
  const isMoving = details.data?.deliveries.some(({ status }) => status === "waiting" || status === "delivering");
  const nextMs = isMoving ? SOON_MS : LIVE_MS;
  if (nextMs !== everyMs) setEveryMs(nextMs);
  return details;
}

// One event in full. The list only knows the short version, so this reads the rest.
export function OpenedEvent({ details, onOpen }: { details: Live<EventDetails>; onOpen: (event: SavedEvent) => void }) {
  const { destinations } = useWorkspace();
  const { data, isOld, failure, retry } = details;
  if (data && !isOld) {
    const isDisabled = (id: string | null) => destinations.some((destination) => destination.id === id && !destination.isEnabled);
    const deliveries = data.deliveries.map((delivery) => ({ ...delivery, isPaused: isOpen(delivery) && isDisabled(delivery.destinationId) }));
    return (
      <EventDetail
        event={{ ...data, deliveries }}
        getHref={getEventHref}
        onOpen={onOpen}
        onResend={async ({ id }) => {
          const { failure: problem } = await sendRequest("POST", "/api/replays", { selection: { deliveryIds: [id] } });
          // Also when there was nothing left to send: then this page is behind.
          retry();
          return problem;
        }}
        related={data.related}
      />
    );
  }
  if (!failure) return <RowsSkeleton label="Loading this event" rows={4} />;
  if (failure.code === "not-found" || failure.code === "invalid-request") {
    return <EmptyState title="This event is not here">It may belong to another project, or the link is not complete.</EmptyState>;
  }
  return <LoadFailure failure={failure} onRetry={retry} />;
}
