import type { AttemptResult } from "@relaymark/shared";
import { and, eq, getTableColumns, inArray, sql, type SQL } from "drizzle-orm";
import type { Database } from "./client.ts";
import { isQueued, newJobId, type AddJobs, type Batch, type Job, type Queue } from "./queue.ts";
import { recordArrival, recordFailure } from "./outages.ts";
import { getNextAttempt } from "./retries.ts";
import { apps, deliveries, deliveryAttempts, events, OPEN_STATES, replays, sources } from "./schema.ts";
import type { Transaction } from "./setup.ts";

const INTERRUPTED = "Relaymark stopped before an answer came. The event may have arrived.";

// One delivery, locked, if it is still as the caller expects. Nothing when it is
// gone or has moved on: then the caller must do nothing, or the event would be
// sent once too often.
async function lockDelivery(tx: Transaction, deliveryId: string, isAsExpected: SQL | undefined) {
  // The app first, because deleting one locks it before its deliveries. The other
  // way around, the two would wait for each other.
  await tx
    .select({ id: apps.id })
    .from(apps)
    .innerJoin(deliveries, eq(deliveries.appId, apps.id))
    .where(eq(deliveries.id, deliveryId))
    .for("key share", { of: apps });
  const [found] = await tx
    .select({
      delivery: getTableColumns(deliveries),
      app: getTableColumns(apps),
      // Everything is timed by the clock of the database.
      now: sql<Date>`clock_timestamp()`.mapWith(deliveries.createdAt),
    })
    .from(deliveries)
    .leftJoin(apps, eq(apps.id, deliveries.appId))
    .where(and(eq(deliveries.id, deliveryId), isAsExpected))
    .for("update", { of: deliveries });
  return found;
}

type Locked = NonNullable<Awaited<ReturnType<typeof lockDelivery>>>;

const setDelivery = (tx: Transaction, id: string, changes: Partial<typeof deliveries.$inferInsert>) =>
  tx.update(deliveries).set(changes).where(eq(deliveries.id, id));

const closeAttempt = (tx: Transaction, { id, attempts }: Locked["delivery"], outcome: Partial<typeof deliveryAttempts.$inferInsert>) =>
  tx
    .update(deliveryAttempts)
    .set(outcome)
    .where(and(eq(deliveryAttempts.deliveryId, id), eq(deliveryAttempts.number, attempts)));

export type DeliveryOutcome = { state: "delivered" | "failed" } | { state: "retrying"; nextAttemptAt: Date };

// Plans the next attempt in the same transaction that saves the failed one, so a
// delivery can never be left without a next step.
async function planNext(
  tx: Transaction,
  addJobs: AddJobs,
  { delivery, app, now }: Locked,
  { retryAfterSeconds, isOurFault = false }: { retryAfterSeconds?: number; isOurFault?: boolean } = {},
): Promise<DeliveryOutcome> {
  const { id, attempts, earlierAttempts, firstAttemptAt } = delivery;
  const nextAttemptAt =
    app &&
    getNextAttempt({
      attempts: attempts - earlierAttempts,
      firstAttemptAt: firstAttemptAt ?? now,
      now,
      retryHours: app.retryHours,
      retryAfterSeconds,
    });
  // A worker that stopped says nothing about the app, until there is no time left.
  if (app && (!isOurFault || !nextAttemptAt)) await recordFailure(tx, delivery, app, now, !nextAttemptAt);
  if (!nextAttemptAt) {
    await setDelivery(tx, id, { state: "failed", jobId: null, finishedAt: now });
    return { state: "failed" };
  }
  const jobId = newJobId();
  await setDelivery(tx, id, { state: "retrying", jobId, nextAttemptAt });
  await addJobs(tx, [{ id: jobId, deliveryId: id, appId: app.id, startAt: nextAttemptAt, isRetry: true }]);
  return { state: "retrying", nextAttemptAt };
}

const PIECE_BYTES = 512 * 1024;

// A large body in pieces. Postgres writes bytes as text on their way here, so all
// of it at once takes five times its size in memory, and an event of 10 MB that
// goes to ten destinations would stop a small worker.
async function readBody(tx: Transaction, eventId: string, size: number): Promise<Buffer> {
  const body = Buffer.alloc(size);
  for (let start = 0; start < size; start += PIECE_BYTES) {
    const [piece] = await tx
      .select({ bytes: sql<Buffer>`substring(${events.body} from ${start + 1}::int for ${PIECE_BYTES}::int)` })
      .from(events)
      .where(eq(events.id, eventId));
    piece?.bytes.copy(body, start);
  }
  return body;
}

async function readEvent(tx: Transaction, eventId: string) {
  const [event] = await tx
    .select({
      id: events.id,
      kind: events.sourceKind,
      headers: events.headers,
      sourceId: events.sourceId,
      secret: sources.secret,
      size: sql<number>`octet_length(${events.body})`,
    })
    .from(events)
    .leftJoin(sources, eq(sources.id, events.sourceId))
    .where(eq(events.id, eventId));
  if (!event) return undefined;
  const { size, ...rest } = event;
  return { ...rest, body: await readBody(tx, eventId, size) };
}

export type EventToSend = NonNullable<Awaited<ReturnType<typeof readEvent>>>;

export interface StartedAttempt {
  number: number;
  startedAt: Date;
  event: EventToSend;
  // Read again each time, because the address may have been corrected.
  app: Pick<typeof apps.$inferSelect, "id" | "url">;
}

// Saves that an attempt begins, and returns what to send. Returns nothing when
// there is nothing to send now.
export async function startAttempt(db: Database, queue: Queue, job: Job): Promise<StartedAttempt | undefined> {
  const addJobs = await queue.open();
  return db.transaction(async (tx) => {
    // Another job may have taken over since.
    const locked = await lockDelivery(tx, job.deliveryId, eq(deliveries.jobId, job.id));
    if (!locked) return undefined;
    const { delivery, app, now } = locked;

    // This job was started before, by a worker that never finished it. Counted as
    // a failure, so an event that stops a worker is not tried again right away.
    if (delivery.state === "delivering") {
      await closeAttempt(tx, delivery, { error: INTERRUPTED });
      await planNext(tx, addJobs, locked, { isOurFault: true });
      return undefined;
    }
    // Waits here until its app is enabled again. Then requeueStranded picks it up.
    if (!app?.isEnabled) {
      await setDelivery(tx, delivery.id, { jobId: null, nextAttemptAt: null });
      return undefined;
    }

    const event = await readEvent(tx, delivery.eventId);
    if (!event) return undefined;
    const number = delivery.attempts + 1;
    await setDelivery(tx, delivery.id, {
      state: "delivering",
      attempts: number,
      firstAttemptAt: delivery.firstAttemptAt ?? now,
      nextAttemptAt: null,
    });
    await tx.insert(deliveryAttempts).values({ deliveryId: delivery.id, number, startedAt: now, replayId: delivery.replayId });
    return { number, startedAt: now, event, app };
  });
}

// It happens while an arrival is saved, which must stay quick. Whatever is above
// this waits as planned.
const HURRIED_AT_ONCE = 20_000;

// Everything in an incident that waits for its next try has it now. It stays the
// same try, in the same time to keep trying. The jobs that were planned are no
// longer theirs, and do nothing. One that is locked is left alone: another worker
// is busy with it, and may be waiting for us.
async function hurry(tx: Transaction, incidentId: string, now: Date): Promise<void> {
  const isWaiting = and(eq(deliveries.incidentId, incidentId), eq(deliveries.state, "retrying"));
  const waiting = tx
    .select({ id: deliveries.id })
    .from(deliveries)
    .where(isWaiting)
    .limit(HURRIED_AT_ONCE)
    .for("update", { skipLocked: true });
  await tx.update(deliveries).set({ jobId: null, nextAttemptAt: now }).where(inArray(deliveries.id, waiting));
}

export interface AttemptAnswer {
  durationMs: number;
  result: AttemptResult;
  retryAfterSeconds?: number;
}

// The event arrived only when the app says so with a 2xx. A redirect does not.
const isAccepted = (result: AttemptResult) => result.kind === "response" && result.status >= 200 && result.status < 300;

// Saves what came back and what happens next. Returns nothing when it came too
// late: this attempt was written off, and another one may be on its way. A yes is
// only too late once there is another one. Until then it saves the event from
// being sent again.
export async function finishAttempt(
  db: Database,
  queue: Queue,
  job: Job,
  number: number,
  { durationMs, result, retryAfterSeconds }: AttemptAnswer,
): Promise<DeliveryOutcome | undefined> {
  const [addJobs, addBatch] = await Promise.all([queue.open(), queue.openBatches()]);
  return db.transaction(async (tx) => {
    const hasArrived = isAccepted(result);
    const isWaiting = inArray(deliveries.state, hasArrived ? ["delivering", "retrying", "failed"] : ["delivering"]);
    const locked = await lockDelivery(tx, job.deliveryId, and(eq(deliveries.attempts, number), isWaiting));
    if (!locked) return undefined;

    await closeAttempt(tx, locked.delivery, {
      durationMs,
      ...(result.kind === "response"
        ? { responseStatus: result.status, responseBody: result.body, error: null }
        : { error: result.reason }),
    });
    if (!hasArrived) return planNext(tx, addJobs, locked, { retryAfterSeconds });
    const { delivery, app, now } = locked;
    await setDelivery(tx, delivery.id, { state: "delivered", jobId: null, nextAttemptAt: null, finishedAt: now });
    const recovered = app ? await recordArrival(tx, delivery, app, now) : [];
    for (const incidentId of recovered) {
      await hurry(tx, incidentId, now);
      await addBatch(tx, { incidentId });
    }
    return { state: "delivered" };
  });
}

// What someone can send again: Relaymark gave up on it, or waits for the next
// try. Never what arrived, and never what is on its way at this moment.
export const canSendAgain = inArray(deliveries.state, ["failed", "retrying"]);

// Starts the chosen deliveries from the beginning, and returns how many there
// were. The database checks the state while it changes each one, so of two
// requests at the same moment only the first finds anything. The job of a try
// that was already planned is no longer theirs, and does nothing.
export async function restartDeliveries(tx: Transaction, replayId: string, isChosen: SQL | undefined): Promise<number> {
  const { rowCount } = await tx
    .update(deliveries)
    .set({
      state: "pending",
      jobId: null,
      replayId,
      earlierAttempts: sql`${deliveries.attempts}`,
      firstAttemptAt: null,
      nextAttemptAt: null,
      finishedAt: null,
    })
    .from(apps)
    .where(and(eq(apps.id, deliveries.appId), eq(apps.isEnabled, true), canSendAgain, isChosen));
  return rowCount ?? 0;
}

const QUEUED_AT_ONCE = 500;

// Gives a job to every open delivery that has none and could be sent now, a part
// at a time. Two workers can do this at the same time. Returns how many there were.
async function giveJobs(db: Database, queue: Queue, { which, isUrgent = false }: { which?: SQL; isUrgent?: boolean } = {}): Promise<number> {
  const addJobs = await queue.open();
  let total = 0;
  for (;;) {
    const found = await db.transaction(async (tx) => {
      const without = await tx
        .select({ id: deliveries.id })
        .from(deliveries)
        .innerJoin(apps, eq(apps.id, deliveries.appId))
        .where(and(eq(apps.isEnabled, true), sql`${deliveries.state} in ${OPEN_STATES}`, sql`not ${isQueued(deliveries.jobId)}`, which))
        .limit(QUEUED_AT_ONCE)
        .for("update", { of: deliveries, skipLocked: true });
      if (without.length === 0) return 0;
      // Asked again now that they are locked: another worker may have given one its
      // job, and even started it, while this one was looking.
      const given = await tx
        .update(deliveries)
        .set({ jobId: sql`gen_random_uuid()` })
        .where(
          and(
            inArray(
              deliveries.id,
              without.map(({ id }) => id),
            ),
            sql`not ${isQueued(deliveries.jobId)}`,
          ),
        )
        .returning();
      await addJobs(
        tx,
        given.flatMap(({ id, jobId, appId, attempts, nextAttemptAt }) =>
          jobId && appId
            ? [{ id: jobId, deliveryId: id, appId, startAt: nextAttemptAt, isRetry: attempts > 0 && !isUrgent, isUrgent }]
            : [],
        ),
      );
      total += given.length;
      return without.length;
    });
    if (found < QUEUED_AT_ONCE) return total;
  }
}

// For deliveries that should have a job and do not: saved before there was a
// worker, held while their app was disabled, or lost with the queue.
export const requeueStranded = (db: Database, queue: Queue): Promise<number> => giveJobs(db, queue);

// Many at once go at the pace of retries, so an app that just came back is not
// flooded. For one that was sent again, someone is watching.
export async function queueBatch(db: Database, queue: Queue, batch: Batch): Promise<number> {
  if ("incidentId" in batch) return giveJobs(db, queue, { which: eq(deliveries.incidentId, batch.incidentId) });
  const { replayId } = batch;
  const [replay] = await db.select({ total: replays.total }).from(replays).where(eq(replays.id, replayId));
  return giveJobs(db, queue, { which: eq(deliveries.replayId, replayId), isUrgent: replay?.total === 1 });
}
