import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { createQueue, readReplay, requeueStranded, schema, startReplay } from "@relaymark/db";
import { createTestDatabase } from "@relaymark/db/testing";
import { createSendEvent, createSendToTestApp } from "@relaymark/sending";
import { eq, inArray, sql } from "drizzle-orm";
import { pino } from "pino";
import { runWorker } from "../src/worker.ts";
import { accept, createShop, refuse, SECRETS_KEY, skipWait, startApp, until, type Behaviour } from "./shop.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let working: Promise<void>;
const shutdown = new AbortController();

before(async () => {
  database = await createTestDatabase();
  working = runWorker({
    databaseUrl: database.url,
    secretsKey: SECRETS_KEY,
    sendEvent: createSendEvent({ isAllowed: (address) => address === "127.0.0.1", timeoutMs: 1_000 }),
    // Every app here has an address of its own.
    sendToTestApp: createSendToTestApp(() => ""),
    log: pino({ level: "silent" }),
    signal: shutdown.signal,
  });
});
after(async () => {
  shutdown.abort();
  await working;
  await database.close();
});

type Shop = Awaited<ReturnType<typeof createShop>>;

async function readOwner(shop: Shop): Promise<string> {
  const [project] = await shop.db.select().from(schema.projects).where(eq(schema.projects.id, shop.source.projectId));
  return project?.ownerId ?? "";
}

const inState = (shop: Shop, eventId: string, state: (typeof schema.DELIVERY_STATES)[number], index = 0) =>
  until(async () => {
    const delivery = (await shop.readDeliveries(eventId))[index];
    return delivery?.state === state && delivery;
  });

// Events that failed once, and that Relaymark gave up on when their time was over.
async function receiveAndGiveUp(shop: Shop, amount: number): Promise<string[]> {
  const eventIds: string[] = [];
  while (eventIds.length < amount) {
    eventIds.push(...(await Promise.all(Array.from({ length: Math.min(25, amount - eventIds.length) }, () => shop.receive()))));
  }
  const isOurs = inArray(schema.deliveries.eventId, eventIds);
  await until(async () => (await shop.db.$count(schema.deliveries, sql`${isOurs} and ${schema.deliveries.state} = 'retrying'`)) === amount);
  await shop.db
    .update(schema.deliveries)
    .set({ state: "failed", jobId: null, nextAttemptAt: null, firstAttemptAt: sql`now() - interval '3 days'`, finishedAt: sql`now()` })
    .where(isOurs);
  return eventIds;
}

describe("sending again", { concurrency: true }, () => {
  test("one event arrives at once, only where it was missing, and keeps its history", async (context) => {
    const app = await startApp(context, refuse);
    const healthy = await startApp(context);
    const shop = await createShop(context, database.db, [app.url, healthy.url]);
    const ownerId = await readOwner(shop);
    const eventId = await shop.receive(Buffer.from('{ "paid": 84.00 }\r\n'));
    const { id } = await inState(shop, eventId, "retrying");
    await inState(shop, eventId, "delivered", 1);
    await shop.db.update(schema.deliveries).set({ firstAttemptAt: sql`now() - interval '3 days'` }).where(eq(schema.deliveries.id, id));
    await skipWait(shop.db, id);
    await inState(shop, eventId, "failed");

    app.behaviour = accept;
    const asked = Date.now();
    const replayId = await startReplay(shop.db, shop.queue, ownerId, { deliveryIds: [id] });
    const delivered = await inState(shop, eventId, "delivered");
    const waited = Date.now() - asked;
    assert.ok(waited < 1_500, `${waited} ms`);

    assert.deepEqual([delivered.attempts, delivered.earlierAttempts, delivered.replayId], [3, 2, replayId]);
    const attempts = await shop.readAttempts(id);
    assert.deepEqual(attempts.map(({ responseStatus, replayId: by }) => [responseStatus, by]), [[500, null], [500, null], [200, replayId]]);
    assert.deepEqual(app.arrived.map(({ headers }) => [headers["relaymark-event-id"], headers["relaymark-delivery-id"], headers["relaymark-attempt"]]), [
      [eventId, id, "1"],
      [eventId, id, "2"],
      [eventId, id, "3"],
    ]);
    assert.equal(new Set(app.arrived.map(({ body }) => String(body))).size, 1);
    assert.equal(healthy.arrived.length, 1);
  });

  // More than pg-boss looks at in one go.
  test("a new event does not wait behind hundreds that are sent again", async (context) => {
    const app = await startApp(context, (response) => void setTimeout(() => response.end("ok"), 100));
    const shop = await createShop(context, database.db, [app.url]);
    const { projectId, id: sourceId } = shop.source;
    await shop.db.execute(sql`
      with saved as (
        insert into events (project_id, source_id, source_kind, type, headers, body)
        select ${projectId}, ${sourceId}, 'stripe', 'charge.succeeded', '{}', '{}' from generate_series(1, 700) returning id
      )
      insert into deliveries (event_id, app_id, app_name, state, attempts) select id, ${shop.apps[0]?.id}, 'App 1', 'failed', 1 from saved`);
    await startReplay(shop.db, shop.queue, await readOwner(shop), { filter: {} });
    await until(() => Promise.resolve(app.arrived.length > 0));

    await inState(shop, await shop.receive(), "delivered");
    assert.ok(app.arrived.length < 600, `${app.arrived.length} went first`);
    await shop.changeApp(0, { isEnabled: false });
  });

  test("one that fails again is retried from the beginning", async (context) => {
    const app = await startApp(context, refuse);
    const shop = await createShop(context, database.db, [app.url]);
    const [eventId = ""] = await receiveAndGiveUp(shop, 1);
    const replayId = await startReplay(shop.db, shop.queue, await readOwner(shop), { eventIds: [eventId] });
    const { firstAttemptAt, nextAttemptAt, attempts } = await inState(shop, eventId, "retrying");
    assert.equal(attempts, 2);
    // Its time had run out three days ago. Now it has all of it again, and waits the shortest time first.
    assert.ok(Date.now() - (firstAttemptAt?.getTime() ?? 0) < 10_000);
    const wait = (nextAttemptAt?.getTime() ?? 0) - (firstAttemptAt?.getTime() ?? 0);
    assert.ok(wait >= 10_000 && wait < 12_000, `${wait} ms`);
    const replay = await readReplay(shop.db, await readOwner(shop), replayId);
    assert.deepEqual([replay?.waiting, replay?.retrying, replay?.delivered], [0, 1, 0]);

    app.behaviour = accept;
    await inState(shop, eventId, "delivered");
    assert.equal((await readReplay(shop.db, await readOwner(shop), replayId))?.delivered, 1);
  });

  test("300 arrive once each, a few at a time, and one alone does not wait for them", async (context) => {
    let current = 0;
    let most = 0;
    const slowly: Behaviour = (response) => {
      current += 1;
      most = Math.max(most, current);
      setTimeout(() => {
        current -= 1;
        response.end("ok");
      }, 30);
    };
    const app = await startApp(context, refuse);
    const shop = await createShop(context, database.db, [app.url]);
    const ownerId = await readOwner(shop);
    const eventIds = await receiveAndGiveUp(shop, 301);
    const [alone = "", ...many] = eventIds;
    app.arrived.length = 0;
    app.behaviour = slowly;

    // Five people press the button at the same moment.
    const started = await Promise.all(Array.from({ length: 5 }, () => startReplay(shop.db, shop.queue, ownerId, { eventIds: many })));
    const [replayId, ...others] = started.filter((id) => id !== undefined);
    assert.ok(replayId);
    assert.deepEqual(others, []);
    await until(async () => ((await readReplay(shop.db, ownerId, replayId))?.delivered ?? 0) > 3);
    const asked = Date.now();
    await startReplay(shop.db, shop.queue, ownerId, { eventIds: [alone] });
    await inState(shop, alone, "delivered");
    const waited = Date.now() - asked;
    const left = (await readReplay(shop.db, ownerId, replayId))?.waiting ?? 0;
    assert.ok(waited < 1_500 && left > 0, `${waited} ms, ${left} left`);

    await until(async () => (await readReplay(shop.db, ownerId, replayId))?.delivered === 300);
    assert.equal(app.arrived.length, 301);
    assert.equal(new Set(app.arrived.map(({ headers }) => headers["relaymark-delivery-id"])).size, 301);
    // Two of the many, and the one that went before them.
    assert.ok(most <= 3, `${most} at the same time`);
  });

  test("a try that was already planned does nothing once someone sent the event again", async (context) => {
    const app = await startApp(context, refuse);
    const shop = await createShop(context, database.db, [app.url]);
    const eventId = await shop.receive();
    const { id, jobId } = await inState(shop, eventId, "retrying");
    app.behaviour = accept;
    await startReplay(shop.db, shop.queue, await readOwner(shop), { deliveryIds: [id] });
    await inState(shop, eventId, "delivered");
    await skipWait(shop.db, id);
    await until(async () => {
      const { rows } = await shop.db.execute(sql`select 1 from pgboss.job where id = ${jobId} and state = 'completed'`);
      return rows.length === 1;
    });
    assert.equal(app.arrived.length, 2);
    assert.equal((await shop.readAttempts(id)).length, 2);
  });
});

test("a replay whose job is lost is found by the sweep", async (context) => {
  // Nobody takes jobs here.
  const quiet = await createTestDatabase();
  context.after(() => quiet.close());
  const shop = await createShop(context, quiet.db, [null]);
  const eventId = await shop.receive();
  const isOurs = eq(schema.deliveries.eventId, eventId);
  await quiet.db.update(schema.deliveries).set({ state: "failed", jobId: null, attempts: 4 }).where(isOurs);
  assert.ok(await startReplay(quiet.db, shop.queue, await readOwner(shop), { eventIds: [eventId] }));
  await quiet.db.execute(sql`delete from pgboss.job where name = 'replay'`);

  const queue = createQueue(quiet.db, assert.fail);
  context.after(() => queue.close());
  assert.equal(await requeueStranded(quiet.db, queue), 1);
  assert.equal(await requeueStranded(quiet.db, queue), 0);
  const [delivery] = await shop.readDeliveries(eventId);
  const { rows } = await quiet.db.execute(sql`select 1 from pgboss.job where id = ${delivery?.jobId}`);
  assert.equal(rows.length, 1);
});
