import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { Tooltip } from "@/components/ui/tooltip";
import { cx } from "@/lib/cx";
import { formatNumber } from "@/lib/format";

// Everything in the sidebar starts at the same place whether it is open or
// closed: icons never move, and names fade as the space beside them goes.
export const fadesWhenClosed = "transition-opacity duration-200 ease-out closed:opacity-0";

export const sidebarRow =
  "relative flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg text-left text-ui font-medium transition-colors duration-150 focus-visible:-outline-offset-2 pointer-coarse:h-11";

// A row with a 16px icon, and one with a 24px mark. Both are centred on the
// same line.
export const iconRow = "h-8 px-2.5";
export const markRow = "h-10 px-1.5";

const marks = {
  attention: { pill: "bg-attention-surface text-attention", dot: "bg-attention" },
  waiting: { pill: "bg-waiting-surface text-waiting", dot: "bg-waiting" },
  // Nothing to do, but not seen yet.
  plain: { pill: "bg-foreground text-background", dot: "bg-foreground" },
};

interface CountMarkProps {
  count: number;
  // What a screen reader calls them, with the number.
  label: string;
  tone: keyof typeof marks;
  // Something else takes its place under the pointer.
  hidesOnHover?: boolean;
}

// How many, at the end of a row, or a dot on its icon when the sidebar is closed.
export function CountMark({ count, label, tone, hidesOnHover = false }: CountMarkProps) {
  if (count === 0) return null;
  const { pill, dot } = marks[tone];
  return (
    <>
      <span
        className={cx(
          "min-w-5 rounded-md px-1.5 text-center text-xs/5 font-medium tabular-nums",
          pill,
          hidesOnHover && "group-hover/row:pointer-fine:hidden",
          fadesWhenClosed,
        )}
      >
        <span aria-hidden="true">{formatNumber(count)}</span>
        <span className="sr-only">, {label}</span>
      </span>
      <span
        aria-hidden="true"
        className={cx(
          "absolute top-1 left-5.5 size-2 scale-0 rounded-full ring-2 ring-background transition-transform duration-200 ease-out closed:scale-100",
          dot,
        )}
      />
    </>
  );
}

interface SidebarItemProps {
  href: string;
  icon: IconName;
  label: string;
  isCurrent: boolean;
  // Closed to a strip of icons, so the name has to come from a tooltip.
  isClosed: boolean;
  mark?: Omit<CountMarkProps, "hidesOnHover">;
  end?: ReactNode;
}

export function SidebarItem({ href, icon, label, isCurrent, isClosed, mark, end }: SidebarItemProps) {
  return (
    <Tooltip className="flex" disabled={!isClosed} side="right" text={mark && mark.count > 0 ? `${label}: ${mark.label}` : label}>
      <Link
        aria-current={isCurrent ? "page" : undefined}
        className={cx(sidebarRow, iconRow, isCurrent ? "text-foreground" : "text-soft-foreground hover:bg-accent/60 hover:text-foreground")}
        data-selected={isCurrent}
        draggable={false}
        href={href}
      >
        <Icon className={cx("shrink-0", !isCurrent && "text-muted-foreground")} name={icon} />
        <span className={cx("min-w-0 flex-1 truncate", fadesWhenClosed)}>{label}</span>
        {mark && <CountMark {...mark} hidesOnHover={end !== undefined} />}
        {end}
      </Link>
    </Tooltip>
  );
}
