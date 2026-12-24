import type { Database, Queue } from "@relaymark/db";

export function createReplaysService(options: { db: Database; queue: Queue }) {
  return options;
}

export type ReplaysService = ReturnType<typeof createReplaysService>;
