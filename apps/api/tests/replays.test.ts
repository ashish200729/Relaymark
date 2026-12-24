import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { schema } from "@relaymark/db";
import { createTestDatabase } from "@relaymark/db/testing";
import type { AttentionPage, EventDetails, Replay, ReplayPreview, ReplaySelection } from "@relaymark/shared";
import { asc, eq, inArray, sql } from "drizzle-orm";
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

type State = (typeof schema.DELIVERY_STATES)[number];
const OPENED = new Date("2026-12-20T08:00:00.000Z");

// A project with two destinations. Nothing is sent here, so a test decides how
// each delivery ended.
async function newShop() {
  const { db } = database;
  const person = await createPerson(app);
  await person.finishSetup(["custom"]);
  const [custom] = (await person.readConnections()).sources;
  assert.ok(custom);
  await person.change("POST", "destinations", { name: "Emails", url: null, sourceIds: [custom.id] });
  const [shop, emails] = (await person.readConnections()).destinations;
  assert.ok(shop && emails);

  // One event with the state of its delivery to Shop app, then to Emails.
  async function addEvent(shopState: State, emailsState: State = "delivered") {
    const body = JSON.stringify({ type: "stock.changed", id: randomUUID() });
    const { id } = await assertAccepted(sendEventTo(app, custom!.address, { headers: { "content-type": "application/json" }, body }));
    const wanted = new Map([
      [shop!.id, shopState],
      [emails!.id, emailsState],
    ]);
    const rows = await db.select().from(schema.deliveries).where(eq(schema.deliveries.eventId, id));
    for (const row of rows) {
      const state = wanted.get(row.appId ?? "") ?? "pending";
      const attempts = state === "pending" ? 0 : 3;
      const ended = state === "failed" || state === "delivered" ? { finishedAt: new Date(), jobId: null } : {};
      await db.update(schema.deliveries).set({ state, attempts, firstAttemptAt: attempts ? OPENED : null, ...ended }).where(eq(schema.deliveries.id, row.id));
      const answers = Array.from({ length: attempts }, (_, index) => ({ deliveryId: row.id, number: index + 1, startedAt: OPENED, durationMs: 12 }));
      if (answers.length > 0) await db.insert(schema.deliveryAttempts).values(answers.map((answer) => ({ ...answer, responseStatus: 503, responseBody: "Closed" })));
    }
    const find = (appId: string) => rows.find((row) => row.appId === appId)?.id ?? "";
    return { id, shop: find(shop!.id), emails: find(emails!.id) };
  }

  const preview = (selection: ReplaySelection) => person.change<ReplayPreview>("POST", "replays/preview", { selection });
  const send = (selection: ReplaySelection) => person.request("POST", "replays", { selection });
  const start = (selection: ReplaySelection) => person.change<Replay>("POST", "replays", { selection });
  const listAttention = (query = "") => person.load<AttentionPage>(`attention?${query}`);
  return { person, custom, shop, emails, addEvent, preview, send, start, listAttention };
}

const readDeliveries = (ids: string[]) =>
  database.db.select().from(schema.deliveries).where(inArray(schema.deliveries.id, ids)).orderBy(asc(schema.deliveries.createdAt), asc(schema.deliveries.id));

const code = (response: { body: string }) => (JSON.parse(response.body) as { error: { code: string } }).error.code;

test("one delivery is sent again: the same one, only there, with its history and its whole time to retry", async () => {
  const { person, addEvent, start } = await newShop();
  const event = await addEvent("failed", "failed");
  const replay = await start({ deliveryIds: [event.shop] });
  assert.deepEqual({ ...replay, id: "", at: "" }, {
    id: "",
    at: "",
    total: 1,
    waiting: 1,
    delivered: 0,
    retrying: 0,
    needsYou: 0,
    nextAttemptAt: null,
    triesUntil: null,
  });

  const [sent] = await readDeliveries([event.shop]);
  assert.deepEqual(
    [sent?.state, sent?.attempts, sent?.earlierAttempts, sent?.firstAttemptAt, sent?.finishedAt, sent?.replayId],
    ["pending", 3, 3, null, null, replay.id],
  );
  const { deliveries } = await person.load<EventDetails>(`events/${event.id}`);
  assert.deepEqual(deliveries.map(({ id, status, attempts }) => [id, status, attempts.length]).toSorted(), [
    [event.shop, "waiting", 3],
    [event.emails, "needs-you", 3],
  ].toSorted());
});

test("the history says which tries someone asked for", async () => {
  const { person, addEvent, start } = await newShop();
  const event = await addEvent("failed");
  const { id: replayId } = await start({ deliveryIds: [event.shop] });
  const attempt = { deliveryId: event.shop, startedAt: new Date(), durationMs: 9, responseStatus: 503, responseBody: "", replayId };
  await database.db.insert(schema.deliveryAttempts).values([{ ...attempt, number: 4 }, { ...attempt, number: 5 }]);
  const { deliveries } = await person.load<EventDetails>(`events/${event.id}`);
  assert.deepEqual(deliveries.find(({ id }) => id === event.shop)?.attempts.map(({ isManual }) => isManual), [false, false, false, true, false]);
});

test("asking twice at the same moment sends once", async () => {
  const { addEvent, send } = await newShop();
  const events = await Promise.all(Array.from({ length: 8 }, () => addEvent("failed")));
  const deliveryIds = events.map(({ shop }) => shop);
  const responses = await Promise.all([
    send({ deliveryIds }),
    send({ deliveryIds: deliveryIds.toReversed() }),
    send({ eventIds: events.map(({ id }) => id) }),
    send({ filter: { status: "needs-you" } }),
  ]);
  assert.deepEqual(responses.map(({ statusCode }) => statusCode).toSorted(), [201, 409, 409, 409]);
  for (const refused of responses.filter(({ statusCode }) => statusCode === 409)) assert.equal(code(refused), "nothing-to-send");
  const accepted = responses.find(({ statusCode }) => statusCode === 201);
  assert.equal((JSON.parse(accepted?.body ?? "") as Replay).total, 8);
  assert.equal(new Set((await readDeliveries(deliveryIds)).map(({ replayId }) => replayId)).size, 1);
  assert.equal(await database.db.$count(schema.replays, inArray(schema.replays.id, (await readDeliveries(deliveryIds)).map(({ replayId }) => replayId ?? ""))), 1);
});

test("what arrived, and what is on its way, is never sent again", async () => {
  const { addEvent, send, preview } = await newShop();
  const events = [await addEvent("delivered"), await addEvent("pending"), await addEvent("delivering")];
  const deliveryIds = events.flatMap(({ shop, emails }) => [shop, emails]);
  const before = await readDeliveries(deliveryIds);
  for (const selection of [{ deliveryIds }, { eventIds: events.map(({ id }) => id) }, { filter: {} }]) {
    assert.deepEqual(await preview(selection), { deliveries: 0, events: 0, destinations: [], disabled: 0 });
    const refused = await send(selection);
    assert.deepEqual([refused.statusCode, code(refused)], [409, "nothing-to-send"]);
  }
  assert.deepEqual(await readDeliveries(deliveryIds), before);
});

test("hundreds are chosen by a filter, counted first, and sent as counted", async () => {
  const { custom, shop, emails, addEvent, preview, start, listAttention } = await newShop();
  const events: Awaited<ReturnType<typeof addEvent>>[] = [];
  for (let round = 0; round < 12; round += 1) events.push(...(await Promise.all(Array.from({ length: 20 }, () => addEvent("failed")))));
  const both = await addEvent("retrying", "failed");
  await addEvent("delivered");

  assert.deepEqual(await preview({ filter: { status: "needs-you" } }), {
    deliveries: 241,
    events: 241,
    destinations: [
      { id: shop.id, name: "Shop app", deliveries: 240 },
      { id: emails.id, name: "Emails", deliveries: 1 },
    ],
    disabled: 0,
  });
  const everything = await preview({ filter: {} });
  assert.deepEqual([everything.deliveries, everything.events], [242, 241]);
  assert.equal((await preview({ filter: { status: "retrying" } })).deliveries, 1);
  assert.equal((await preview({ filter: { sourceId: custom.id, destinationId: emails.id } })).deliveries, 1);
  assert.equal((await preview({ filter: { sourceId: randomUUID() } })).deliveries, 0);
  assert.equal((await preview({ filter: { search: "stock" } })).deliveries, 242);
  assert.equal((await preview({ filter: { search: "nobody" } })).deliveries, 0);

  // Moved to another night, so a range of time can leave it out.
  await database.db.update(schema.events).set({ receivedAt: sql`now() - interval '3 days'` }).where(eq(schema.events.id, both.id));
  const today = { from: new Date(Date.now() - 3_600_000).toISOString() };
  assert.equal((await preview({ filter: today })).deliveries, 240);
  assert.equal((await preview({ filter: { to: today.from } })).deliveries, 2);

  assert.equal((await start({ filter: { ...today, status: "needs-you" } })).total, 240);
  assert.equal((await readDeliveries(events.map(({ shop }) => shop))).filter(({ state }) => state === "pending").length, 240);
  assert.deepEqual((await listAttention()).items.map(({ deliveryId }) => deliveryId), [both.emails]);
});

test("a disabled destination is left out, and one alone says why", async () => {
  const { person, shop, addEvent, preview, send, start } = await newShop();
  const [first, second] = [await addEvent("failed", "failed"), await addEvent("failed")];
  await person.change("PATCH", `destinations/${shop.id}`, { isEnabled: false });
  const eventIds = [first.id, second.id];
  const counted = await preview({ eventIds });
  assert.deepEqual([counted.deliveries, counted.events, counted.disabled], [1, 1, 2]);

  const refused = await send({ deliveryIds: [first.shop] });
  assert.deepEqual([refused.statusCode, code(refused)], [409, "destination-disabled"]);
  assert.equal((await start({ eventIds })).total, 1);
  assert.deepEqual((await readDeliveries([first.shop, second.shop])).map(({ state }) => state), ["failed", "failed"]);
});

test("nobody can count, send or follow what belongs to someone else", async () => {
  const [mine, theirs] = [await newShop(), await newShop()];
  const event = await theirs.addEvent("failed");
  const replay = await theirs.start({ deliveryIds: [event.shop] });
  const other = await theirs.addEvent("failed");
  for (const selection of [
    { deliveryIds: [other.shop] },
    { eventIds: [other.id] },
    { filter: { destinationId: theirs.shop.id } },
    { filter: { sourceId: theirs.custom.id } },
    { filter: {} },
  ]) {
    assert.equal((await mine.preview(selection)).deliveries, 0);
    // Exactly what an id that does not exist gets.
    assert.equal((await mine.send(selection)).body, (await mine.send({ deliveryIds: [randomUUID()] })).body);
  }
  assert.equal((await readDeliveries([other.shop]))[0]?.state, "failed");
  await assertRefused(mine.person.get(`replays/${replay.id}`), 404);
  await assertRefused(mine.person.get(`replays/${randomUUID()}`), 404);
  assert.equal((await mine.listAttention(`destination=${theirs.shop.id}`)).total, 0);
  for (const url of ["/api/attention", "/api/replays/latest", `/api/replays/${replay.id}`]) await assertRefused(app.inject({ url }), 401);
});

test("a request that makes no sense is refused, instead of sending everything", async () => {
  const { person } = await newShop();
  const bodies = [
    {},
    { selection: {} },
    { selection: { deliveryIds: [] } },
    { selection: { deliveryIds: ["all"] } },
    { selection: { deliveryIds: Array.from({ length: 501 }, () => randomUUID()) } },
    { selection: { filter: { destination: randomUUID() } } },
    { selection: { filter: { status: "delivered" } } },
    { selection: { filter: { from: "yesterday" } } },
  ];
  for (const body of bodies) {
    await assertRefused(person.request("POST", "replays", body), 400);
    await assertRefused(person.request("POST", "replays/preview", body), 400);
  }
  await assertRefused(person.request("POST", "replays", { selection: { filter: {} } }, { origin: "https://evil.example.com" }), 403);
  for (const query of ["limit=0", "limit=all", "destination=1"]) await assertRefused(person.get(`attention?${query}`), 400);
});

test("a replay says how far it is, and the last one of several is found again", async () => {
  const { person, addEvent, start } = await newShop();
  const readLatest = async () => (await person.load<{ replay: Replay | null }>("replays/latest")).replay;
  assert.equal(await readLatest(), null);
  const events = await Promise.all(Array.from({ length: 4 }, () => addEvent("failed")));
  const { id } = await start({ deliveryIds: events.map(({ shop }) => shop) });
  await start({ deliveryIds: [(await addEvent("failed")).shop] });
  assert.deepEqual([(await readLatest())?.id, (await readLatest())?.waiting], [id, 4], "one alone is not looked for");

  const states: State[] = ["delivered", "retrying", "failed", "delivering"];
  for (const [index, { shop }] of events.entries()) {
    const nextAttemptAt = states[index] === "retrying" ? new Date("2026-12-20T09:00:00.000Z") : null;
    await database.db.update(schema.deliveries).set({ state: states[index], attempts: 4, firstAttemptAt: OPENED, nextAttemptAt }).where(eq(schema.deliveries.id, shop));
  }
  const { waiting, delivered, retrying, needsYou, nextAttemptAt, triesUntil } = await person.load<Replay>(`replays/${id}`);
  assert.deepEqual({ waiting, delivered, retrying, needsYou }, { waiting: 1, delivered: 1, retrying: 1, needsYou: 1 });
  // One day, as its destination is set to.
  assert.deepEqual([nextAttemptAt, triesUntil], ["2026-12-20T09:00:00.000Z", "2026-12-21T08:00:00.000Z"]);
});

test("what needs someone is listed with its reason, and grouped by destination", async () => {
  const { shop, emails, addEvent, listAttention, person } = await newShop();
  const events = [await addEvent("failed"), await addEvent("failed"), await addEvent("failed", "failed")];
  await addEvent("retrying");
  const [, , last] = events;
  assert.ok(last);
  await database.db
    .update(schema.deliveryAttempts)
    .set({ responseStatus: null, responseBody: null, error: "Couldn’t connect" })
    .where(sql`${schema.deliveryAttempts.deliveryId} = ${last.shop} and ${schema.deliveryAttempts.number} = 3`);

  const { items, groups, total, hasMore } = await listAttention();
  assert.deepEqual([total, hasMore, items.length], [4, false, 4]);
  assert.deepEqual(groups, [
    {
      destinationId: shop.id,
      destination: "Shop app",
      isDestinationEnabled: true,
      deliveries: 3,
      reasons: [
        { result: { kind: "response", status: 503, body: "" }, deliveries: 2 },
        { result: { kind: "no-response", reason: "Couldn’t connect" }, deliveries: 1 },
      ],
      incidentIds: [],
    },
    { destinationId: emails.id, destination: "Emails", isDestinationEnabled: true, deliveries: 1, reasons: [{ result: { kind: "response", status: 503, body: "" }, deliveries: 1 }], incidentIds: [] },
  ]);
  const item = items.find(({ deliveryId }) => deliveryId === last.shop);
  assert.deepEqual([item?.eventId, item?.destination, item?.attempts, item?.lastAttemptAt], [last.id, "Shop app", 3, OPENED.toISOString()]);
  assert.deepEqual(item?.result, { kind: "no-response", reason: "Couldn’t connect" });

  const first = await listAttention("limit=1");
  assert.deepEqual([first.items.length, first.hasMore, first.total], [1, true, 4]);
  assert.equal((await listAttention(`destination=${emails.id}`)).total, 1);

  // Nothing can be sent to a destination that is gone.
  await person.change("DELETE", `destinations/${shop.id}`);
  assert.equal((await listAttention()).total, 1);
});
