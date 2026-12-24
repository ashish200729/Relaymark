import type { Database } from "@relaymark/db";

export function createNotificationsService(options: { db: Database }) {
  return options;
}

export type NotificationsService = ReturnType<typeof createNotificationsService>;
