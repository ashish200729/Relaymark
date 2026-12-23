import { eq, sql } from "drizzle-orm";
import type { Database } from "./client.ts";
import { workerHeartbeats } from "./schema.ts";

const WORKER_NAME = "delivery";
const STALE_AFTER_SECONDS = 30;

export const HEARTBEAT_INTERVAL_MS = 10_000;

export type WorkerStatus = "running" | "stopped" | "never started";

// Both sides use the database clock, so the API and the worker can run on
// machines whose clocks disagree.
export async function recordHeartbeat(db: Database): Promise<void> {
  await db
    .insert(workerHeartbeats)
    .values({ name: WORKER_NAME, lastSeenAt: sql`now()` })
    .onConflictDoUpdate({ target: workerHeartbeats.name, set: { lastSeenAt: sql`now()` } });
}

export async function readWorkerStatus(db: Database): Promise<WorkerStatus> {
  const [heartbeat] = await db
    .select({
      isRecent: sql<boolean>`${workerHeartbeats.lastSeenAt} > now() - make_interval(secs => ${STALE_AFTER_SECONDS})`,
    })
    .from(workerHeartbeats)
    .where(eq(workerHeartbeats.name, WORKER_NAME));

  if (!heartbeat) return "never started";
  return heartbeat.isRecent ? "running" : "stopped";
}
