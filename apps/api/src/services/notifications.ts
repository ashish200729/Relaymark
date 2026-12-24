import { countOpen, markRead, readNotifications, type Database } from "@relaymark/db";
import type { Notifications } from "@relaymark/shared";

const SHOWN = 30;

// What someone should know although they were not looking.
export function createNotificationsService({ db }: { db: Database }) {
  return {
    async read(ownerId: string): Promise<Notifications> {
      const [items, { unread, ...open }] = await Promise.all([readNotifications(db, ownerId, SHOWN), countOpen(db, ownerId)]);
      return {
        items: items.map(({ createdAt, readAt, counts, ...item }) => ({
          ...item,
          at: createdAt.toISOString(),
          isRead: readAt !== null,
          isSimulated: counts?.isSimulated ?? false,
          affected: counts?.affected ?? 0,
          arrived: counts?.arrived ?? 0,
          needsYou: counts?.needsYou ?? 0,
        })),
        unread,
        open,
      };
    },

    async markRead(ownerId: string, ids?: string[]): Promise<{ unread: number }> {
      await markRead(db, ownerId, ids);
      return { unread: (await countOpen(db, ownerId)).unread };
    },
  };
}

export type NotificationsService = ReturnType<typeof createNotificationsService>;
