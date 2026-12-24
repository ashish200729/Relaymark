import type { DeliveryStatus } from "@relaymark/shared";
import type { ReactNode } from "react";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { formatBytes, formatCount, formatDuration } from "@/lib/format";
import { StatusBadge } from "./status-badge";
import { describeResult, type Delivery, type WebhookEvent } from "./types";

// The line itself carries the status, so it reads without colour: solid means
// it arrived, dashed means still trying, and a stopped line never got there.
const lines: Record<DeliveryStatus, string> = {
  delivered: "border-t border-control",
  delivering: "border-t border-soft-foreground",
  waiting: "border-t border-dotted border-control",
  retrying: "border-t border-dashed border-waiting",
  "needs-you": "border-t-2 border-attention",
  "not-sent": "border-t border-dotted border-control",
};

// A dot on the line. On narrow screens the line runs down the left side; on wide
// ones it runs across, with the name above it and the detail below.
function Stop({ title, isFirst = false, children }: { title: string; isFirst?: boolean; children: ReactNode }) {
  return (
    <div className="relative pb-4 pl-8 text-sm @2xl:h-14 @2xl:w-40 @2xl:shrink-0 @2xl:p-0">
      <span
        aria-hidden="true"
        className={cx(
          "absolute bottom-0 left-2 w-px bg-control @2xl:inset-x-0 @2xl:top-1/2 @2xl:bottom-auto @2xl:h-px @2xl:w-auto",
          isFirst ? "top-2.5" : "top-0",
        )}
      />
      <span
        aria-hidden="true"
        className="absolute top-1.5 left-1 size-2.25 rounded-full bg-foreground @2xl:top-1/2 @2xl:left-0 @2xl:-translate-y-1/2"
      />
      <p className="truncate font-medium @2xl:absolute @2xl:inset-x-0 @2xl:bottom-1/2 @2xl:mb-2 @2xl:pr-3">{title}</p>
      <p className="text-ui text-muted-foreground @2xl:absolute @2xl:top-1/2 @2xl:mt-2">{children}</p>
    </div>
  );
}

export function describeDelivery(delivery: Delivery): ReactNode {
  if (delivery.status === "not-sent") return "This destination was deleted before the event reached it";
  if (delivery.isPaused) return "Paused, because this destination is disabled";
  const last = delivery.attempts.at(-1);
  if (!last) return "Not tried yet";
  const tries = formatCount(delivery.attempts.length, "try", "tries");
  // Someone resent it, or its destination was disabled for a while.
  if (delivery.status === "waiting") return `${tries} so far. The next one starts soon`;
  if (delivery.status === "delivering") return `Try ${last.number} is on its way`;
  if (delivery.nextAttemptAt) {
    return (
      <>
        {tries}, next at <Time iso={delivery.nextAttemptAt} near={last.startedAt} />
        {delivery.triesUntil && (
          <>
            . Keeps trying until <Time iso={delivery.triesUntil} isShort near={last.startedAt} />
          </>
        )}
      </>
    );
  }
  if (delivery.status === "delivered") return `${tries}, answered in ${formatDuration(last.durationMs ?? 0)}`;
  if (delivery.status === "needs-you") return `Gave up after ${tries}. Last answer: ${describeResult(last.result)}`;
  return tries;
}

interface BranchProps {
  delivery: Delivery;
  selected: boolean;
  onSelect?: (delivery: Delivery) => void;
}

function Branch({ delivery, selected, onSelect }: BranchProps) {
  const stopped = delivery.status === "needs-you";
  const content = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{delivery.app}</span>
        <span className="block text-ui text-muted-foreground">{describeDelivery(delivery)}</span>
      </span>
      <StatusBadge status={delivery.status} />
    </>
  );
  const box = "flex w-full items-center gap-3 rounded-xl border bg-card px-3.5 py-2.5 text-left";

  return (
    <li className="group/branch relative py-1 pl-8">
      <span
        aria-hidden="true"
        className="absolute top-0 bottom-0 left-2 w-px bg-control group-last/branch:bottom-1/2 @2xl:left-0 @2xl:group-first/branch:top-1/2"
      />
      <span
        aria-hidden="true"
        className={cx(
          "absolute top-1/2 left-2 @2xl:left-0",
          lines[delivery.status],
          stopped ? "-mt-px w-3 @2xl:w-4" : "w-6 @2xl:w-8",
        )}
      >
        {stopped && <span className="absolute -top-1.5 right-0 h-2.5 w-0.5 bg-attention" />}
      </span>
      {onSelect ? (
        <button
          aria-pressed={selected}
          className={cx(
            box,
            "cursor-pointer transition duration-300 ease-spring active:scale-[0.985] active:duration-75",
            selected ? "border-foreground" : "hover:border-control",
          )}
          onClick={() => onSelect(delivery)}
          type="button"
        >
          {content}
        </button>
      ) : (
        <div className={box}>{content}</div>
      )}
    </li>
  );
}

interface DeliveryPathProps {
  event: WebhookEvent;
  selectedId?: string;
  onSelect?: (delivery: Delivery) => void;
}

export function DeliveryPath({ event, selectedId, onSelect }: DeliveryPathProps) {
  return (
    <div className="@container">
      <div className="flex flex-col @2xl:flex-row @2xl:items-center">
        <Stop isFirst title={event.source}>
          Sent <Time iso={event.receivedAt} />
        </Stop>
        <Stop title="Relaymark">Saved, {formatBytes(new TextEncoder().encode(event.payload).length)}</Stop>
        {event.deliveries.length > 0 ? (
          <ol aria-label="Apps this event goes to" className="min-w-0 flex-1">
            {event.deliveries.map((delivery) => (
              <Branch
                delivery={delivery}
                key={delivery.id}
                onSelect={onSelect}
                selected={delivery.id === selectedId}
              />
            ))}
          </ol>
        ) : (
          <p className="pl-8 text-sm text-muted-foreground @2xl:pl-4">No app was set up to receive it.</p>
        )}
      </div>
    </div>
  );
}
