"use client";

import type { Notification, Notifications as NotificationsData } from "@relaymark/shared";
import { createContext, use, useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from "react";
import { useToast } from "@/components/ui/toast";
import { formatCount } from "@/lib/format";
import { sendRequest } from "@/lib/send-request";
import { LIVE_MS, useLive } from "@/lib/use-live";
import { NotificationPanel } from "./panel";
import { describeNotification } from "./words";

interface Notifications {
  // For the button that opens the list.
  panelId: string;
  // Zero until the first answer.
  unread: number;
  open: NotificationsData["open"];
}

const NotificationsContext = createContext<Notifications | null>(null);

export function useNotifications(): Notifications {
  const notifications = use(NotificationsContext);
  if (!notifications) throw new Error("useNotifications needs a NotificationsProvider above it");
  return notifications;
}

// One that became true a second time is new again, although its id is the same.
const getKey = ({ id, at }: Notification) => `${id} ${at}`;

// Without ids, all of them.
const markRead = (ids?: string[]) => sendRequest("POST", "/api/notifications/read", { ids });

// Says once that something came in while someone was looking at the dashboard.
function useNewsToast(items: Notification[] | undefined, isOpen: boolean) {
  const showToast = useToast();
  const known = useRef<ReadonlySet<string>>(undefined);
  useEffect(() => {
    if (!items) return;
    const before = known.current;
    known.current = new Set(items.map(getKey));
    const news = items.filter((item) => !item.isRead && before?.has(getKey(item)) === false);
    const [first] = news;
    if (!first || isOpen) return;
    if (news.length > 1) return showToast({ title: formatCount(news.length, "new notification"), isProblem: news.some(({ kind }) => kind !== "resolved") });
    const { title, detail } = describeNotification(first);
    showToast({ title, description: detail, isProblem: first.kind !== "resolved" });
  }, [items, isOpen, showToast]);
}

// What someone should know although they were not looking, and how much is open.
// Asked for once, for the sidebar and every page.
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const panelId = useId();
  const [isOpen, setIsOpen] = useState(false);
  // Read a moment ago. They still show as new until the list closes.
  const [justRead, setJustRead] = useState<ReadonlySet<string>>(new Set());
  const { data, failure, retry } = useLive<NotificationsData>("/api/notifications", LIVE_MS);
  useNewsToast(data?.items, isOpen);

  const finishRead = useEffectEvent((ids: string[]) => {
    setJustRead((before) => new Set([...before, ...ids]));
    retry();
  });
  // Whoever opens the list has seen what is in it, also what comes in after.
  useEffect(() => {
    const ids = isOpen && data ? data.items.filter(({ isRead }) => !isRead).map(({ id }) => id) : [];
    if (ids.length === 0) return;
    // What could not be saved is tried again with the next answer.
    void markRead(ids).then(({ failure: problem }) => problem || finishRead(ids));
  }, [isOpen, data]);

  return (
    <NotificationsContext value={{ panelId, unread: data?.unread ?? 0, open: data?.open ?? { needsYou: 0, incidents: 0 } }}>
      {children}
      <NotificationPanel
        data={data}
        failure={failure}
        id={panelId}
        isNew={({ id, isRead }) => !isRead || justRead.has(id)}
        onMarkAllRead={() => void markRead().then(retry)}
        onRetry={retry}
        onToggle={(next) => {
          setIsOpen(next);
          if (next) setJustRead(new Set());
        }}
      />
    </NotificationsContext>
  );
}
