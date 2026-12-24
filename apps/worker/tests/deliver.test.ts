import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { schema } from "@relaymark/db";
import { createTestDatabase } from "@relaymark/db/testing";
import { createSendEvent, createSendToTestApp } from "@relaymark/sending";
import { eq, sql } from "drizzle-orm";
import { pino } from "pino";
import { runWorker } from "../src/worker.ts";
import { accept, createShop, ignore, refuse, SECRETS_KEY, skipWait, startApp, until } from "./shop.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let working: Promise<void>;
let apiUrl = "";
const shutdown = new AbortController();

before(async () => {
  database = await createTestDatabase();
  working = runWorker({
    databaseUrl: database.url,
    secretsKey: SECRETS_KEY,
    sendEvent: createSendEvent({ isAllowed: (address) => address === "127.0.0.1", timeoutMs: 1_000 }),
    sendToTestApp: createSendToTestApp(() => apiUrl),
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

const inState = (shop: Shop, eventId: string, state: (typeof schema.DELIVERY_STATES)[number], index = 0) =>
  until(async () => {
    const delivery = (await shop.readDeliveries(eventId))[index];
    return delivery?.state === state && delivery;
  });

describe("delivering", { concurrency: true }, () => {
  test("100 events arrive once each, exactly as they were received", async (context) => {
    const app = await startApp(context);
    const shop = await createShop(context, database.db, [app.url]);
    const bodies = Array.from({ length: 100 }, (_, index) => Buffer.from(`{ "number": ${index} }\r\n`));
    await Promise.all(bodies.map((body) => shop.receive(body)));

    await until(async () => {
      const [left] = await database.db
        .select({ open: sql<number>`count(*) filter (where ${schema.deliveries.state} <> 'delivered')::int` })
        .from(schema.deliveries)
        .where(eq(schema.deliveries.appId, shop.apps[0]?.id ?? ""));
      return left?.open === 0;
    });
    assert.equal(app.arrived.length, 100);
    assert.deepEqual(app.arrived.map(({ body }) => String(body)).toSorted(), bodies.map(String).toSorted());
  });

  test("every attempt carries the same ids and a signature that is still good", async (context) => {
    const app = await startApp(context, refuse);
    const shop = await createShop(context, database.db, [app.url]);
    const eventId = await shop.receive();
    const { id } = await inState(shop, eventId, "retrying");
    app.behaviour = accept;
    await skipWait(database.db, id);
    await inState(shop, eventId, "delivered");

    assert.equal(app.arrived.length, 2);
    for (const [index, { headers, body }] of app.arrived.entries()) {
      assert.equal(headers["relaymark-event-id"], eventId);
      assert.equal(headers["relaymark-delivery-id"], id);
      assert.equal(headers["relaymark-attempt"], String(index + 1));
      assert.equal(headers["content-type"], "application/json");
      assert.equal(headers["user-agent"], "Relaymark/1.0");
      const [, time = "", signature] = /^t=(\d+),v1=(\w+)$/.exec(String(headers["stripe-signature"])) ?? [];
      assert.ok(Math.abs(Date.now() / 1_000 - Number(time)) < 60);
      assert.equal(signature, createHmac("sha256", "whsec_made_up").update(`${time}.`).update(body).digest("hex"));
    }
  });

  // Nothing is hurried along here: this is how it really goes.
  test("an app that was down gets its events once it is back, without anyone doing anything", async (context) => {
    const app = await startApp(context, refuse);
    const shop = await createShop(context, database.db, [app.url]);
    const eventIds = await Promise.all(Array.from({ length: 5 }, () => shop.receive()));
    const waiting = await Promise.all(eventIds.map((id) => inState(shop, id, "retrying")));
    for (const { id, nextAttemptAt, firstAttemptAt } of waiting) {
      const [first] = await shop.readAttempts(id);
      assert.equal(first?.responseStatus, 500);
      assert.equal(first.responseBody, "The shop is closed.");
      assert.ok(first.durationMs !== null);
      const waits = (nextAttemptAt?.getTime() ?? 0) - (firstAttemptAt?.getTime() ?? 0);
      assert.ok(waits >= 10_000 && waits < 20_000, String(waits));
    }
    app.behaviour = accept;
    for (const [index, eventId] of eventIds.entries()) {
      const { attempts, nextAttemptAt, jobId } = await inState(shop, eventId, "delivered");
      assert.deepEqual({ attempts, nextAttemptAt, jobId }, { attempts: 2, nextAttemptAt: null, jobId: null });
      const [first, second] = await shop.readAttempts(waiting[index]?.id ?? "");
      const waited = (second?.startedAt.getTime() ?? 0) - (first?.startedAt.getTime() ?? 0);
      assert.ok(waited >= 10_000 && waited < 30_000, String(waited));
    }
    assert.equal(app.arrived.length, 10);
  });

  // It is read in pieces, so this one does not end where a piece does.
  test("a large event arrives whole", async (context) => {
    const app = await startApp(context);
    const shop = await createShop(context, database.db, [app.url]);
    const body = randomBytes(3 * 1024 * 1024 + 7);
    await inState(shop, await shop.receive(body), "delivered");
    assert.ok(app.arrived[0]?.body.equals(body));
  });

  test("an app that hangs does not hold up one that works", async (context) => {
    const hanging = await startApp(context, ignore);
    const healthy = await startApp(context);
    const shop = await createShop(context, database.db, [hanging.url, healthy.url]);
    const eventIds = await Promise.all(Array.from({ length: 40 }, () => shop.receive()));
    await Promise.all(eventIds.map((id) => inState(shop, id, "delivered", 1)));
    assert.equal(healthy.arrived.length, 40);
    // The healthy app has everything while many are still in line for the other.
    assert.ok(hanging.arrived.length < 40, String(hanging.arrived.length));

    const [failed] = await shop.readDeliveries(eventIds[0] ?? "");
    const [attempt] = await until(async () => {
      const attempts = await shop.readAttempts(failed?.id ?? "");
      return attempts[0]?.error ? attempts : undefined;
    });
    assert.equal(attempt?.responseStatus, null);
    assert.ok((attempt?.durationMs ?? 0) >= 950, String(attempt?.durationMs));
  });

  test("our own test app, which has no address, gets a real request like any other", async (context) => {
    const api = await startApp(context);
    apiUrl = api.url;
    const shop = await createShop(context, database.db, [null]);
    const eventId = await shop.receive();
    const { id } = await inState(shop, eventId, "delivered");
    const [arrived] = api.arrived;
    assert.equal(arrived?.path, `/test-app/${shop.apps[0]?.id}`);
    assert.equal(arrived.headers["relaymark-delivery-id"], id);
    assert.equal(String(arrived.body), '{ "type": "charge.succeeded" }\r\n');
  });

  test("an attempt is saved before the answer comes", async (context) => {
    const app = await startApp(context, (response) => void setTimeout(() => response.end("ok"), 500));
    const shop = await createShop(context, database.db, [app.url]);
    const eventId = await shop.receive();
    const { id } = await inState(shop, eventId, "delivering");
    const [attempt] = await shop.readAttempts(id);
    assert.deepEqual([attempt?.number, attempt?.durationMs, attempt?.error, attempt?.responseStatus], [1, null, null, null]);
    await inState(shop, eventId, "delivered");
    assert.ok(((await shop.readAttempts(id))[0]?.durationMs ?? 0) >= 490);
  });

  test("a redirect did not arrive, and an app can ask for more time", async (context) => {
    const app = await startApp(context, (response) => void response.writeHead(302, { location: "/", "retry-after": "90" }).end());
    const shop = await createShop(context, database.db, [app.url]);
    const { nextAttemptAt } = await inState(shop, await shop.receive(), "retrying");
    const seconds = ((nextAttemptAt?.getTime() ?? 0) - Date.now()) / 1_000;
    assert.ok(seconds > 80 && seconds <= 90, String(seconds));
  });

  test("when the time to keep trying is over, there is one last attempt, and then it needs someone", async (context) => {
    const app = await startApp(context, refuse);
    const shop = await createShop(context, database.db, [app.url]);
    await shop.changeApp(0, { retryHours: 1 });
    const eventId = await shop.receive();
    const { id } = await inState(shop, eventId, "retrying");
    await database.db
      .update(schema.deliveries)
      .set({ firstAttemptAt: sql`now() - interval '1 hour'` })
      .where(eq(schema.deliveries.id, id));
    await skipWait(database.db, id);

    const failed = await inState(shop, eventId, "failed");
    assert.deepEqual([failed.attempts, failed.jobId, failed.nextAttemptAt], [2, null, null]);
    await until(() => isIdle(id));
  });

  test("a disabled app gets nothing, and everything once it is enabled again", async (context) => {
    const app = await startApp(context, refuse);
    const shop = await createShop(context, database.db, [app.url]);
    const eventId = await shop.receive();
    const { id } = await inState(shop, eventId, "retrying");
    await shop.changeApp(0, { isEnabled: false });
    app.behaviour = accept;
    await skipWait(database.db, id);
    await until(async () => (await shop.readDeliveries(eventId))[0]?.jobId === null);
    assert.equal(app.arrived.length, 1);

    const meanwhile = await shop.receive();
    assert.equal((await shop.readDeliveries(meanwhile))[0]?.state, "pending", "what arrives now is kept for it");

    await shop.changeApp(0, { isEnabled: true });
    await inState(shop, eventId, "delivered");
    await inState(shop, meanwhile, "delivered");
    assert.equal(app.arrived.length, 3);
  });

  test("an app that is deleted gets nothing more", async (context) => {
    const app = await startApp(context, refuse);
    const shop = await createShop(context, database.db, [app.url]);
    const eventId = await shop.receive();
    const { id } = await inState(shop, eventId, "retrying");
    await database.db.delete(schema.apps).where(eq(schema.apps.id, shop.apps[0]?.id ?? ""));
    await skipWait(database.db, id);
    await until(async () => (await shop.readDeliveries(eventId)).length === 1 && (await isIdle(id)));
    assert.equal(app.arrived.length, 1);
  });

  test("events that were saved without a job are found and delivered", async (context) => {
    const app = await startApp(context);
    const shop = await createShop(context, database.db, [app.url]);
    const [event] = await database.db
      .insert(schema.events)
      .values({ projectId: shop.source.projectId, sourceId: shop.source.id, sourceKind: "stripe", type: "charge.succeeded", headers: {}, body: Buffer.from("{}") })
      .returning();
    await database.db.insert(schema.deliveries).values({ eventId: event?.id ?? "", appId: shop.apps[0]?.id, appName: "App 1" });
    await inState(shop, event?.id ?? "", "delivered");
    assert.equal(app.arrived.length, 1);
  });

  test("an address that now leads to a private network is refused at the moment of sending", async (context) => {
    const shop = await createShop(context, database.db, ["https://169.254.169.254/latest"]);
    const { id } = await inState(shop, await shop.receive(), "retrying");
    assert.equal((await shop.readAttempts(id))[0]?.error, "This address leads to a private network");
  });
});

const isIdle = async (deliveryId: string) => {
  const { rows } = await database.db.execute(
    sql`select 1 from pgboss.job where data ->> 'deliveryId' = ${deliveryId} and state < 'completed'`,
  );
  return rows.length === 0;
};
