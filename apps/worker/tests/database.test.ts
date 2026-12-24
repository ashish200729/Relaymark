// What the worker does when the database restarts, goes silent or holds a lock.
import assert from "node:assert/strict";
import { once } from "node:events";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { after, describe, test, type TestContext } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { createDatabase, schema } from "@relaymark/db";
import { createTestDatabase } from "@relaymark/db/testing";
import { createSendEvent, createSendToTestApp } from "@relaymark/sending";
import { eq, sql } from "drizzle-orm";
import { pino } from "pino";
import { runWorker } from "../src/worker.ts";
import { accept, createShop, refuse, SECRETS_KEY, startApp, until } from "./shop.ts";

// A database for each test, so no other worker does the work of the one in trouble.
const databases: Awaited<ReturnType<typeof createTestDatabase>>[] = [];
after(() => Promise.all(databases.map((database) => database.close())));

async function openDatabase() {
  const database = await createTestDatabase();
  databases.push(database);
  return database;
}

// Stands between the worker and Postgres.
async function startLine(context: TestContext, databaseUrl: string) {
  const { hostname, port } = new URL(databaseUrl);
  const calls: { here: Socket; there: Socket; isSilent: boolean }[] = [];
  let isDown = false;
  const server = createServer((here) => {
    if (isDown) return void here.destroy();
    const call = { here, there: connect(Number(port), hostname), isSilent: false };
    calls.push(call);
    for (const [from, to] of [[here, call.there], [call.there, here]] as const) {
      from.on("data", (chunk) => call.isSilent || to.write(chunk));
      from.on("error", () => {});
      from.on("close", () => call.isSilent || to.destroy());
    }
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const cut = () => calls.forEach(({ here, there }) => [here, there].forEach((end) => end.destroy()));
  context.after(() => {
    cut();
    server.close();
  });
  const url = new URL(databaseUrl);
  url.host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    url: url.href,
    // Like a machine that is gone: nothing comes back, not even an error.
    silence: () => calls.forEach((call) => (call.isSilent = true)),
    goDown() {
      isDown = true;
      cut();
    },
    comeBack: () => void (isDown = false),
  };
}

function startWorker(context: TestContext, databaseUrl: string, connections?: number) {
  const shutdown = new AbortController();
  const working = runWorker({
    databaseUrl,
    connections,
    secretsKey: SECRETS_KEY,
    sendEvent: createSendEvent({ isAllowed: () => true }),
    sendToTestApp: createSendToTestApp(() => ""),
    log: pino({ level: "silent" }),
    signal: shutdown.signal,
  });
  context.after(() => {
    shutdown.abort();
    return working;
  });
}

describe("a database in trouble", { concurrency: true }, () => {
  test("connections that drop do not use up the pool", async (context) => {
    const database = await openDatabase();
    const { db, close } = createDatabase({ url: `${database.url}?application_name=busy`, onConnectionError: () => {} });
    context.after(close);
    let isBusy = true;
    const work = Array.from({ length: 30 }, async () => {
      while (isBusy) await db.transaction((tx) => tx.execute(sql`select 1`)).catch(() => wait(10));
    });
    for (let restarts = 0; restarts < 10; restarts += 1) {
      await wait(100);
      await database.db.execute(sql`select pg_terminate_backend(pid) from pg_stat_activity
        where datname = current_database() and application_name = 'busy'`);
    }
    isBusy = false;
    await Promise.all(work);
    assert.equal(db.$client.idleCount, db.$client.totalCount, "every connection was given back");
    await db.execute(sql`select 1`);
  });

  test("an answer is kept until the database is back, so what arrived is not sent again", async (context) => {
    const database = await openDatabase();
    const line = await startLine(context, database.url);
    const app = await startApp(context, (response) => void setTimeout(() => response.end("ok"), 500));
    const shop = await createShop(context, database.db, [app.url]);
    startWorker(context, line.url);
    const eventId = await shop.receive();
    await until(() => Promise.resolve(app.arrived.length === 1));
    line.goDown();
    await wait(7_000);
    line.comeBack();
    const [delivery] = await until(async () => {
      const found = await shop.readDeliveries(eventId);
      return found[0]?.state === "delivered" && found;
    });
    assert.equal(delivery?.attempts, 1);
    assert.equal(app.arrived.length, 1);
  });

  test("a worker goes on when its connections go silent, also with very few of them", async (context) => {
    const database = await openDatabase();
    const line = await startLine(context, database.url);
    const app = await startApp(context, accept);
    const shop = await createShop(context, database.db, [app.url]);
    startWorker(context, line.url, 4);
    await shop.receive();
    await until(() => Promise.resolve(app.arrived.length === 1));
    line.silence();
    const second = await shop.receive();
    await until(async () => (await shop.readDeliveries(second))[0]?.state === "delivered");
  });

  test("a worker that freezes with a lock does not hold up its app for good", async (context) => {
    const database = await openDatabase();
    const app = await startApp(context, refuse);
    const shop = await createShop(context, database.db, [app.url]);
    const frozen = createDatabase({ url: database.url, onConnectionError: () => {} });
    context.after(frozen.close);
    const holding = frozen.db.transaction(async (tx) => {
      await tx.select().from(schema.apps).where(eq(schema.apps.id, shop.apps[0]?.id ?? "")).for("update");
      await wait(14_000);
    });
    startWorker(context, database.url);
    const eventId = await shop.receive();
    await until(async () => (await shop.readDeliveries(eventId))[0]?.state === "retrying");
    await assert.rejects(holding);
  });
});
