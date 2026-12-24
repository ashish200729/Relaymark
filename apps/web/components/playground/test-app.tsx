import type { DeliveryStatus, Destination, PlaygroundProgress } from "@relaymark/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { BehaviourChoice } from "@/components/dashboard/behaviour-choice";
import { statusWords } from "@/components/events/route-mark";
import { ResendButton } from "@/components/recovery/resend-button";
import { Icon, type IconName } from "@/components/ui/icon";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { formatCount, formatHours, formatNumber } from "@/lib/format";

type Counts = PlaygroundProgress["destinations"][number];

// In the order of an event's life. One whose app was deleted is on no card.
const parts: { status: Exclude<DeliveryStatus, "not-sent">; bar: string; icon: IconName }[] = [
  { status: "delivered", bar: "bg-control", icon: "check" },
  { status: "delivering", bar: "bg-soft-foreground", icon: "send" },
  { status: "waiting", bar: "bg-border-strong", icon: "clock" },
  { status: "retrying", bar: "bg-waiting", icon: "retry" },
  { status: "needs-you", bar: "bg-attention", icon: "alert" },
];

const add = (amounts: number[]) => amounts.reduce((sum, amount) => sum + amount, 0);

// What happens next at this app, and whether someone has to do something.
function describeNext({ isEnabled, behaviour, retryHours }: Destination, { deliveries, nextAttemptAt }: Counts): ReactNode {
  const { delivered, retrying, "needs-you": stopped } = deliveries;
  const works = behaviour === "works";
  if (add(Object.values(deliveries)) === delivered) return "Everything sent to it arrived.";
  if (!isEnabled) return "It is disabled. The rest waits until you enable it.";
  if (retrying > 0) {
    return (
      <>
        {works ? "It works again." : "Nothing is lost."}
        {nextAttemptAt && (
          <>
            {" "}
            Next try at <Time iso={nextAttemptAt} />. Relaymark keeps trying for {formatHours(retryHours)}, and needs you only after that.
          </>
        )}
      </>
    );
  }
  if (stopped > 0) return works ? "Relaymark stopped trying. Send them again." : "Relaymark stopped trying. Set it to Works, then send them again.";
  return "On their way.";
}

// One receiving app: how it answers, and how far the simulated events have come.
export function TestApp({ app, counts }: { app: Destination; counts: Counts | undefined }) {
  const { id, name, isEnabled, behaviour } = app;
  const deliveries = counts?.deliveries;
  const total = deliveries ? add(Object.values(deliveries)) : 0;
  const amounts = parts.map((part) => ({ ...part, amount: deliveries?.[part.status] ?? 0 })).filter(({ amount }) => amount > 0);
  const missing = deliveries ? deliveries.retrying + deliveries["needs-you"] : 0;

  return (
    <li className="flex min-w-0 flex-col rounded-2xl border p-4 sm:p-5">
      <div className="mb-3 flex min-w-0 items-center gap-2">
        <Link className="truncate rounded-sm text-sm font-medium hover:underline" href={`/dashboard/destinations/${id}`}>
          {name}
        </Link>
        <span className="ml-auto shrink-0 text-ui text-muted-foreground tabular-nums">
          {isEnabled ? total > 0 && formatCount(total, "event") : "Disabled"}
        </span>
      </div>
      <BehaviourChoice destination={app} />
      <div aria-hidden="true" className="mt-4 flex h-1.5 gap-[2px] overflow-hidden rounded-full bg-muted">
        {amounts.map(({ status, bar, amount }) => (
          <span
            className={cx("min-w-1.5 basis-0 transition-[flex-grow] duration-300 ease-out", bar)}
            key={status}
            style={{ flexGrow: amount }}
          />
        ))}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-ui tabular-nums">
        {amounts.length === 0 && <li className="text-muted-foreground">Nothing sent to it yet</li>}
        {amounts.map(({ status, icon, amount }) => (
          <li className={cx("flex items-center gap-1.5", statusWords[status].className)} key={status}>
            <Icon className="shrink-0" name={icon} size={14} />
            {formatNumber(amount)} {status === "needs-you" && amount > 1 ? "need you" : statusWords[status].label.toLowerCase()}
          </li>
        ))}
      </ul>
      {counts && total > 0 && (
        <div className="mt-2 flex min-h-7 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="min-w-0 text-ui text-pretty text-muted-foreground">{describeNext(app, counts)}</p>
          {missing > 0 && isEnabled && behaviour === "works" && (
            <ResendButton selection={{ filter: { destinationId: id } }} size="sm">
              Resend {formatNumber(missing)} now
            </ResendButton>
          )}
        </div>
      )}
    </li>
  );
}
