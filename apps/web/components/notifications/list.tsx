import type { Notification, NotificationKind } from "@relaymark/shared";
import Link from "next/link";
import { SimulatedTag } from "@/components/events/simulated-tag";
import { Icon, type IconName } from "@/components/ui/icon";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { describeNotification } from "./words";

const icons: Record<NotificationKind, IconName> = { outage: "flag", "needs-you": "alert", resolved: "check" };

// Only what is still open has a colour.
function getColor({ kind, affected, arrived, needsYou }: Notification): string {
  if (kind === "needs-you" && needsYou > 0) return "bg-attention-surface text-attention";
  if (kind === "outage" && arrived < affected) return "bg-waiting-surface text-waiting";
  return "bg-muted text-muted-foreground";
}

interface NotificationListProps {
  items: Notification[];
  isNew: (item: Notification) => boolean;
  // Someone followed a link to an incident.
  onFollow?: () => void;
}

export function NotificationList({ items, isNew, onFollow }: NotificationListProps) {
  return (
    <ul>
      {items.map((item) => {
        const { title, detail } = describeNotification(item);
        return (
          <li className="border-t first:border-t-0" key={item.id}>
            <Link
              className="flex gap-3 py-3 pr-4 pl-3.5 transition-colors duration-150 hover:bg-background focus-visible:-outline-offset-2"
              href={`/dashboard/incidents/${item.incidentId}`}
              onClick={onFollow}
              prefetch={false}
            >
              <span className={cx("mt-px flex size-6 shrink-0 items-center justify-center rounded-full", getColor(item))}>
                <Icon name={icons[item.kind]} size={14} />
              </span>
              <span className="min-w-0 flex-1 text-ui">
                <span className="flex items-baseline gap-3">
                  <span className="min-w-0 flex-1 font-medium wrap-anywhere">
                    {isNew(item) && <span className="sr-only">New: </span>}
                    {title}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <Time iso={item.at} isShort withDate="if-not-today" />
                    {isNew(item) && <span aria-hidden="true" className="size-1.5 rounded-full bg-foreground" />}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
                  {detail}
                  {item.isSimulated && <SimulatedTag />}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
