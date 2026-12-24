import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { schema } from "@relaymark/db";
import { createTestDatabase } from "@relaymark/db/testing";
import { EVENTS_PER_PAGE, OUTCOMES, type EventDetails, type EventPage, type Overview } from "@relaymark/shared";
import { eq, sql } from "drizzle-orm";
import { buildTestApp } from "./build-test-app.ts";
import { assertRefused, createPerson } from "./person.ts";
import { assertAccepted, sendEventTo } from "./send-event-to.ts";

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

async function newShop() {
  const person = await createPerson(app);
  await person.finishSetup(["custom"]);
  const { sources, destinations } = await person.readConnections();
  const [custom] = sources;
  const [shop] = destinations;
  assert.ok(custom && shop);
  const send = async (body: object = { type: "stock.changed" }) =>
    (await assertAccepted(sendEventTo(app, custom.address, { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }))).id;
  const list = (query = "") => person.load<EventPage>(`events?${query}`);
  const readOverview = () => person.load<Overview>("overview");
  return { person, custom, shop, send, list, readOverview };
}

test("events come newest first, a page at a time, without gaps or repeats", async () => {
  const { send, list } = await newShop();
  for (let left = EVENTS_PER_PAGE + 5; left > 0; left -= 13) await Promise.all(Array.from({ length: Math.min(left, 13) }, () => send()));

  const first = await list();
  assert.equal(first.events.length, EVENTS_PER_PAGE);
  assert.equal(first.hasMore, true);
  assert.equal(first.counts.waiting, EVENTS_PER_PAGE + 5);

  // One that arrives in between does not push anything onto the next page twice.
  await send();
  const second = await list(`before=${first.events.at(-1)?.id}`);
  assert.equal(second.events.length, 5);
  assert.equal(second.hasMore, false);
  const all = [...first.events, ...second.events];
  assert.equal(new Set(all.map(({ id }) => id)).size, EVENTS_PER_PAGE + 5);
  assert.deepEqual(all.map(({ receivedAt }) => receivedAt), all.map(({ receivedAt }) => receivedAt).toSorted().toReversed());
});

test("events can be found by what someone knows about them", async () => {
  const { send, list, custom, shop } = await newShop();
  const mug = await send({ type: "stock.changed", summary: "Stoneware mug: 50% left" });
  const apron = await send({ type: "shelf_moved", summary: "Linen apron moved" });
  const search = async (query: string) => (await list(query)).events.map(({ id }) => id);

  assert.deepEqual(await search("q=MUG"), [mug]);
  assert.deepEqual(await search("q=shelf_"), [apron]);
  assert.deepEqual(await search(`q=${encodeURIComponent("50%")}`), [mug]);
  assert.deepEqual(await search("q=%25"), [mug], "a percent sign is a percent sign");
  assert.deepEqual(await search(`q=${apron}`), [apron]);
  assert.deepEqual(await search("q=CUSTOM"), [apron, mug], "a source nobody named is found by its kind");
  assert.deepEqual(await search("q=nothing"), []);
  assert.deepEqual(await search(`source=${custom.id}&destination=${shop.id}&status=waiting`), [apron, mug]);
  assert.deepEqual(await search(`source=${randomUUID()}`), []);
  assert.deepEqual(await search("status=delivered"), []);
});

test("a filter that makes no sense is refused", async () => {
  const { person } = await newShop();
  for (const query of ["source=all", "status=lost", "before=1", "q=%00", `q=${"a".repeat(201)}`]) {
    await assertRefused(person.get(`events?${query}`), 400);
  }
  await assertRefused(person.get("events/not-an-id"), 400);
});

test("nobody can see the events of someone else", async () => {
  const [mine, theirs] = [await newShop(), await newShop()];
  const id = await theirs.send();
  const own = await mine.send();

  assert.deepEqual((await mine.list()).events.map((event) => event.id), [own]);
  assert.deepEqual((await mine.list(`source=${theirs.custom.id}`)).events, []);
  assert.deepEqual((await mine.list(`destination=${theirs.shop.id}`)).events, []);
  assert.deepEqual((await mine.readOverview()).latest.map((event) => event.id), [own]);
  await assertRefused(mine.person.get(`events/${id}`), 404);
  await assertRefused(mine.person.get(`events/${randomUUID()}`), 404);
  for (const path of ["/api/events", `/api/events/${id}`, "/api/overview"]) await assertRefused(app.inject({ url: path }), 401);
});

test("the status of an event is that of its most urgent delivery", async () => {
  const { person, custom, send, list, readOverview } = await newShop();
  await person.change("POST", "destinations", { name: "Emails", url: null, sourceIds: [custom.id] });
  const { db } = database;
  // What the worker writes.
  async function setStates(eventId: string, states: (typeof schema.DELIVERY_STATES)[number][]) {
    const rows = await db.select().from(schema.deliveries).where(eq(schema.deliveries.eventId, eventId));
    for (const [index, row] of rows.entries()) {
      await db.update(schema.deliveries).set({ state: states[index] }).where(eq(schema.deliveries.id, row.id));
    }
    return rows;
  }
  const delivered = await send();
  await setStates(delivered, ["delivered", "delivered"]);
  const late = await send();
  const [lateDelivery] = await setStates(late, ["delivered", "delivered"]);
  assert.ok(lateDelivery);
  await db.update(schema.deliveries).set({ attempts: 2 }).where(eq(schema.deliveries.id, lateDelivery.id));
  const attempt = { deliveryId: lateDelivery.id, startedAt: new Date(), durationMs: 40 };
  await db.insert(schema.deliveryAttempts).values([
    { ...attempt, number: 1, error: "Couldn’t connect" },
    { ...attempt, number: 2, responseStatus: 200, responseBody: "ok" },
  ]);
  const failed = await send();
  await setStates(failed, ["failed", "delivered"]);
  const retrying = await send();
  await setStates(retrying, ["delivered", "retrying"]);
  const waiting = await send();
  const delivering = await send();
  await setStates(delivering, ["pending", "delivering"]);

  const find = async (status: string) => (await list(`status=${status}`)).events.map(({ id }) => id);
  assert.deepEqual(await find("needs-you"), [failed]);
  assert.deepEqual(await find("waiting"), [delivering, waiting, retrying]);
  assert.deepEqual(await find("delivered"), [late, delivered]);
  assert.deepEqual((await list()).counts, { "needs-you": 1, waiting: 3, delivered: 2, "not-sent": 0 });

  const { day, destinations } = await readOverview();
  const total = Object.fromEntries(OUTCOMES.map((outcome) => [outcome, day.columns.reduce((sum, column) => sum + column[outcome], 0)]));
  assert.deepEqual(total, { first: 1, later: 1, trying: 3, "needs-you": 1, "not-sent": 0 });
  assert.deepEqual(day.sources, [{ id: custom.id, events: 6 }]);
  // Six events, but twelve deliveries.
  assert.equal(destinations.reduce((sum, { needsYou, retrying, waiting }) => sum + needsYou + retrying + waiting, 0), 6);

  assert.deepEqual((await list()).events.map(({ deliveries }) => deliveries.map(({ status }) => status)).at(0), ["waiting", "delivering"]);

  const { deliveries } = await person.load<EventDetails>(`events/${late}`);
  assert.deepEqual(deliveries.find(({ id }) => id === lateDelivery.id)?.attempts.map(({ number, result }) => ({ number, result })), [
    { number: 1, result: { kind: "no-response", reason: "Couldn’t connect" } },
    { number: 2, result: { kind: "response", status: 200, body: "ok" } },
  ]);
});

test("the overview counts one day, and keeps showing older events", async () => {
  const { send, readOverview, list } = await newShop();
  const old = await send();
  const fresh = await send();
  await database.db.update(schema.events).set({ receivedAt: sql`now() - interval '25 hours'` }).where(eq(schema.events.id, old));
  const { day, latest } = await readOverview();
  assert.equal(day.columns.length, 48);
  assert.equal(day.columns.reduce((sum, column) => sum + column.trying, 0), 1);
  assert.equal(day.columns.at(-1)?.trying, 1);
  assert.deepEqual(latest.map(({ id }) => id), [fresh, old]);
  assert.equal((await list()).events.length, 2);
});

test("events about the same order are shown together", async () => {
  const person = await createPerson(app);
  await person.finishSetup(["shopify"]);
  const [shopify] = (await person.readConnections()).sources;
  assert.ok(shopify);
  await database.db.insert(schema.events).values(
    (await database.db.select().from(schema.sources).where(eq(schema.sources.id, shopify.id))).flatMap(({ projectId }) =>
      ["Order #1", "Order #1", "Order #2"].map((reference) => ({
        projectId,
        sourceId: shopify.id,
        sourceKind: "shopify" as const,
        type: "orders/create",
        reference,
        headers: {},
        body: Buffer.from("{}"),
      })),
    ),
  );
  const { events } = await person.load<EventPage>("events");
  const [first, second] = events.filter(({ reference }) => reference === "Order #1");
  const { related } = await person.load<EventDetails>(`events/${first?.id}`);
  assert.deepEqual(related.map(({ id }) => id), [second?.id]);
});

test("only the start of a huge payload is sent to the browser", async () => {
  const { person, send } = await newShop();
  const id = await send({ note: "x".repeat(900_000) });
  const { payload, payloadBytes } = await person.load<EventDetails>(`events/${id}`);
  assert.equal(payload.length, 512 * 1024);
  assert.equal(payloadBytes, 900_011);
});

test("the time an event is tried until never comes before its next try", async () => {
  const { person, shop, send } = await newShop();
  const id = await send();
  const firstAttemptAt = new Date(Date.now() - 3 * 3_600_000);
  const nextAttemptAt = new Date(Date.now() + 3_600_000);
  await database.db.update(schema.deliveries).set({ state: "retrying", firstAttemptAt, nextAttemptAt }).where(eq(schema.deliveries.eventId, id));
  const readEnd = async () => (await person.load<EventDetails>(`events/${id}`)).deliveries[0]?.triesUntil;
  assert.equal(await readEnd(), new Date(firstAttemptAt.getTime() + shop.retryHours * 3_600_000).toISOString());

  await person.change("PATCH", `destinations/${shop.id}`, { retryHours: 1 });
  assert.equal(await readEnd(), nextAttemptAt.toISOString());
});
