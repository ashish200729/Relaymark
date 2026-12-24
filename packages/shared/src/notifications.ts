// "outage" when a destination keeps failing, "needs-you" when Relaymark gave up
// on something, and "resolved" when everything arrived after all.
export const NOTIFICATION_KINDS = ["outage", "needs-you", "resolved"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export interface Notification {
  id: string;
  kind: NotificationKind;
  at: string;
  isRead: boolean;
  incidentId: string;
  destination: string;
  // As they are now, so an old message does not claim what is no longer true.
  affected: number;
  needsYou: number;
}

export interface Notifications {
  // Newest first.
  items: Notification[];
  unread: number;
}
