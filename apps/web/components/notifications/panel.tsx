"use client";

import type { Notification, Notifications } from "@relaymark/shared";
import { useRef, type ToggleEvent } from "react";
import { LoadFailure } from "@/components/dashboard/load-failure";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { EmptyState, RowsSkeleton } from "@/components/ui/feedback";
import { formatCount } from "@/lib/format";
import type { RequestFailure } from "@/lib/send-request";
import { NotificationList } from "./list";

const GAP = 8;
const isWide = "(min-width: 64rem)";

interface NotificationPanelProps {
  id: string;
  data: Notifications | undefined;
  failure: RequestFailure | undefined;
  isNew: (item: Notification) => boolean;
  onToggle: (isOpen: boolean) => void;
  onRetry: () => void;
  onMarkAllRead: () => void;
}

// Beside the sidebar on a wide screen, and under the top bar on a narrow one. The
// page behind it stays in use.
export function NotificationPanel({ id, data, failure, isNew, onToggle, onRetry, onMarkAllRead }: NotificationPanelProps) {
  const panel = useRef<HTMLDivElement>(null);
  const close = () => panel.current?.hidePopover();

  // Runs before it is drawn, so it never appears in the wrong place first.
  function placeByButton({ newState, currentTarget }: ToggleEvent<HTMLDivElement>) {
    if (newState !== "open") return;
    const buttons = [...document.querySelectorAll(`[popovertarget="${CSS.escape(id)}"]`)];
    const button = buttons.find((each) => each.getClientRects().length > 0)?.getBoundingClientRect();
    if (!button) return;
    const isBeside = matchMedia(isWide).matches;
    currentTarget.style.top = `${isBeside ? button.top : button.bottom + GAP}px`;
    currentTarget.style.left = isBeside ? `${button.right + GAP}px` : "";
  }

  // Older than what is listed here.
  const older = data && !data.items.some(({ isRead }) => !isRead) ? data.unread : 0;

  return (
    <div
      aria-label="Notifications"
      className="fixed inset-auto right-3 left-3 m-0 w-auto max-h-[min(34rem,calc(100dvh-5rem))] flex-col overflow-hidden rounded-2xl bg-card text-foreground shadow-float transition-[opacity,scale,display,overlay] transition-discrete duration-150 ease-out not-open:scale-[0.98] not-open:opacity-0 open:flex lg:right-auto lg:w-100 lg:origin-top-left starting:open:scale-[0.98] starting:open:opacity-0"
      id={id}
      onBeforeToggle={placeByButton}
      onToggle={({ newState }) => {
        onToggle(newState === "open");
        if (newState === "open") panel.current?.focus({ preventScroll: true });
      }}
      popover="auto"
      ref={panel}
      role="dialog"
      tabIndex={-1}
    >
      <header className="flex h-11 shrink-0 items-center justify-between border-b pr-1.5 pl-4">
        <h2 className="text-ui font-medium">Notifications</h2>
        <IconButton icon="close" label="Close" onClick={close} size="sm" />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {!data && (failure ? <LoadFailure failure={failure} onRetry={onRetry} /> : <div className="p-3"><RowsSkeleton label="Loading notifications" rows={3} /></div>)}
        {data?.items.length === 0 && (
          <EmptyState title="No notifications yet">
            You hear about it here when a destination stops accepting events, when Relaymark gives up on a delivery, and when everything arrived after all.
          </EmptyState>
        )}
        {data && data.items.length > 0 && <NotificationList isNew={isNew} items={data.items} onFollow={close} />}
      </div>
      {data && data.items.length > 0 && (
        <footer className="flex min-h-11 shrink-0 items-center justify-between gap-3 border-t px-2 text-ui text-muted-foreground">
          <ButtonLink href="/dashboard/incidents" onClick={close} size="sm" variant="ghost">
            All incidents
          </ButtonLink>
          {failure && <span className="pr-2" role="status">We could not check for new ones just now.</span>}
          {!failure && older > 0 && (
            <Button onClick={onMarkAllRead} size="sm" variant="ghost">
              Mark {formatCount(older, "older one")} as read
            </Button>
          )}
        </footer>
      )}
    </div>
  );
}
