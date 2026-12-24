import assert from "node:assert/strict";
import { createQueue, finishAttempt, schema, startAttempt, type AttemptAnswer, type Database } from "@relaymark/db";
import { and, eq, isNotNull, sql } from "drizzle-orm";

const answer = (status: number, durationMs: number): AttemptAnswer => ({ durationMs, result: { kind: "response", status, body: "" } });
export const works = answer(200, 40);
export const isDown = answer(503, 90);
export const isUnreachable: AttemptAnswer = { durationMs: 10_000, result: { kind: "no-response", reason: "No answer after 10 seconds" } };

// Does what the worker does, so a test decides what each app answers and when.
export function playWorker(db: Database) {
  const queue = createQueue(db, (error) => console.error(error));

  // Tries everything that is on its way to an app, whenever that was planned.
  async function deliver(appId: string, result: AttemptAnswer, { eventId, isLastTry = false }: { eventId?: string; isLastTry?: boolean } = {}) {
    const isWanted = and(
      eq(schema.deliveries.appId, appId),
      isNotNull(schema.deliveries.jobId),
      eventId ? eq(schema.deliveries.eventId, eventId) : undefined,
    );
    if (isLastTry) await db.update(schema.deliveries).set({ firstAttemptAt: sql`now() - interval '9 days'` }).where(isWanted);
    const open = await db.select().from(schema.deliveries).where(isWanted);
    assert.ok(open.length > 0, "nothing is on its way to this app");
    for (const { id, jobId } of open) {
      const job = { id: jobId ?? "", deliveryId: id };
      const started = await startAttempt(db, queue, job);
      assert.ok(started);
      await finishAttempt(db, queue, job, started.number, result);
    }
  }
  return { deliver, stop: () => queue.close() };
}
