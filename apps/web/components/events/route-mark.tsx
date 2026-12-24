import type { DeliveryStatus } from "@relaymark/shared";
import { cx } from "@/lib/cx";
import { getMostUrgentStatus, type Delivery } from "./types";

type Ending = Pick<Delivery, "id" | "status">;

// Our logo, telling the story of one event: a line that arrives, then branches
// to each app. How a branch ends says what happened, so it reads without colour.
const HEIGHT = 16;
const END = 21;

const colors: Record<DeliveryStatus, string> = {
  delivered: "text-control",
  delivering: "text-soft-foreground",
  waiting: "text-control",
  retrying: "text-waiting",
  "needs-you": "text-attention",
  "not-sent": "text-control",
};

function Branch({ status, y }: { status: DeliveryStatus; y: number }) {
  const middle = HEIGHT / 2;
  const arrives = status === "delivered";
  // A stopped line never reaches its app.
  const end = status === "needs-you" ? END - 4 : END - 2.25;
  const curve = y === middle ? `M9 8H${end}` : `M9 8c3.5 0 2.5 ${y - middle} 6 ${y - middle}H${end}`;
  return (
    <g className={cx("transition-colors duration-300", colors[status])}>
      <path d={curve} strokeDasharray={status === "retrying" || status === "waiting" ? "1.5 2.5" : undefined} />
      {status === "needs-you" ? (
        <path d={`M${end} ${y - 2.5}v5`} strokeWidth="1.75" />
      ) : (
        <circle cx={END} cy={y} fill={arrives ? "currentColor" : "none"} r="2" strokeWidth={arrives ? 0 : 1.25} />
      )}
    </g>
  );
}

export function RouteMark({ deliveries, className }: { deliveries: Ending[]; className?: string }) {
  // Without a destination there is no branch: the line stops at us.
  const branches = deliveries.filter(({ status }) => status !== "not-sent").slice(0, 3);
  const gap = branches.length > 2 ? 5.5 : 8;
  const first = HEIGHT / 2 - (gap * (branches.length - 1)) / 2;
  return (
    <svg
      aria-hidden="true"
      className={cx("shrink-0", className)}
      fill="none"
      height={HEIGHT}
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth="1.25"
      viewBox={`0 0 24 ${HEIGHT}`}
      width="24"
    >
      <g className="text-control">
        <circle cx="3" cy="8" fill="currentColor" r="2" strokeWidth="0" />
        <path d="M5 8h4" />
      </g>
      {branches.map(({ id, status }, index) => (
        <Branch key={id} status={status} y={first + index * gap} />
      ))}
    </svg>
  );
}

export const statusWords: Record<DeliveryStatus, { label: string; className: string }> = {
  "needs-you": { label: "Needs you", className: "text-attention" },
  retrying: { label: "Retrying", className: "text-waiting" },
  delivering: { label: "Sending", className: "text-soft-foreground" },
  waiting: { label: "Waiting", className: "text-soft-foreground" },
  delivered: { label: "Delivered", className: "text-muted-foreground" },
  "not-sent": { label: "Not sent", className: "text-muted-foreground" },
};

// The mark and the word for the most urgent of an event's deliveries.
export function RouteStatus({ deliveries }: { deliveries: Ending[] }) {
  const { label, className } = statusWords[getMostUrgentStatus(deliveries)];
  return (
    <span className={cx("flex items-center gap-2 text-ui font-medium whitespace-nowrap", className)}>
      <RouteMark deliveries={deliveries} />
      {label}
    </span>
  );
}
