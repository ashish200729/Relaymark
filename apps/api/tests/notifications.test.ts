import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { createTestDatabase } from "@relaymark/db/testing";
import type { Notifications } from "@relaymark/shared";
import { buildTestApp } from "./build-test-app.ts";
import { assertRefused, createPerson } from "./person.ts";
import { isDown, playWorker, works } from "./play-worker.ts";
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

// A shop whose only app is down, with a few events on their way to it.
async function newOutage(events = 3) {
  const person = await createPerson(app);
  await person.finishSetup(["custom"]);
  const { sources, destinations } = await person.readConnections();
  const [custom] = sources;
  const [shop] = destinations;
  assert.ok(custom && shop);
  const send = async () =>
    (await assertAccepted(sendEventTo(app, custom.address, { headers: { "content-type": "application/json" }, body: '{"type":"stock.changed"}' }))).id;
  const eventIds: string[] = [];
  for (let left = events; left > 0; left -= 1) eventIds.push(await send());
  await worker.deliver(shop.id, isDown);
  return { person, shop, eventIds, read: () => person.load<Notifications>("notifications") };
}

test("an outage, what needs someone and the end of it are each told once, with numbers that stay true", async () => {
  const { person, shop, eventIds, read } = await newOutage();
  const outage = await read();
  assert.equal(outage.unread, 1);
  assert.deepEqual(outage.open, { needsYou: 0, incidents: 1 });
  const [first] = outage.items;
  assert.ok(first);
  assert.deepEqual(
    [first.kind, first.destination, first.isRead, first.affected, first.arrived, first.needsYou],
    ["outage", "Shop app", false, 3, 0, 0],
  );

  await worker.deliver(shop.id, isDown, { eventId: eventIds[0], isLastTry: true });
  await worker.deliver(shop.id, works);
  const stuck = await read();
  assert.deepEqual(stuck.items.map(({ kind }) => kind), ["needs-you", "outage"]);
  assert.deepEqual(stuck.open, { needsYou: 1, incidents: 1 });
  for (const { affected, arrived, needsYou } of stuck.items) assert.deepEqual([affected, arrived, needsYou], [3, 2, 1]);

  // Nothing can arrive at an app that is gone, so nothing is left to do.
  await person.change("DELETE", `destinations/${shop.id}`);
  const gone = await read();
  assert.deepEqual(gone.open, { needsYou: 0, incidents: 0 });
  assert.deepEqual(gone.items.map(({ destination, needsYou }) => [destination, needsYou]), [["Shop app", 0], ["Shop app", 0]]);
});

test("a notification that was read stays read, and the others do not change", async () => {
  const { person, shop, read } = await newOutage();
  await worker.deliver(shop.id, works);
  const { items, unread } = await read();
  assert.deepEqual(items.map(({ kind }) => kind), ["resolved", "outage"]);
  assert.equal(unread, 2);

  assert.deepEqual(await person.change("POST", "notifications/read", { ids: [items[0]?.id] }), { unread: 1 });
  assert.deepEqual((await read()).items.map(({ isRead }) => isRead), [true, false]);
  assert.deepEqual(await person.change("POST", "notifications/read"), { unread: 0 });
  assert.deepEqual((await read()).items.map(({ isRead }) => isRead), [true, true]);
});

test("nobody can read or change the notifications of someone else", async () => {
  const [mine, theirs] = [await newOutage(), await newOutage()];
  const [their] = (await theirs.read()).items;
  assert.ok(their);
  assert.deepEqual((await mine.read()).items.length, 1);

  // An id of someone else, and one that does not exist, are the same.
  for (const id of [their.id, randomUUID()]) {
    assert.deepEqual(await mine.person.change("POST", "notifications/read", { ids: [id] }), { unread: 1 });
  }
  await mine.person.change("POST", "notifications/read");
  assert.equal((await theirs.read()).unread, 1);
  await assertRefused(app.inject({ url: "/api/notifications" }), 401);
});

test("a request to mark something else as read is refused, not taken as all", async () => {
  const { person, read } = await newOutage();
  for (const body of [{ id: randomUUID() }, { ids: [] }, { ids: ["1"] }, { ids: "all" }]) {
    await assertRefused(person.request("POST", "notifications/read", body), 400);
  }
  await assertRefused(person.request("POST", "notifications/read", {}, { origin: "https://elsewhere.example" }), 403);
  assert.equal((await read()).unread, 1);
});
