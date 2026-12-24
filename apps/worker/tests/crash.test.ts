import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
import { after, before, test, type TestContext } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { finishAttempt, startAttempt } from "@relaymark/db";
import { createTestDatabase } from "@relaymark/db/testing";
import { sql } from "drizzle-orm";
import { accept, createShop, ignore, refuse, skipWait, startApp, until } from "./shop.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
before(async () => {
  database = await createTestDatabase();
});
after(() => database.close());

function startWorker(context: TestContext, nodeOptions: string[] = []) {
  const child = spawn("node", [...nodeOptions, join(import.meta.dirname, "run-worker.ts")], {
    env: { ...process.env, DATABASE_URL: database.url },
    stdio: ["ignore", "inherit", "inherit"],
  });
  const exited = once(child, "exit");
  const stop = async (signal: NodeJS.Signals) => {
    child.kill(signal);
    const [code] = (await exited) as [number | null];
    return code;
  };
  context.after(() => stop("SIGKILL"));
  return { stop };
}

test("a worker that is killed in the middle of a request loses nothing", async (context) => {
  const app = await startApp(context, ignore);
  const shop = await createShop(context, database.db, [app.url]);
  const first = startWorker(context);
  const eventId = await shop.receive();
  await until(() => Promise.resolve(app.arrived.length === 1));
  await first.stop("SIGKILL");
  const [left] = await shop.readDeliveries(eventId);
  assert.equal(left?.state, "delivering");

  // As if the time a job may take had passed.
  await database.db.execute(sql`update pgboss.job set started_on = now() - interval '1 minute' where state = 'active'`);
  app.behaviour = accept;
  startWorker(context);
  await until(async () => (await shop.readDeliveries(eventId))[0]?.state === "retrying", 30);
  await skipWait(database.db, left.id);
  await until(async () => (await shop.readDeliveries(eventId))[0]?.state === "delivered");

  const attempts = await shop.readAttempts(left.id);
  assert.equal(attempts.length, 2);
  assert.match(attempts[0]?.error ?? "", /^Relaymark stopped before an answer came/);
  assert.equal(attempts[0]?.durationMs, null);
  assert.equal(attempts[1]?.responseStatus, 200);
  assert.deepEqual(app.arrived.map(({ headers }) => headers["relaymark-delivery-id"]), [left.id, left.id]);
});

test("a worker that is told to stop finishes its requests first", async (context) => {
  const app = await startApp(context, (response) => void setTimeout(() => response.end("ok"), 1_500));
  const shop = await createShop(context, database.db, [app.url]);
  const worker = startWorker(context);
  const eventId = await shop.receive();
  await until(() => Promise.resolve(app.arrived.length === 1));
  assert.equal(await worker.stop("SIGTERM"), 0);
  assert.equal((await shop.readDeliveries(eventId))[0]?.state, "delivered");
});

// An app refuses a signature that is more than 5 minutes old.
test("a worker whose clock is an hour ahead signs and waits by the time of the database", async (context) => {
  const app = await startApp(context, refuse);
  const shop = await createShop(context, database.db, [app.url]);
  const wrongClock = `const Real = Date; globalThis.Date = class extends Real {
    constructor(...time) { super(...(time.length ? time : [Real.now() + 3600000])); }
    static now() { return Real.now() + 3600000; }
  };`;
  startWorker(context, ["--import", `data:text/javascript,${encodeURIComponent(wrongClock)}`]);
  const eventId = await shop.receive();
  const [delivery] = await until(async () => {
    const found = await shop.readDeliveries(eventId);
    return found[0]?.state === "retrying" && found;
  });
  const [, signedAt] = /^t=(\d+),/.exec(String(app.arrived[0]?.headers["stripe-signature"])) ?? [];
  assert.ok(Math.abs(Date.now() / 1_000 - Number(signedAt)) < 60, `signed at ${signedAt}`);
  assert.ok((delivery?.nextAttemptAt?.getTime() ?? Infinity) - Date.now() < 15_000);
});

test("a connection that is cut in the middle of a transaction only fails that transaction", async () => {
  const { db } = database;
  const cut = db.transaction(async (tx) => {
    const { rows } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    await db.execute(sql`select pg_terminate_backend(${rows[0]?.pid})`);
    await wait(100);
    await tx.execute(sql`select 1`);
  });
  await assert.rejects(cut);
  assert.equal((await db.execute(sql`select 1`)).rows.length, 1);
});

test("two jobs for one delivery send it once, and a no that comes too late changes nothing", async (context) => {
  const shop = await createShop(context, database.db, [null]);
  const { db, queue } = shop;
  const eventId = await shop.receive();
  const read = async () => {
    const [delivery] = await shop.readDeliveries(eventId);
    assert.ok(delivery?.jobId);
    return { id: delivery.jobId, deliveryId: delivery.id, delivery };
  };
  const job = await read();
  const stale = { id: crypto.randomUUID(), deliveryId: job.deliveryId };
  assert.equal(await startAttempt(db, queue, stale), undefined);

  // The queue may hand out the same job twice at the same moment.
  const started = await Promise.all([startAttempt(db, queue, job), startAttempt(db, queue, job)]);
  assert.equal(started.filter(Boolean).length, 1);

  // The second one took the first for a worker that stopped, and planned the next.
  const next = await read();
  assert.equal(next.delivery.state, "retrying");
  assert.notEqual(next.id, job.id);
  const accepted = { durationMs: 5, result: { kind: "response" as const, status: 200, body: "ok" } };
  const refused = { durationMs: 5, result: { kind: "response" as const, status: 500, body: "closed" } };
  assert.equal(await finishAttempt(db, queue, job, 1, refused), undefined);
  assert.equal((await read()).id, next.id);

  const second = await startAttempt(db, queue, next);
  assert.equal(second?.number, 2);
  assert.equal(await finishAttempt(db, queue, job, 1, accepted), undefined, "another one is on its way");
  assert.deepEqual(await finishAttempt(db, queue, next, 2, accepted), { state: "delivered" });
  assert.equal(await finishAttempt(db, queue, next, 2, accepted), undefined);
  assert.equal(await startAttempt(db, queue, next), undefined, "a job that comes back later does nothing");
});

test("a yes that comes late still counts when nothing was sent since", async (context) => {
  const shop = await createShop(context, database.db, [null]);
  const { db, queue } = shop;
  const eventId = await shop.receive();
  const [delivery] = await shop.readDeliveries(eventId);
  const job = { id: delivery?.jobId ?? "", deliveryId: delivery?.id ?? "" };
  await startAttempt(db, queue, job);
  // The queue thinks the worker stopped, and hands the job to another one.
  await startAttempt(db, queue, job);
  const [written] = await shop.readDeliveries(eventId);
  assert.equal(written?.state, "retrying");

  const accepted = { durationMs: 5, result: { kind: "response" as const, status: 200, body: "ok" } };
  assert.deepEqual(await finishAttempt(db, queue, job, 1, accepted), { state: "delivered" });
  const [arrived] = await shop.readDeliveries(eventId);
  assert.deepEqual([arrived?.state, arrived?.jobId, arrived?.nextAttemptAt], ["delivered", null, null]);
  const [attempt] = await shop.readAttempts(job.deliveryId);
  assert.deepEqual([attempt?.responseStatus, attempt?.error], [200, null]);
  assert.equal(await startAttempt(db, queue, { id: written.jobId ?? "", deliveryId: job.deliveryId }), undefined, "the planned try does nothing");
});
