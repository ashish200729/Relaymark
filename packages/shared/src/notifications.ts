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
  // Every event in it came from the playground.
  isSimulated: boolean;
  // Deliveries as they are now, so an old message does not claim what is no
  // longer true: how many failed, how many of them arrived after all, and how
  // many Relaymark gave up on.
  affected: number;
  arrived: number;
  needsYou: number;
}

export interface Notifications {
  // Newest first.
  items: Notification[];
  unread: number;
  // What is open now, whether or not someone read about it.
  open: {
    // Deliveries that Relaymark gave up on.
    needsYou: number;
    incidents: number;
  };
}
