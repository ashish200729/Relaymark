import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { fromDrizzle, PgBoss, type JobInsert } from "pg-boss";
import { SILENT_AFTER_MS, type Database } from "./client.ts";
import type { Transaction } from "./setup.ts";

// The queue of deliveries, kept in the same Postgres by pg-boss. Each job says
// "make the next attempt for this delivery now". The deliveries table stays the
// truth: a job that is lost can always be made again from it.
const NAME = "deliver";
// Each job here says "give every delivery of this batch its job". Hundreds of
// them take a moment, and nothing should have to wait for it.
const BATCHES = "replay";

// Longer than an attempt can take, so a job that runs out of time belonged to a
// worker that stopped. pg-boss then hands it to another one.
const EXPIRE_SECONDS = 30;

const queueOptions = {
  expireInSeconds: EXPIRE_SECONDS,
  // For a worker that stopped, or a database that did. An app that does not
  // answer is not a failed job: it gets a new one, at the time we choose.
  retryLimit: 5,
  retryDelay: 1,
  retryBackoff: true,
  retryDelayMax: 30,
  // A finished job has nothing to tell that the deliveries do not.
  deleteAfterSeconds: 60 * 60,
  // Wakes the worker at once instead of when it next looks.
  notify: true,
};

// How many requests one app gets at the same time, from all workers together. A
// slow app then never takes the places of the others, and one that just came
// back is not flooded with everything it missed.
const PER_APP = { default: 4, tiers: { retry: 2 } };

export interface Job {
  id: string;
  deliveryId: string;
}

export interface NewJob extends Job {
  appId: string;
  // Empty for now.
  startAt?: Date | null;
  isRetry: boolean;
  // Someone is waiting for exactly this one, so it goes before the others.
  isUrgent?: boolean;
}

// Deliveries that all go now: what someone sent again, or what waited in an
// incident when its app came back.
export type Batch = { replayId: string } | { incidentId: string };

export const newJobId = () => randomUUID();

// Adds jobs in the transaction that saves what they are about. Either both are
// there, or neither.
export type AddJobs = (tx: Transaction, jobs: NewJob[]) => Promise<void>;
export type AddBatch = (tx: Transaction, batch: Batch) => Promise<void>;

export interface Queue {
  // Call these before the transaction: the first time, they read from the database.
  open: () => Promise<AddJobs>;
  openBatches: () => Promise<AddBatch>;
  close: () => Promise<void>;
}

const share = (db: Database, isMigrating: boolean) => ({
  db: { executeSql: (text: string, values?: unknown[]) => db.$client.query(text, values) },
  migrate: isMigrating,
  // Only the worker looks after the queue. Nothing here runs at set times.
  supervise: false,
  schedule: false,
});

// Makes the tables of pg-boss, or brings them up to date.
export async function migrateQueue(db: Database): Promise<void> {
  const boss = new PgBoss(share(db, true));
  boss.on("error", () => {});
  await boss.start();
  try {
    for (const name of [NAME, BATCHES]) {
      await boss.createQueue(name, queueOptions);
      await boss.updateQueue(name, queueOptions);
    }
  } finally {
    await boss.stop({ close: false });
  }
}

type OnError = (error: Error) => void;

export function createQueue(db: Database, onError: OnError): Queue {
  let opening: Promise<PgBoss> | undefined;

  async function start(): Promise<PgBoss> {
    const boss = new PgBoss(share(db, false));
    boss.on("error", onError);
    try {
      return await boss.start();
    } catch (error) {
      await boss.stop({ close: false, graceful: false });
      throw error;
    }
  }

  // After a failure, such as a database that is down, the next one tries again.
  const getBoss = () =>
    (opening ??= start().catch((error: unknown) => {
      opening = undefined;
      throw error;
    }));

  return {
    async open() {
      const boss = await getBoss();
      return async (tx, jobs) => {
        if (jobs.length === 0) return;
        const inserts = jobs.map(
          ({ id, deliveryId, appId, startAt, isRetry, isUrgent }): JobInsert => ({
            id,
            data: { deliveryId },
            startAfter: startAt ?? undefined,
            // What just arrived goes before what is tried again, however much that is.
            priority: isUrgent ? 1 : isRetry ? -1 : 0,
            group: { id: appId, ...(isRetry && { tier: "retry" }) },
          }),
        );
        await boss.insert(NAME, inserts, { db: fromDrizzle(tx, sql) });
      };
    },

    async openBatches() {
      const boss = await getBoss();
      return async (tx, batch) => {
        await boss.insert(BATCHES, [{ data: batch }], { db: fromDrizzle(tx, sql) });
      };
    },

    async close() {
      const boss = await opening?.catch(() => undefined);
      await boss?.stop({ close: false });
    },
  };
}

export interface ConsumerOptions {
  url: string;
  // One of them only listens for new jobs.
  connections: number;
  // How many attempts this worker makes at the same time.
  concurrency: number;
  onError: OnError;
  handle: (job: Job) => Promise<void>;
  // Gives the deliveries of a batch their jobs.
  startBatch: (batch: Batch) => Promise<void>;
  // Takes no new jobs once this aborts, and gives the current ones this long to finish.
  signal: AbortSignal;
  stopTimeoutMs: number;
}

// How often the queue is checked for jobs of a worker that stopped.
const SUPERVISE_SECONDS = 10;
// The worker is told about new jobs. This is for a message that got lost.
const POLL_SECONDS = 10;

// Hands jobs to the worker until the signal aborts. Waits for the database when
// it is not there yet, or not migrated yet.
export async function consumeJobs(options: ConsumerOptions): Promise<void> {
  const { url, connections, concurrency, onError, handle, startBatch, signal, stopTimeoutMs } = options;
  const connection = {
    connectionString: url,
    application_name: "relaymark worker",
    max: connections - 1,
    connectionTimeoutMillis: 5_000,
    options: "-c statement_timeout=10000",
    // pg-boss hands this on to the driver. Without it, a connection that went
    // silent would keep the worker waiting for a quarter of an hour.
    query_timeout: SILENT_AFTER_MS,
  };
  const boss = new PgBoss({
    ...connection,
    migrate: false,
    schedule: false,
    useListenNotify: true,
    superviseIntervalSeconds: SUPERVISE_SECONDS,
    monitorIntervalSeconds: SUPERVISE_SECONDS,
  });
  boss.on("error", onError);
  const stopped = new Promise<void>((resolve, reject) => {
    signal.addEventListener("abort", () => void boss.stop({ timeout: stopTimeoutMs }).then(resolve, reject), { once: true });
  });
  try {
    await boss.start({ attempts: Number.MAX_SAFE_INTEGER });
  } catch (error) {
    // Told to stop while it was still waiting.
    if (signal.aborted) return stopped;
    throw error;
  }
  const polling = {
    pollingIntervalSeconds: 2,
    notifyPollingIntervalSeconds: POLL_SECONDS,
    // While there is more to do, the next job starts as soon as one is done.
    burstWhenBatchFull: true,
  };
  await boss.work<Batch>(BATCHES, polling, async ([job]) => {
    if (job) await startBatch(job.data);
  });
  await boss.work<Pick<Job, "deliveryId">>(
    NAME,
    { ...polling, localConcurrency: concurrency, groupConcurrency: PER_APP },
    async ([job]) => {
      if (job) await handle({ id: job.id, deliveryId: job.data.deliveryId });
    },
  );
  return stopped;
}

// Whether the queue still holds the job of a delivery.
export const isQueued = (jobId: unknown) =>
  sql`exists (select 1 from pgboss.job where job.name = ${NAME} and job.id = ${jobId} and job.state < 'completed')`;
