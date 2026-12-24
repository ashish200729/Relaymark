import {
  consumeJobs,
  createDatabase,
  createQueue,
  HEARTBEAT_INTERVAL_MS,
  queueBatch,
  recordHeartbeat,
  requeueStranded,
} from "@relaymark/db";
import { createSecretBox, type SendEvent, type SendToTestApp } from "@relaymark/sending";
import type { Logger } from "pino";
import { createDeliver } from "./deliver.ts";
import { repeat } from "./lib/repeat.ts";

// Attempts at the same time. They mostly wait for an answer. More than all the
// apps of one project can take up, so a project with slow apps holds up nobody else.
const CONCURRENCY = 60;
const SWEEP_INTERVAL_MS = 15_000;
// Longer than a request may take, and shorter than hosts wait before they kill.
const STOP_TIMEOUT_MS = 15_000;

export interface WorkerOptions {
  databaseUrl: string;
  // How many connections to the database it may open in all.
  connections?: number;
  secretsKey: string;
  sendEvent: SendEvent;
  sendToTestApp: SendToTestApp;
  log: Logger;
  signal: AbortSignal;
}

// Delivers events until the signal aborts. Then it lets the current requests
// finish. A database that is down only makes it wait.
export async function runWorker({ databaseUrl, connections = 10, secretsKey, sendEvent, sendToTestApp, log, signal }: WorkerOptions): Promise<void> {
  const ofQueue = Math.ceil(connections * 0.4);
  const database = createDatabase({
    url: databaseUrl,
    connections: connections - ofQueue,
    onConnectionError: (error) => log.error(error, "database connection dropped"),
  });
  const { db } = database;
  const report = (what: string) => (error: unknown) => log.error(error, `${what} failed`);
  const queue = createQueue(db, report("queue"));
  const deliver = createDeliver({ db, queue, secretBox: createSecretBox(secretsKey), sendEvent, sendToTestApp, log });
  const every = (what: string, intervalMs: number, job: () => Promise<void>) =>
    repeat(job, { intervalMs, signal, onError: report(what) });

  await Promise.all([
    every("heartbeat", HEARTBEAT_INTERVAL_MS, () => recordHeartbeat(db)),
    every("sweep", SWEEP_INTERVAL_MS, async () => {
      const found = await requeueStranded(db, queue);
      if (found > 0) log.info({ deliveries: found }, "deliveries without a job were queued again");
    }),
    consumeJobs({
      url: databaseUrl,
      connections: ofQueue,
      concurrency: CONCURRENCY,
      onError: report("queue"),
      // The queue hands a job that throws to a worker again, but does not say why.
      async handle(job) {
        try {
          await deliver(job);
        } catch (error) {
          log.error({ err: error, deliveryId: job.deliveryId }, "delivery failed");
          throw error;
        }
      },
      async startBatch(batch) {
        log.info({ ...batch, deliveries: await queueBatch(db, queue, batch) }, "batch queued");
      },
      signal,
      stopTimeoutMs: STOP_TIMEOUT_MS,
    }),
  ]);
  await queue.close();
  await database.close();
}
