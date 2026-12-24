"use client";

import { IconButton } from "@/components/ui/button";
import { formatCount } from "@/lib/format";
import { useNotifications } from "./notifications";

// On a narrow screen the sidebar is out of sight, so every page has the bell in
// its top bar.
export function Bell() {
  const { panelId, unread } = useNotifications();
  return (
    <span className="relative inline-flex lg:hidden">
      <IconButton
        aria-haspopup="dialog"
        icon="bell"
        label={unread > 0 ? `Notifications, ${formatCount(unread, "unread", "unread")}` : "Notifications"}
        popoverTarget={panelId}
      />
      {unread > 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0.5 left-1/2 min-w-4 rounded-full bg-foreground px-1 text-center text-[0.625rem]/4 font-medium text-background tabular-nums ring-2 ring-card"
        >
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </span>
  );
}
