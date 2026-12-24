import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { finishAttempt, schema, startAttempt } from "@relaymark/db";
import { createTestDatabase } from "@relaymark/db/testing";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { createShop, until } from "./shop.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
before(async () => {
  database = await createTestDatabase();
});
after(() => database.close());

const ok = { durationMs: 5, result: { kind: "response" as const, status: 200, body: "ok" } };
const down = { durationMs: 5, result: { kind: "response" as const, status: 503, body: "down" } };

// Plays the worker, so each test decides what the app answers and when.
async function openShop(context: TestContext, apps = 1) {
  const shop = await createShop(context, database.db, Array.from({ length: apps }, () => null));
  const { db, queue } = shop;
  const appIds = shop.apps.map(({ id }) => id);

  async function attempt(eventId: string, answer: typeof ok | typeof down, app = 0) {
    const delivery = (await shop.readDeliveries(eventId))[app];
    const job = { id: delivery?.jobId ?? "", deliveryId: delivery?.id ?? "" };
    const started = await startAttempt(db, queue, job);
    assert.ok(started);
    return finishAttempt(db, queue, job, started.number, answer);
  }
  return {
    ...shop,
    attempt,
    readIncidents: () => db.select().from(schema.incidents).where(inArray(schema.incidents.appId, appIds)).orderBy(asc(schema.incidents.startedAt)),
    readKinds: async () =>
      (
        await db
          .select({ kind: schema.notifications.kind })
          .from(schema.notifications)
          .where(eq(schema.notifications.projectId, shop.source.projectId))
          .orderBy(asc(schema.notifications.kind))
      ).map(({ kind }) => kind),
    receiveMany: (amount: number) => Promise.all(Array.from({ length: amount }, () => shop.receive())),
    change: (id: string, changes: Partial<typeof schema.incidents.$inferInsert>) =>
      db.update(schema.incidents).set(changes).where(eq(schema.incidents.id, id)),
  };
}

// Starts an attempt that fails, and does something else while its answer is being
// saved: it has its time and its locks, but is not committed.
async function whileSaving(shop: Awaited<ReturnType<typeof openShop>>, eventId: string, work: (tx: { isWaiting: (amount: number) => Promise<unknown> }) => Promise<void>) {
  const { db, queue } = shop;
  const [delivery] = await shop.readDeliveries(eventId);
  const job = { id: delivery?.jobId ?? "", deliveryId: delivery?.id ?? "" };
  await startAttempt(db, queue, job);
  let saving: ReturnType<typeof finishAttempt> | undefined;
  await db.transaction(async (tx) => {
    await tx.select().from(schema.deliveryAttempts).where(eq(schema.deliveryAttempts.deliveryId, job.deliveryId)).for("update");
    const blocked = sql`with recursive blocked as (
      select pid from pg_stat_activity where pg_backend_pid() = any(pg_blocking_pids(pid))
      union select next.pid from pg_stat_activity next join blocked on blocked.pid = any(pg_blocking_pids(next.pid))
    ) select pid from blocked`;
    const isWaiting = (amount: number) => until(async () => (await tx.execute(blocked)).rows.length >= amount, 10);
    saving = finishAttempt(db, queue, job, 1, down);
    await isWaiting(1);
    await work({ isWaiting });
  });
  return saving;
}

describe("outages", { concurrency: 4 }, () => {
  test("everything that fails at the same moment is one incident, and it ends when the last one arrives", async (context) => {
    const shop = await openShop(context);
    const events = await shop.receiveMany(12);
    await Promise.all(events.map((id) => shop.attempt(id, down)));
    const [incident, ...others] = await shop.readIncidents();
    assert.ok(incident);
    assert.equal(others.length, 0);
    assert.deepEqual([incident.resolvedAt, incident.acceptedAt], [null, null]);
    assert.deepEqual(await shop.readKinds(), ["outage"]);

    const [first = "", ...rest] = events;
    await shop.attempt(first, ok);
    const [recovering] = await shop.readIncidents();
    assert.ok(recovering?.acceptedAt);
    assert.equal(recovering.resolvedAt, null);

    // Together, because the last two must not both think the other is missing.
    await Promise.all(rest.map((id) => shop.attempt(id, ok)));
    assert.ok((await shop.readIncidents())[0]?.resolvedAt);
    assert.deepEqual(await shop.readKinds(), ["outage", "resolved"]);
  });

  test("one failure that fixes itself is an incident nobody is told about", async (context) => {
    const shop = await openShop(context);
    const [id = ""] = await shop.receiveMany(1);
    await shop.attempt(id, down);
    await shop.attempt(id, ok);
    assert.ok((await shop.readIncidents())[0]?.resolvedAt);
    assert.deepEqual(await shop.readKinds(), []);
  });

  test("each app has its own incidents", async (context) => {
    const shop = await openShop(context, 2);
    const events = await shop.receiveMany(3);
    for (const id of events) {
      await shop.attempt(id, down, 0);
      await shop.attempt(id, ok, 1);
    }
    assert.deepEqual((await shop.readIncidents()).map(({ appId }) => appId), [shop.apps[0]?.id]);
  });

  test("a failure after the app was fine again for a while is another outage", async (context) => {
    const shop = await openShop(context);
    const [left = "", fine = "", soon = "", later = ""] = await shop.receiveMany(4);
    await shop.attempt(left, down);
    await shop.attempt(fine, ok);
    // Soon after, it still counts as the same one.
    await shop.attempt(soon, down);
    const [incident] = await shop.readIncidents();
    assert.equal((await shop.readIncidents()).length, 1);

    await shop.change(incident?.id ?? "", { acceptedAt: new Date(), lastFailedAt: new Date(Date.now() - 3_600_000) });
    await shop.attempt(later, down);
    const incidents = await shop.readIncidents();
    assert.equal(incidents.length, 2);
    assert.equal((await shop.readDeliveries(later))[0]?.incidentId, incidents[1]?.id);
    assert.equal((await shop.readDeliveries(left))[0]?.incidentId, incidents[0]?.id, "the first stays where it was");
  });

  test("a failure that is saved late does not undo a recovery that came after it", async (context) => {
    const shop = await openShop(context);
    const [slow = "", fine = "", started = ""] = await shop.receiveMany(3);
    await shop.attempt(started, down);

    await whileSaving(shop, slow, async () => void (await shop.attempt(fine, ok)));

    const [incident, ...others] = await shop.readIncidents();
    assert.equal(others.length, 0);
    assert.equal((await shop.readDeliveries(slow))[0]?.incidentId, incident?.id);
    assert.ok(incident?.acceptedAt, "the last thing the app did was to accept an event");
    assert.ok(incident.lastFailedAt < incident.acceptedAt);
  });

  test("an app can be deleted while its first failure is being saved", async (context) => {
    const shop = await openShop(context);
    const [id = ""] = await shop.receiveMany(1);
    let deleting: Promise<unknown> | undefined;
    const outcome = await whileSaving(shop, id, async ({ isWaiting }) => {
      deleting = shop.db.delete(schema.apps).where(eq(schema.apps.id, shop.apps[0]?.id ?? "")).then();
      await isWaiting(2);
    });
    await deleting;
    assert.equal(outcome?.state, "retrying");
    const [incident] = await shop.db.select().from(schema.incidents).where(eq(schema.incidents.projectId, shop.source.projectId));
    assert.equal(incident?.appId, null);
    assert.equal(incident?.appName, "App 1");
  });

  test("giving up is told once, and told again when it happens again after it was read", async (context) => {
    const shop = await openShop(context);
    const events = await shop.receiveMany(2);
    await Promise.all(events.map((id) => shop.attempt(id, down)));
    const rows = (await Promise.all(events.map((id) => shop.readDeliveries(id)))).flat();
    await database.db
      .update(schema.deliveries)
      .set({ firstAttemptAt: sql`now() - interval '9 days'` })
      .where(inArray(schema.deliveries.id, rows.map(({ id }) => id)));
    const [one = "", two = ""] = events;
    assert.equal((await shop.attempt(one, down))?.state, "failed");
    assert.ok((await shop.readDeliveries(one))[0]?.finishedAt);
    assert.deepEqual(await shop.readKinds(), ["needs-you"]);

    const isRead = () => database.db.select({ readAt: schema.notifications.readAt }).from(schema.notifications).where(eq(schema.notifications.projectId, shop.source.projectId));
    await database.db.update(schema.notifications).set({ readAt: new Date() }).where(eq(schema.notifications.projectId, shop.source.projectId));
    await shop.attempt(two, down);
    assert.deepEqual(await isRead(), [{ readAt: null }]);
    assert.equal((await shop.readIncidents())[0]?.resolvedAt, null, "what failed for good is not a recovery");
  });
});
