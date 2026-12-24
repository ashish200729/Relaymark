import type { DeliveryStatus } from "@relaymark/shared";
import { Icon, type IconName } from "@/components/ui/icon";
import { cx } from "@/lib/cx";

// "Delivered" is deliberately quiet, so the few events that need someone stand out.
const looks: Record<DeliveryStatus, { label: string; icon: IconName; className: string }> = {
  "needs-you": { label: "Needs you", icon: "alert", className: "bg-attention-surface px-2 text-attention" },
  retrying: { label: "Retrying", icon: "retry", className: "bg-waiting-surface px-2 text-waiting" },
  delivering: { label: "Sending", icon: "send", className: "bg-muted px-2 text-soft-foreground" },
  waiting: { label: "Waiting", icon: "clock", className: "bg-muted px-2 text-soft-foreground" },
  delivered: { label: "Delivered", icon: "check", className: "text-muted-foreground" },
  "not-sent": { label: "Not sent", icon: "minus", className: "text-muted-foreground" },
};

export function StatusBadge({ status }: { status: DeliveryStatus }) {
  const { label, icon, className } = looks[status];
  return (
    <span
      className={cx(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-md text-ui font-medium whitespace-nowrap",
        className,
      )}
    >
      <Icon name={icon} size={14} />
      {label}
    </span>
  );
}
