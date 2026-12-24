import Link from "next/link";
import type { ReactNode } from "react";
import { Bell } from "@/components/notifications/bell";
import { Icon } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import { ScrollArea } from "./scroll-area";
import { SidebarToggle } from "./sidebar-toggle";

interface DashboardPageProps {
  title: string;
  // The list this page belongs to, for a page about one thing.
  parent?: { href: string; label: string };
  actions?: ReactNode;
  // The page fills the sheet and scrolls its own parts.
  isFilled?: boolean;
  // The page shows made-up events.
  isSample?: boolean;
  children: ReactNode;
}

// The bar at the top of every dashboard page, and the page under it.
export function DashboardPage({ title, parent, actions, isFilled = false, isSample = false, children }: DashboardPageProps) {
  const Frame = isFilled ? "div" : ScrollArea;
  return (
    <Frame className={cx("flex min-h-0 flex-1 flex-col lg:overscroll-contain", !isFilled && "lg:overflow-y-auto")}>
      <header className="sticky top-0 z-10 flex h-13 shrink-0 items-center gap-1.5 border-b bg-card px-2.5 sm:px-3">
        <SidebarToggle />
        {parent && (
          <>
            <Link className="rounded-md px-1 text-ui text-muted-foreground transition-colors hover:text-foreground" href={parent.href}>
              {parent.label}
            </Link>
            <Icon className="shrink-0 text-control" name="chevronRight" size={12} />
          </>
        )}
        <h1 className="min-w-0 truncate px-1 text-ui font-medium">{title}</h1>
        <div className="ml-auto flex shrink-0 items-center gap-2 pl-2">
          {actions}
          {isSample && (
            <span
              className="rounded-full border border-dashed border-border-strong px-2.5 text-xs/6 text-muted-foreground"
              title="This page is not built yet. The events on it are made up and stay in this tab. The Events page shows the ones that really arrived."
            >
              Sample data
            </span>
          )}
          <Bell />
        </div>
      </header>
      {isFilled ? (
        children
      ) : (
        <div className="mx-auto flex w-full max-w-7xl flex-col px-4 pt-8 pb-24 sm:px-8 sm:pt-11">{children}</div>
      )}
    </Frame>
  );
}

// The frame while the project loads, so nothing moves when it arrives.
export function DashboardSkeleton() {
  return (
    <>
      <aside className="hidden h-dvh w-(--sidebar-width) shrink-0 lg:block closed:w-15" data-docked>
        <div aria-hidden="true" className="flex animate-pulse flex-col gap-4 overflow-hidden px-4.5 pt-4">
          <span className="mb-4 size-6 rounded-md bg-accent" />
          {[58, 44, 66, 52, 70, 60].map((width) => (
            <span className="h-4 rounded bg-accent" key={width} style={{ width: `${width}%` }} />
          ))}
        </div>
      </aside>
      <main
        aria-label="Loading your project"
        className="min-w-0 flex-1 bg-card lg:my-2 lg:mr-2 lg:rounded-2xl lg:border"
        id="content"
        role="status"
      >
        <div className="h-13 border-b" />
        <div aria-hidden="true" className="mx-auto flex max-w-7xl animate-pulse flex-col px-4 pt-11 sm:px-8">
          <span className="h-8 w-80 max-w-full rounded-lg bg-muted" />
          <span className="mt-4 h-4 w-112 max-w-full rounded bg-muted" />
          <span className="mt-10 h-72 rounded-2xl bg-muted" />
        </div>
      </main>
    </>
  );
}
