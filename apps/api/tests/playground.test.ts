import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { schema } from "@relaymark/db";
import { createTestDatabase } from "@relaymark/db/testing";
import {
  MAX_DESTINATIONS,
  MAX_SOURCES,
  SOURCE_KINDS,
  type Added,
  type Connections,
  type EventDetails,
  type EventPage,
  type PlaygroundEvent,
  type PlaygroundProgress,
  type PlaygroundSent,
} from "@relaymark/shared";
import { inArray } from "drizzle-orm";
import { buildTestApp } from "./build-test-app.ts";
import { assertRefused, createPerson, type Person } from "./person.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let app: ReturnType<typeof buildTestApp>;
before(async () => {
  database = await createTestDatabase();
  app = buildTestApp(database.db);
});
after(async () => {
  await app.close();
  await database.close();
});

async function newOwner() {
  const person = await createPerson(app);
  await person.finishSetup(["stripe"]);
  return person;
}

const open = (person: Person) => person.change<Connections>("PUT", "playground");
const send = (person: Person, body: object) => person.change<PlaygroundSent>("POST", "playground", body);

const simulated = ({ sources }: Connections) => sources.filter(({ isSimulated }) => isSimulated);
const names = ({ destinations }: Connections) => destinations.map(({ name }) => name);

test("opening the playground makes a source of each kind and two test apps, once", async () => {
  const person = await newOwner();
  const before = await person.readConnections();
  const [opened] = await Promise.all([open(person), open(person), open(person)]);
  assert.deepEqual(await open(person), opened);

  assert.deepEqual(names(opened), ["Shop app", "Test shop", "Test emails"]);
  const testApps = opened.destinations.filter(({ url }) => url === null).map(({ id }) => id);
  assert.deepEqual(simulated(opened).map(({ kind }) => kind), [...SOURCE_KINDS]);
  for (const { destinationIds } of simulated(opened)) assert.deepEqual(destinationIds.toSorted(), testApps.toSorted());
  // What was there is as it was.
  assert.deepEqual(opened.sources.filter(({ isSimulated }) => !isSimulated), before.sources);
});

test("every kind of event is signed, received, stored and on its way to both test apps", async () => {
  const person = await newOwner();
  const types: Record<Exclude<PlaygroundEvent, "custom">, string> = {
    payment: "checkout.session.completed",
    refund: "charge.refunded",
    order: "orders/create",
    parcel: "fulfillments/create",
    push: "push",
    checks: "workflow_run.completed",
  };
  for (const [event, type] of Object.entries(types)) {
    const { eventIds, refused } = await send(person, { event, count: 1 });
    assert.equal(refused, 0, event);
    const saved = await person.load<EventDetails>(`events/${eventIds[0]}`);
    assert.equal(saved.type, type);
    assert.ok(saved.isSimulated && saved.summary, event);
    assert.deepEqual(saved.deliveries.map((delivery) => delivery.app), ["Test shop", "Test emails"]);
  }
  // Only a request with the right signature gets this far.
  assert.ok(simulated(await person.readConnections()).filter(({ kind }) => kind !== "custom").every(({ isConnected }) => isConnected));
});

test("a batch of 100 is 100 different events, and each is counted at both apps", async () => {
  const person = await newOwner();
  assert.equal((await person.load<PlaygroundProgress>("playground")).events, 0);
  const { eventIds, refused } = await send(person, { event: "payment", count: 100 });
  assert.equal(refused, 0);
  assert.equal(new Set(eventIds).size, 100);
  assert.equal((await person.load<EventPage>("events?simulated=1")).counts.waiting, 100);

  const { events, destinations } = await person.load<PlaygroundProgress>("playground");
  assert.equal(events, 100);
  assert.deepEqual(destinations.map(({ deliveries }) => deliveries.waiting), [100, 100]);
});

test("JSON that someone wrote is sent exactly as they wrote it, and only when it is JSON", async () => {
  const person = await newOwner();
  const payload = '{ "type": "stock.changed",  "sku": "MUG-014", "café": 1.0 }';
  const { eventIds } = await send(person, { event: "custom", count: 2, payload });
  assert.equal(eventIds.length, 2);
  const saved = await person.load<EventDetails>(`events/${eventIds[0]}`);
  assert.equal(saved.payload, payload);
  assert.equal(saved.type, "stock.changed");

  for (const wrong of ["", "{", "{'type':'x'}", `"${"x".repeat(100_000)}"`]) {
    await assertRefused(person.request("POST", "playground", { event: "custom", count: 1, payload: wrong }), 400);
  }
  for (const body of [
    { event: "custom", count: 1 },
    { event: "payment", count: 0 },
    { event: "payment", count: 101 },
    { event: "payment", count: 1.5 },
    { event: "payment", count: 1, payload },
    { event: "invoice", count: 1 },
  ]) {
    await assertRefused(person.request("POST", "playground", body), 400);
  }
  assert.equal((await person.load<PlaygroundProgress>("playground")).events, 2);
});

test("simulated events never go to an address that someone set up", async () => {
  const person = await newOwner();
  const opened = await open(person);
  const [source] = simulated(opened);
  const shop = opened.destinations.find(({ name }) => name === "Shop app");
  assert.ok(source && shop?.url);

  await assertRefused(person.request("PUT", `sources/${source.id}/destinations/${shop.id}`, { isConnected: true }), 400);
  const own = { name: "Till", url: "https://till.example.com/hooks", sourceIds: [source.id] };
  await assertRefused(person.request("POST", "destinations", own), 400);
  assert.deepEqual(await person.readConnections(), opened);

  // Without its first app, setup would take the oldest one for it, a test app now.
  await person.change("DELETE", `destinations/${shop.id}`);
  await assertRefused(person.send("PUT", "app", { name: "Shop app", url: "https://shop.example.com/webhooks" }), 404);

  // A test app can get both kinds.
  const added = await person.change<Added>("POST", "destinations", { name: "Third", url: null, sourceIds: opened.sources.map(({ id }) => id) });
  assert.ok(added.sources.every(({ destinationIds }) => destinationIds.includes(added.id)));
});

test("what someone deleted comes back, and what they disconnected stays that way", async () => {
  const person = await newOwner();
  const opened = await open(person);
  const [stripe, shopify] = simulated(opened);
  const [shop, emails] = ["Test shop", "Test emails"].map((name) => opened.destinations.find((each) => each.name === name));
  assert.ok(stripe && shopify && shop && emails);

  await person.change("PUT", `sources/${stripe.id}/destinations/${shop.id}`, { isConnected: false });
  await person.change("DELETE", `sources/${shopify.id}`);
  await person.change("DELETE", `destinations/${emails.id}`);
  const again = await open(person);
  assert.deepEqual(names(again), ["Shop app", "Test shop", "Test emails"]);
  const newEmails = again.destinations.find(({ name }) => name === "Test emails");
  const goesTo = (kind: string) => simulated(again).find((source) => source.kind === kind)?.destinationIds.toSorted();
  assert.deepEqual(goesTo("stripe"), [newEmails?.id]);
  assert.deepEqual(goesTo("shopify"), [shop.id, newEmails?.id].toSorted());
  assert.equal(simulated(again).length, SOURCE_KINDS.length);
});

test("the playground takes nobody's place, however full the project is", async () => {
  const person = await newOwner();
  await open(person);
  const add = async (path: string, body: object, amount: number) => {
    for (let index = 0; index < amount; index += 1) await person.change("POST", path, body);
  };
  const source = { kind: "custom", name: "Till", destinationIds: [] };
  await add("sources", source, MAX_SOURCES - 1);
  await assertRefused(person.request("POST", "sources", source), 409);
  const destination = { name: "Till", url: "https://till.example.com/hooks", sourceIds: [] };
  await add("destinations", destination, MAX_DESTINATIONS - 1);
  await assertRefused(person.request("POST", "destinations", destination), 409);

  const other = await newOwner();
  for (let index = 1; index < MAX_DESTINATIONS; index += 1) await other.change("POST", "destinations", destination);
  assert.equal(names(await open(other)).length, MAX_DESTINATIONS + 2);
});

test("events that a disabled source refuses are counted, not hidden", async () => {
  const person = await newOwner();
  const [stripe] = simulated(await open(person));
  await person.change("PATCH", `sources/${stripe?.id}`, { isEnabled: false });
  assert.deepEqual(await send(person, { event: "payment", count: 12 }), { eventIds: [], refused: 12 });
});

test("the playground is for someone who finished setup, and shows nothing of anyone else", async () => {
  const [person, other] = [await newOwner(), await newOwner()];
  await send(person, { event: "push", count: 3 });
  await open(other);
  assert.deepEqual(await other.load<PlaygroundProgress>("playground"), { events: 0, destinations: [] });

  const newcomer = await createPerson(app);
  await assertRefused(newcomer.request("PUT", "playground"), 404);
  await newcomer.save("PUT", "project", { name: "Juniper Goods" });
  await assertRefused(newcomer.request("POST", "playground", { event: "push", count: 1 }), 404);
  assert.deepEqual((await newcomer.readConnections()).sources, []);

  assert.equal((await app.inject("/api/playground")).statusCode, 401);
  await assertRefused(person.request("POST", "playground", { event: "push", count: 1 }, { cookie: "" }), 401);
  await assertRefused(person.request("POST", "playground", { event: "push", count: 1 }, { origin: "https://evil.example" }), 403);
});

test("nobody can keep it busy forever", async () => {
  const person = await newOwner();
  const answers = await Promise.all(Array.from({ length: 31 }, () => person.request("POST", "playground", { event: "push", count: 1 })));
  assert.deepEqual(answers.map(({ statusCode }) => statusCode).toSorted().slice(-2), [201, 429]);
});

test("secrets of simulated sources are encrypted, and each has its own", async () => {
  const [one, two] = [await newOwner(), await newOwner()];
  const ids = [...simulated(await open(one)), ...simulated(await open(two))].filter(({ kind }) => kind !== "custom").map(({ id }) => id);
  const rows = await database.db.select().from(schema.sources).where(inArray(schema.sources.id, ids));
  const saved = rows.map(({ secret }) => secret);
  assert.equal(new Set(saved).size, 6);
  assert.ok(saved.every((secret) => secret && !secret.includes("whsec")));
});
