import { countStoredBytes, type Database } from "@relaymark/db";
import { MAX_PROJECT_BYTES } from "@relaymark/shared";
import { RequestError } from "../lib/request-error.ts";

const COUNT_AGAIN_MS = 10 * 60_000;

// Everybody shares one database, and one project that fills it would stop the
// others. Counting is slow for a large project, so it happens now and then, and
// what was added since is remembered here.
export function createStorage(db: Database) {
  const known = new Map<string, { bytes: number; countedAt: number }>();

  return {
    async makeSureItFits(projectId: string, bytes: number): Promise<void> {
      let stored = known.get(projectId);
      if (!stored || Date.now() - stored.countedAt > COUNT_AGAIN_MS) {
        stored = { bytes: await countStoredBytes(db, projectId), countedAt: Date.now() };
        known.set(projectId, stored);
      }
      if (stored.bytes + bytes > MAX_PROJECT_BYTES) {
        throw new RequestError("limit-reached", "This project has no room for more events.", { statusCode: 507, retryAfterSeconds: 3_600 });
      }
      stored.bytes += bytes;
    },
  };
}
