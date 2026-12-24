import type { Database } from "@relaymark/db";

export function createIncidentsService(options: { db: Database }) {
  return options;
}

export type IncidentsService = ReturnType<typeof createIncidentsService>;
