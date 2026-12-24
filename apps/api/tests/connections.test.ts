import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { createTestDatabase } from "@relaymark/db/testing";
import type { Sent } from "@relaymark/sending";
import { MAX_DESTINATIONS, type Added, type TestAppBehaviour, type TestResult } from "@relaymark/shared";
import { buildTestApp } from "./build-test-app.ts";
import { assertRefused, createPerson } from "./person.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let app: ReturnType<typeof buildTestApp>;
let sentTo: string[] = [];
let answer: () => Promise<Sent>;
before(async () => {
  database = await createTestDatabase();
  app = buildTestApp(database.db, undefined, (url) => {
    sentTo.push(url);
    return answer();
  });
});
after(async () => {
  await app.close();
  await database.close();
});

const works: Sent = { durationMs: 12, result: { kind: "response", status: 200, body: "ok" } };

async function newOwner() {
  const person = await createPerson(app);
  await person.finishSetup(["stripe", "github"]);
  const { sources, destinations } = await person.readConnections();
  const [stripe, github] = ["stripe", "github"].map((kind) => sources.find((source) => source.kind === kind));
  const [shop] = destinations;
  assert.ok(stripe && github && shop);
  return { person, stripe, github, shop };
}

test("what was set up is on the dashboard, and every source goes to the first app", async () => {
  const { stripe, github, shop } = await newOwner();
  assert.deepEqual([stripe.destinationIds, github.destinationIds], [[shop.id], [shop.id]]);
  assert.equal(shop.name, "Shop app");
  assert.ok(stripe.isEnabled && shop.isEnabled);
});

test("each source gets an address of its own, even two of the same kind", async () => {
  const { person, stripe, shop } = await newOwner();
  const added = await person.change<Added>("POST", "sources", { kind: "stripe", name: "Stripe, EU", destinationIds: [shop.id] });
  const source = added.sources.find(({ id }) => id === added.id);
  assert.equal(source?.name, "Stripe, EU");
  assert.match(source.address, /^http:\/\/localhost:3000\/in\/[\w-]{32}$/);
  assert.notEqual(source.address, stripe.address);
  assert.deepEqual(source.destinationIds, [shop.id]);
  assert.equal(source.hasSecret, false);
});

test("a source can be renamed, turned off and given a secret, and keeps its address", async () => {
  const { person, stripe } = await newOwner();
  await person.change("PATCH", `sources/${stripe.id}`, { name: "Payments" });
  await person.change("PATCH", `sources/${stripe.id}`, { isEnabled: false });
  const answer = await person.request("PATCH", `sources/${stripe.id}`, { secret: "whsec_made_up" });
  assert.ok(!answer.body.includes("whsec"));

  const source = (await person.readConnections()).sources.find(({ id }) => id === stripe.id);
  assert.deepEqual(source, { ...stripe, name: "Payments", isEnabled: false, hasSecret: true });
  await assertRefused(person.request("PATCH", `sources/${stripe.id}`, { secret: "an API key by mistake" }), 400);
});

test("one source can go to several destinations, and stop going to one", async () => {
  const { person, stripe, github, shop } = await newOwner();
  const { id } = await person.change<Added>("POST", "destinations", { name: "Fulfilment", url: null, sourceIds: [stripe.id] });

  // Two quick changes, and one made twice.
  await Promise.all([
    person.change("PUT", `sources/${stripe.id}/destinations/${shop.id}`, { isConnected: false }),
    person.change("PUT", `sources/${github.id}/destinations/${id}`, { isConnected: true }),
    person.change("PUT", `sources/${github.id}/destinations/${id}`, { isConnected: true }),
  ]);
  const { sources } = await person.readConnections();
  const goesTo = (sourceId: string) => sources.find((source) => source.id === sourceId)?.destinationIds.toSorted();
  assert.deepEqual(goesTo(stripe.id), [id]);
  assert.deepEqual(goesTo(github.id), [id, shop.id].toSorted());
});

test("a destination can be changed, and forgets a test that no longer says anything", async () => {
  const { person, shop } = await newOwner();
  answer = () => Promise.resolve(works);
  sentTo = [];
  const result = await person.change<TestResult>("POST", `destinations/${shop.id}/test`);
  assert.deepEqual(sentTo, ["https://shop.example.com/webhooks"]);
  assert.deepEqual(result.result, works.result);

  const readShop = async () => (await person.readConnections()).destinations.find(({ id }) => id === shop.id);
  await person.change("PATCH", `destinations/${shop.id}`, { name: "Shop", retryHours: 72, isEnabled: false });
  assert.deepEqual(await readShop(), { ...shop, name: "Shop", retryHours: 72, isEnabled: false, lastTest: result });

  await person.change("PATCH", `destinations/${shop.id}`, { url: "https://new.example.com/webhooks" });
  assert.equal((await readShop())?.lastTest, null);
});

test("a test that ends after the address changed is not kept", async () => {
  const { person, shop } = await newOwner();
  answer = async () => {
    await person.change("PATCH", `destinations/${shop.id}`, { url: "https://new.example.com/webhooks" });
    return works;
  };
  await person.change("POST", `destinations/${shop.id}/test`);
  assert.equal((await person.readConnections()).destinations[0]?.lastTest, null);
});

test("the test app really answers the way it was told to, and never through an address someone typed", async () => {
  const { person } = await newOwner();
  // A test goes out over the network and comes back in, so the API has to listen.
  await app.listen({ host: "127.0.0.1", port: 0 });
  sentTo = [];
  const { id } = await person.change<Added>("POST", "destinations", { name: "Test app", url: null, sourceIds: [] });
  async function run(behaviour: TestAppBehaviour) {
    await person.change("PATCH", `destinations/${id}`, { behaviour });
    return person.change<TestResult>("POST", `destinations/${id}/test`);
  }

  assert.deepEqual((await run("works")).result, { kind: "response", status: 200, body: '{"received":true}' });
  assert.deepEqual((await run("fails")).result, { kind: "response", status: 500, body: '{"error":"This test app is set to fail."}' });
  assert.deepEqual((await run("offline")).result, { kind: "no-response", reason: "It closed the connection without answering" });
  const slow = await run("slow");
  assert.deepEqual(slow.result, { kind: "no-response", reason: "No answer within 10 seconds" });
  assert.ok(slow.durationMs >= 10_000 && slow.durationMs < 12_000, String(slow.durationMs));
  assert.deepEqual(sentTo, []);

  await assertRefused(person.request("PATCH", `destinations/${id}`, { url: "https://shop.example.com" }), 400);
});

test("only a test app answers at the address of one", async () => {
  const { shop } = await newOwner();
  for (const id of [shop.id, randomUUID()]) {
    assert.equal((await app.inject({ method: "POST", url: `/test-app/${id}`, body: {} })).statusCode, 404);
  }
});

test("deleting everything leaves someone on the dashboard, not back in setup", async () => {
  const { person, stripe, github, shop } = await newOwner();
  await person.change("DELETE", `destinations/${shop.id}`);
  const { sources } = await person.readConnections();
  assert.ok(sources.every(({ destinationIds }) => destinationIds.length === 0));

  await person.change("DELETE", `sources/${stripe.id}`);
  const left = await person.change("DELETE", `sources/${github.id}`);
  assert.deepEqual(left, { sources: [], destinations: [] });
  assert.equal(await person.readStep(), "done");
  await assertRefused(person.request("DELETE", `sources/${github.id}`), 404);
});

test("nobody can see or change what belongs to someone else", async () => {
  const { person, stripe, shop } = await newOwner();
  const { person: other, stripe: theirSource, shop: theirApp } = await newOwner();
  const before = await person.readConnections();

  await assertRefused(other.request("PATCH", `sources/${stripe.id}`, { name: "Theirs" }), 404);
  await assertRefused(other.request("PATCH", `sources/${stripe.id}`, { secret: "whsec_theirs" }), 404);
  await assertRefused(other.request("DELETE", `sources/${stripe.id}`), 404);
  await assertRefused(other.request("PATCH", `destinations/${shop.id}`, { name: "Theirs" }), 404);
  await assertRefused(other.request("POST", `destinations/${shop.id}/test`), 404);
  await assertRefused(other.request("DELETE", `destinations/${shop.id}`), 404);
  // Neither half of a connection may belong to someone else.
  await assertRefused(other.request("PUT", `sources/${theirSource.id}/destinations/${shop.id}`, { isConnected: true }), 404);
  await assertRefused(other.request("PUT", `sources/${stripe.id}/destinations/${theirApp.id}`, { isConnected: true }), 404);
  const added = await other.change<Added>("POST", "sources", { kind: "custom", name: "Till", destinationIds: [shop.id] });
  assert.deepEqual(added.sources.find(({ id }) => id === added.id)?.destinationIds, []);

  assert.deepEqual(await person.readConnections(), before);
});

test("changes need a signed-in person on our own site", async () => {
  const { person, stripe } = await newOwner();
  await assertRefused(person.request("DELETE", `sources/${stripe.id}`, {}, { cookie: "" }), 401);
  await assertRefused(person.request("DELETE", `sources/${stripe.id}`, {}, { origin: "https://evil.example" }), 403);
  assert.equal((await app.inject("/api/connections")).statusCode, 401);
  assert.equal((await person.readConnections()).sources.length, 2);
});

test("details that cannot work are refused", async () => {
  const { person, stripe, shop } = await newOwner();
  for (const change of [{}, { name: "" }, { isEnabled: "no" }, { token: "mine" }, { destinationIds: [] }]) {
    await assertRefused(person.request("PATCH", `sources/${stripe.id}`, change), 400);
  }
  for (const change of [{}, { url: "http://shop.example.com" }, { url: null }, { retryHours: 9_999 }, { behaviour: "fails" }]) {
    await assertRefused(person.request("PATCH", `destinations/${shop.id}`, change), 400);
  }
  await assertRefused(person.request("POST", "sources", { kind: "paypal", name: "PayPal", destinationIds: [] }), 400);
  await assertRefused(person.request("POST", "destinations", { name: "Shop", url: "https://10.0.0.1", sourceIds: [] }), 400);
  await assertRefused(person.request("PATCH", `sources/${randomUUID()}`, { name: "Gone" }), 404);
});

test("a project cannot have more destinations than the limit, even when added at once", async () => {
  const { person } = await newOwner();
  const add = () => person.request("POST", "destinations", { name: "Test app", url: null, sourceIds: [] });
  const answers = await Promise.all(Array.from({ length: MAX_DESTINATIONS + 2 }, add));
  assert.equal(answers.filter(({ statusCode }) => statusCode === 409).length, 3);
  assert.equal((await person.readConnections()).destinations.length, MAX_DESTINATIONS);
});
