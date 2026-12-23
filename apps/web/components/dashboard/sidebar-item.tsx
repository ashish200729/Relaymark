import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { Tooltip } from "@/components/ui/tooltip";
import { cx } from "@/lib/cx";

// Everything in the sidebar starts at the same place whether it is open or
// closed: icons never move, and names fade as the space beside them goes.
export const fadesWhenClosed = "transition-opacity duration-200 ease-out closed:opacity-0";

export const sidebarRow =
  "relative flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg text-left text-ui font-medium transition-colors duration-150 focus-visible:-outline-offset-2 pointer-coarse:h-11";

// A row with a 16px icon, and one with a 24px mark. Both are centred on the
// same line.
export const iconRow = "h-8 px-2.5";
export const markRow = "h-10 px-1.5";

interface SidebarItemProps {
  href: string;
  icon: IconName;
  label: string;
  isCurrent: boolean;
  // Closed to a strip of icons, so the name has to come from a tooltip.
  isClosed: boolean;
  // How many things here need someone, and what a screen reader calls them.
  count?: number;
  countLabel?: string;
  end?: ReactNode;
}

export function SidebarItem({ href, icon, label, isCurrent, isClosed, count = 0, countLabel, end }: SidebarItemProps) {
  return (
    <Tooltip className="flex" disabled={!isClosed} side="right" text={label}>
      <Link
        aria-current={isCurrent ? "page" : undefined}
        className={cx(sidebarRow, iconRow, isCurrent ? "text-foreground" : "text-soft-foreground hover:bg-accent/60 hover:text-foreground")}
        data-selected={isCurrent}
        draggable={false}
        href={href}
      >
        <Icon className={cx("shrink-0", !isCurrent && "text-muted-foreground")} name={icon} />
        <span className={cx("min-w-0 flex-1 truncate", fadesWhenClosed)}>{label}</span>
        {count > 0 && (
          <>
            <span
              className={cx(
                "min-w-5 rounded-md bg-attention-surface px-1.5 text-center text-xs/5 font-medium text-attention tabular-nums",
                end !== undefined && "group-hover/row:pointer-fine:hidden",
                fadesWhenClosed,
              )}
            >
              <span aria-hidden="true">{count}</span>
              <span className="sr-only">, {countLabel}</span>
            </span>
            <span
              aria-hidden="true"
              className="absolute top-1 left-5.5 size-2 scale-0 rounded-full bg-attention ring-2 ring-background transition-transform duration-200 ease-out closed:scale-100"
            />
          </>
        )}
        {end}
      </Link>
    </Tooltip>
  );
}
