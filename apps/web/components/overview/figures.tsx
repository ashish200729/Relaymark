import type { DeliveryCounts } from "@relaymark/shared";
import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import { formatNumber } from "@/lib/format";

interface FigureProps {
  label: string;
  value: number;
  // What it counts. An event with two destinations is two deliveries.
  unit: "delivery" | "event";
  // Only when that page counts the same thing.
  href?: string;
  icon: IconName;
  // Has a colour only when there is something to count.
  color?: string;
}

const plurals = { delivery: "deliveries", event: "events" };

function Figure({ label, value, unit, href, icon, color }: FigureProps) {
  return (
    <div
      className={cx(
        "relative border-t px-4 py-4 transition-colors duration-150 first:col-span-2 first:border-t-0 even:border-r sm:px-6 xl:border-t-0 xl:border-r xl:first:col-span-1 xl:last:border-r-0",
        href && "hover:bg-background",
      )}
    >
      <dt className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
        <Icon className={cx("-ml-0.5 shrink-0", value > 0 && color)} name={icon} size={14} />
        {href ? (
          <Link
            className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-lg focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-foreground"
            href={href}
          >
            {label}
          </Link>
        ) : (
          label
        )}
      </dt>
      <dd className="mt-1 flex items-baseline gap-1.5">
        <span className="text-2xl font-medium tracking-[-0.02em] tabular-nums">{formatNumber(value)}</span>{" "}
        <span className="text-xs text-muted-foreground">{value === 1 ? unit : plurals[unit]}</span>
      </dd>
    </div>
  );
}

// What is open now comes first, then what went well today.
export function Figures({ deliveries, events, since }: { deliveries: DeliveryCounts; events: number; since: string }) {
  return (
    <dl aria-label="Deliveries and events" className="grid grid-cols-2 overflow-hidden rounded-2xl border xl:grid-cols-5">
      <Figure color="text-attention" href="/dashboard/needs-you" icon="alert" label="Needs you" unit="delivery" value={deliveries.needsYou} />
      <Figure color="text-waiting" href="/dashboard/incidents" icon="retry" label="Retrying" unit="delivery" value={deliveries.retrying} />
      <Figure icon="clock" label="Waiting" unit="delivery" value={deliveries.waiting} />
      <Figure icon="check" label="Delivered in 24 hours" unit="delivery" value={deliveries.delivered} />
      <Figure href={`/dashboard/events?from=${since}`} icon="list" label="Received in 24 hours" unit="event" value={events} />
    </dl>
  );
}
