import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { schema } from "@relaymark/db";
import { createTestDatabase } from "@relaymark/db/testing";
import type { DestinationHealth, Overview } from "@relaymark/shared";
import { eq, sql } from "drizzle-orm";
import { buildTestApp } from "./build-test-app.ts";
import { assertRefused, createPerson } from "./person.ts";
import { isDown, isUnreachable, playWorker, works } from "./play-worker.ts";
import { assertAccepted, sendEventTo } from "./send-event-to.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let app: ReturnType<typeof buildTestApp>;
let worker: ReturnType<typeof playWorker>;
before(async () => {
  database = await createTestDatabase();
  app = buildTestApp(database.db);
  worker = playWorker(database.db);
});
after(async () => {
  await worker.stop();
  await app.close();
  await database.close();
});

// One source that goes to two apps.
async function newShop() {
  const person = await createPerson(app);
  await person.finishSetup(["custom"]);
  const [custom] = (await person.readConnections()).sources;
  assert.ok(custom);
  await person.change("POST", "destinations", { name: "Emails", url: null, sourceIds: [custom.id] });
  const { destinations } = await person.readConnections();
  const find = (name: string) => destinations.find((destination) => destination.name === name)?.id ?? "";
  const send = async () =>
    (await assertAccepted(sendEventTo(app, custom.address, { headers: { "content-type": "application/json" }, body: '{"type":"stock.changed"}' }))).id;
  const read = () => person.load<Overview>("overview");
  const readHealth = async (id: string) => (await read()).destinations.find((each) => each.id === id);
  return { person, shopId: find("Shop app"), emailsId: find("Emails"), send, read, readHealth };
}

const pick = (health: DestinationHealth | undefined) =>
  health && { needsYou: health.needsYou, retrying: health.retrying, waiting: health.waiting, delivered: health.delivered };

test("deliveries are counted for each destination, apart from events", async () => {
  const { person, shopId, emailsId, send, read, readHealth } = await newShop();
  const [stuck] = [await send(), await send(), await send()];
  await worker.deliver(shopId, works);
  await worker.deliver(emailsId, isDown);
  await worker.deliver(emailsId, isDown, { eventId: stuck, isLastTry: true });
  await send();

  const { day, destinations } = await read();
  assert.equal(day.sources[0]?.events, 4);
  assert.equal(destinations.length, 2);
  assert.deepEqual(pick(await readHealth(shopId)), { needsYou: 0, retrying: 0, waiting: 1, delivered: 3 });
  assert.deepEqual(pick(await readHealth(emailsId)), { needsYou: 1, retrying: 2, waiting: 1, delivered: 0 });

  // Nothing is retried while an app is disabled.
  await person.change("PATCH", `destinations/${emailsId}`, { isEnabled: false });
  assert.deepEqual(pick(await readHealth(emailsId)), { needsYou: 1, retrying: 0, waiting: 3, delivered: 0 });
  await person.change("DELETE", `destinations/${emailsId}`);
  assert.equal(await readHealth(emailsId), undefined);
});

test("health is what a destination really answered in the last 24 hours", async () => {
  const { person, shopId, send, readHealth } = await newShop();
  await send();
  assert.deepEqual(pick(await readHealth(shopId)), { needsYou: 0, retrying: 0, waiting: 1, delivered: 0 });
  assert.deepEqual(await readHealth(shopId).then((health) => [health?.tries, health?.typicalMs, health?.lastAnswer]), [0, null, null]);

  await worker.deliver(shopId, isDown);
  await worker.deliver(shopId, isUnreachable);
  const failing = await readHealth(shopId);
  // Waiting ten seconds for nothing is not an answer time.
  assert.deepEqual([failing?.tries, failing?.accepted, failing?.typicalMs], [2, 0, 90]);
  assert.deepEqual(failing?.lastAnswer?.result, isUnreachable.result);

  await worker.deliver(shopId, works);
  const fine = await readHealth(shopId);
  assert.deepEqual([fine?.tries, fine?.accepted, fine?.typicalMs, fine?.lastAnswer?.durationMs], [3, 1, 65, 40]);
  assert.deepEqual((await person.load<DestinationHealth[]>("destinations/health")).find(({ id }) => id === shopId), fine);

  // A worker that stopped is our fault, and yesterday is not today.
  const [delivery] = await database.db.select().from(schema.deliveries).where(eq(schema.deliveries.appId, shopId));
  assert.ok(delivery);
  await database.db.insert(schema.deliveryAttempts).values({ deliveryId: delivery.id, number: 4, startedAt: new Date(), error: "Relaymark stopped" });
  await database.db.update(schema.deliveryAttempts).set({ startedAt: sql`now() - interval '25 hours'` }).where(sql`delivery_id = ${delivery.id} and number = 1`);
  assert.deepEqual(await readHealth(shopId).then((health) => [health?.tries, health?.accepted]), [2, 1]);
});

test("what needs someone is counted however old it is", async () => {
  const { shopId, send, read, readHealth } = await newShop();
  const old = await send();
  await worker.deliver(shopId, isDown, { isLastTry: true });
  await database.db.execute(sql`update events set received_at = now() - interval '3 days' where id = ${old}`);
  await database.db.execute(sql`update deliveries set finished_at = now() - interval '3 days' where event_id = ${old}`);
  await database.db.execute(sql`update delivery_attempts set started_at = now() - interval '3 days' from deliveries d where delivery_id = d.id and d.event_id = ${old}`);
  assert.equal((await read()).day.sources.length, 0);
  assert.equal((await readHealth(shopId))?.needsYou, 1);
  assert.equal((await readHealth(shopId))?.tries, 0);
});

test("an incident is open until everything arrived, and says whether its destination works again", async () => {
  const { person, shopId, emailsId, send, read } = await newShop();
  const [stuck] = [await send(), await send()];
  await worker.deliver(emailsId, isDown);
  await worker.deliver(shopId, isDown);
  await worker.deliver(shopId, isDown, { eventId: stuck, isLastTry: true });
  const { incidents } = await read();
  assert.equal(incidents.total, 2);
  assert.deepEqual(
    incidents.items.map(({ destination, status, affected, waiting, needsYou }) => [destination, status, affected, waiting, needsYou]),
    [
      ["Shop app", "active", 2, 1, 1],
      ["Emails", "active", 2, 2, 0],
    ],
    "what needs someone comes first",
  );

  await worker.deliver(emailsId, works, { eventId: stuck });
  assert.deepEqual((await read()).incidents.items.map(({ status, waiting }) => [status, waiting]), [["active", 1], ["recovering", 1]]);
  await worker.deliver(emailsId, works);
  await person.change("DELETE", `destinations/${shopId}`);
  assert.deepEqual((await read()).incidents, { items: [], total: 0 });
});

test("nobody can see how the destinations of someone else are doing", async () => {
  const [mine, theirs] = [await newShop(), await newShop()];
  await theirs.send();
  await worker.deliver(theirs.shopId, isDown);
  const { destinations, incidents } = await mine.read();
  assert.deepEqual([destinations, incidents.total], [[], 0]);
  assert.deepEqual(await mine.person.load("destinations/health"), []);
  await assertRefused(app.inject({ url: "/api/destinations/health" }), 401);
});
