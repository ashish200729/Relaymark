import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { finishAttempt, requeueStranded, schema, startAttempt } from "@relaymark/db";
import { createTestDatabase } from "@relaymark/db/testing";
import { createSendEvent, createSendToTestApp } from "@relaymark/sending";
import { and, eq, inArray, sql } from "drizzle-orm";
import { pino } from "pino";
import { runWorker } from "../src/worker.ts";
import { createShop, refuse, SECRETS_KEY, startApp, until, type Behaviour } from "./shop.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
// Nobody takes jobs here, so a test can stand still between two steps.
let quiet: typeof database;
let working: Promise<void>;
const shutdown = new AbortController();

before(async () => {
  [database, quiet] = await Promise.all([createTestDatabase(), createTestDatabase()]);
  working = runWorker({
    databaseUrl: database.url,
    secretsKey: SECRETS_KEY,
    sendEvent: createSendEvent({ isAllowed: (address) => address === "127.0.0.1", timeoutMs: 1_000 }),
    sendToTestApp: createSendToTestApp(() => ""),
    log: pino({ level: "silent" }),
    signal: shutdown.signal,
  });
});
after(async () => {
  shutdown.abort();
  await working;
  await Promise.all([database.close(), quiet.close()]);
});

type Shop = Awaited<ReturnType<typeof createShop>>;

const receiveMany = (shop: Shop, amount: number) => Promise.all(Array.from({ length: amount }, () => shop.receive()));

const countIn = (shop: Shop, eventIds: string[], state: (typeof schema.DELIVERY_STATES)[number]) =>
  shop.db.$count(schema.deliveries, and(inArray(schema.deliveries.eventId, eventIds), eq(schema.deliveries.state, state)));

// As after hours of failing: everything that waits, waits for another two.
async function waitForLong(shop: Shop, eventIds: string[]): Promise<void> {
  const isOurs = and(inArray(schema.deliveries.eventId, eventIds), eq(schema.deliveries.state, "retrying"));
  const waiting = await shop.db
    .update(schema.deliveries)
    .set({ nextAttemptAt: sql`now() + interval '2 hours'` })
    .where(isOurs)
    .returning({ jobId: schema.deliveries.jobId });
  await shop.db.execute(sql`update pgboss.job set start_after = now() + interval '2 hours'
    where id in ${waiting.map(({ jobId }) => jobId)} and state = 'created'`);
}

describe("after an outage", { concurrency: true }, () => {
  test("everything that waits arrives within seconds of the first event the app accepts, a few at a time", async (context) => {
    let current = 0;
    let most = 0;
    const app = await startApp(context, refuse);
    const shop = await createShop(context, database.db, [app.url]);
    const missed = await receiveMany(shop, 60);
    await until(async () => (await countIn(shop, missed, "retrying")) === 60);
    await waitForLong(shop, missed);
    app.arrived.length = 0;
    app.behaviour = (response) => {
      most = Math.max(most, (current += 1));
      setTimeout(() => {
        current -= 1;
        response.end("ok");
      }, 20);
    };

    const back = Date.now();
    await shop.receive();
    await until(async () => (await countIn(shop, missed, "delivered")) === 60);
    const took = Date.now() - back;
    assert.ok(took < 12_000, `${took} ms`);
    assert.equal(app.arrived.length, 61, "each arrived once");
    assert.ok(most <= 3, `${most} at the same time`);
    const [incident] = await shop.db.select().from(schema.incidents).where(eq(schema.incidents.appId, shop.apps[0]?.id ?? ""));
    assert.ok(incident?.resolvedAt);
  });

  test("an app that always refuses one kind of event gets it once more, not with every event it accepts", async (context) => {
    const picky: Behaviour = (response, { body }) => void (String(body).includes("poison") ? response.writeHead(422).end("No.") : response.end("ok"));
    const app = await startApp(context, picky);
    const shop = await createShop(context, database.db, [app.url]);
    const refused = await shop.receive(Buffer.from('{"poison":true}'));
    const isWaiting = async () => (await countIn(shop, [refused], "retrying")) === 1;
    const countRefused = () => app.arrived.filter(({ body }) => String(body).includes("poison")).length;
    await until(isWaiting);

    for (let round = 0; round < 4; round += 1) {
      await waitForLong(shop, [refused]);
      const accepted = await shop.receive();
      await until(async () => (await countIn(shop, [accepted], "delivered")) === 1);
      // Its one extra try, which fails like the others.
      await until(async () => countRefused() === 2 && (await isWaiting()));
    }
    const [delivery] = await shop.readDeliveries(refused);
    assert.equal(delivery?.attempts, 2);
    assert.ok((delivery.nextAttemptAt?.getTime() ?? 0) > Date.now() + 60 * 60_000, "it waits as planned");
  });
});

const ok = { durationMs: 5, result: { kind: "response" as const, status: 200, body: "ok" } };
const down = { durationMs: 5, result: { kind: "response" as const, status: 503, body: "down" } };

// Plays the worker, one step at a time.
async function openShop(context: TestContext) {
  const shop = await createShop(context, quiet.db, [null]);
  const { db, queue } = shop;
  const start = async (eventId: string) => {
    const [delivery] = await shop.readDeliveries(eventId);
    assert.ok(delivery);
    const job = { id: delivery.jobId ?? "", deliveryId: delivery.id };
    const started = await startAttempt(db, queue, job);
    assert.ok(started);
    return { job, finish: (answer: typeof ok) => finishAttempt(db, queue, job, started.number, answer) };
  };
  const readIncident = async () =>
    (await db.select().from(schema.incidents).where(eq(schema.incidents.appId, shop.apps[0]?.id ?? "")))[0];
  return {
    ...shop,
    start,
    attempt: async (eventId: string, answer: typeof ok) => (await start(eventId)).finish(answer),
    readIncident,
    read: async (eventId: string) => {
      const [delivery] = await shop.readDeliveries(eventId);
      assert.ok(delivery);
      return delivery;
    },
    countBatches: async () => {
      const id = (await readIncident())?.id;
      return (await db.execute(sql`select 1 from pgboss.job where name = 'replay' and data ->> 'incidentId' = ${id}`)).rows.length;
    },
  };
}

test("only what waits is brought forward, and nothing is lost when the worker stops right after", async (context) => {
  const shop = await openShop(context);
  const events = await receiveMany(shop, 6);
  const [first = "", second = "", sending = "", givenUp = "", arrived = "", fine = ""] = events;
  for (const id of [first, second, sending, givenUp, arrived]) await shop.attempt(id, down);
  await shop.attempt(arrived, ok);
  await shop.db
    .update(schema.deliveries)
    .set({ state: "failed", jobId: null, nextAttemptAt: null })
    .where(eq(schema.deliveries.eventId, givenUp));
  // It failed again since.
  const late = await shop.start(sending);
  await shop.db.update(schema.incidents).set({ acceptedAt: null }).where(eq(schema.incidents.appId, shop.apps[0]?.id ?? ""));
  await waitForLong(shop, events);
  const planned = await shop.read(first);
  const others = () => Promise.all([sending, givenUp, arrived].map(shop.read));
  const before = await others();

  await shop.attempt(fine, ok);
  for (const id of [first, second]) {
    const { state, jobId, nextAttemptAt, attempts, firstAttemptAt } = await shop.read(id);
    assert.deepEqual([state, jobId, attempts], ["retrying", null, 1]);
    assert.ok((nextAttemptAt?.getTime() ?? Infinity) <= Date.now() + 1_000);
    assert.ok(firstAttemptAt, "the time to keep trying goes on");
  }
  assert.deepEqual(await others(), before);
  assert.equal(await startAttempt(shop.db, shop.queue, { id: planned.jobId ?? "", deliveryId: planned.id }), undefined);

  // The job that gives them their jobs is lost with the worker.
  assert.equal(await shop.countBatches(), 1);
  await shop.db.execute(sql`delete from pgboss.job where name = 'replay'`);
  assert.ok((await requeueStranded(shop.db, shop.queue)) >= 2);
  for (const id of [first, second]) assert.deepEqual(await shop.attempt(id, ok), { state: "delivered" });
  assert.deepEqual(await late.finish(ok), { state: "delivered" });
});

test("two that arrive at the same moment bring the others forward once, and a later one does not", async (context) => {
  const shop = await openShop(context);
  const [waiting = "", another = "", ...fine] = await receiveMany(shop, 6);
  await shop.attempt(waiting, down);
  await shop.attempt(another, down);
  await waitForLong(shop, [waiting, another]);

  const [one, two, ...later] = await Promise.all(fine.map(shop.start));
  await Promise.all([one?.finish(ok), two?.finish(ok)]);
  assert.equal(await shop.countBatches(), 1);
  const hurriedAt = (await shop.readIncident())?.hurriedAt;
  assert.ok(hurriedAt);

  await requeueStranded(shop.db, shop.queue);
  await shop.attempt(waiting, down);
  await waitForLong(shop, [waiting]);
  assert.equal((await shop.readIncident())?.acceptedAt, null);
  const { jobId } = await shop.read(waiting);
  await Promise.all(later.map(({ finish }) => finish(ok)));
  assert.equal((await shop.read(waiting)).jobId, jobId, "it keeps its place");
  assert.equal(await shop.countBatches(), 1);
  assert.deepEqual((await shop.readIncident())?.hurriedAt, hurriedAt);
});

test("a few events that an app accepts while it is going down do not use up the hurry", async (context) => {
  const shop = await openShop(context);
  const [waiting = "", early = "", later = ""] = await receiveMany(shop, 3);
  await shop.attempt(waiting, down);
  await shop.attempt(early, ok);
  assert.equal((await shop.readIncident())?.hurriedAt, null);
  assert.ok((await shop.read(waiting)).jobId, "its short wait goes on");

  await shop.attempt(waiting, down);
  await waitForLong(shop, [waiting]);
  await shop.attempt(later, ok);
  assert.ok((await shop.readIncident())?.hurriedAt);
  assert.equal((await shop.read(waiting)).jobId, null);
});
