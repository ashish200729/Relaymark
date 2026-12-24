import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { request } from "node:http";
import { after, before, test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { createDatabase, schema } from "@relaymark/db";
import { createTestDatabase } from "@relaymark/db/testing";
import { MAX_EVENT_BYTES, MAX_PROJECT_BYTES, type Connections, type EventDetails, type EventPage, type SourceKind } from "@relaymark/shared";
import { count, eq, sql } from "drizzle-orm";
import { makeSampleRequest } from "../src/demo/sample-request.ts";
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

const SECRET = "whsec_made_up";
const makePaymentEvent = (id = `evt_${randomUUID()}`) => ({
  kind: "stripe" as const,
  type: "checkout.session.completed",
  body: {
    id,
    type: "checkout.session.completed",
    data: { object: { amount_total: 8_400, currency: "usd", customer_details: { name: "Maya Lindqvist", email: "maya@example.com" } } },
  },
});

// Someone with every kind of source, their secrets saved, and one destination.
async function newShop() {
  const person = await createPerson(app);
  await person.finishSetup(["stripe", "shopify", "github", "custom"]);
  const { sources, destinations } = await person.readConnections();
  const find = (kind: SourceKind) => {
    const source = sources.find((each) => each.kind === kind);
    assert.ok(source);
    return source;
  };
  for (const kind of ["stripe", "shopify", "github"] as const) {
    await person.change("PATCH", `sources/${find(kind).id}`, { secret: SECRET });
  }
  const [shop] = destinations;
  assert.ok(shop);
  const pay = (event = makePaymentEvent(), secret = SECRET) =>
    sendEventTo(app, find("stripe").address, makeSampleRequest(event, secret));
  const list = async (query = "") => (await person.load<EventPage>(`events${query}`)).events;
  const readSource = async (kind: SourceKind) => (await person.readConnections()).sources.find((each) => each.kind === kind);
  const read = (id: string) => person.load<EventDetails>(`events/${id}`);
  return { person, find, shop, pay, list, read, readSource };
}

test("a signed event from each service is saved exactly as it arrived", async () => {
  const { person, find, list, read } = await newShop();
  // Spacing and accents that would not survive being parsed and written again.
  const body = '{ "id":"evt_exact",  "type":"invoice.paid", "action":"opened", "event":"stock.changed", "name":"Tomás" }\n';
  const requests: [SourceKind, string][] = [
    ["stripe", "invoice.paid"],
    ["shopify", "orders/create"],
    ["github", "issues.opened"],
    ["custom", "invoice.paid"],
  ];
  for (const [kind, type] of requests) {
    const { id, duplicate } = await assertAccepted(sendEventTo(app, find(kind).address, signText(kind, type, body)));
    assert.equal(duplicate, false);
    const event = await read(id);
    assert.equal(event.type, type);
    assert.equal(event.kind, kind);
    assert.equal(event.payload, body);
    assert.ok(Math.abs(Date.parse(event.receivedAt) - Date.now()) < 5_000);
    const [row] = await database.db.select().from(schema.events).where(eq(schema.events.id, id));
    assert.ok(row?.body.equals(Buffer.from(body)), "every byte is kept");
  }
  assert.equal((await list()).length, 4);
  assert.ok((await person.readConnections()).sources.every(({ isConnected }) => isConnected));
});

// The same body for every kind, with the signature that kind would add.
function signText(kind: SourceKind, type: string, text: string) {
  return makeSampleRequest({ kind, type, body: {} }, SECRET, undefined, text);
}

test("an event with a wrong signature is refused, and the source says so", async () => {
  const { pay, list, readSource, find } = await newShop();
  await assertRefused(pay(makePaymentEvent(), "whsec_wrong"), 401);
  const good = makeSampleRequest(makePaymentEvent(), SECRET);
  await assertRefused(sendEventTo(app, find("stripe").address, { ...good, body: good.body.replace("8400", "1") }), 401);
  await assertRefused(sendEventTo(app, find("stripe").address, { headers: { "content-type": "application/json" }, body: "{}" }), 401);
  const old = makeSampleRequest(makePaymentEvent(), SECRET, new Date(Date.now() - 6 * 60_000));
  await assertRefused(sendEventTo(app, find("stripe").address, old), 401);

  assert.deepEqual(await list(), []);
  const refused = await readSource("stripe");
  assert.equal(refused?.isConnected, false);
  assert.equal(refused?.lastRefusal?.reason, "bad-signature");

  await assertAccepted(pay());
  const accepted = await readSource("stripe");
  assert.equal(accepted?.isConnected, true);
  assert.equal(accepted?.lastRefusal, null);
});

test("a source without its secret accepts nothing", async () => {
  const person = await createPerson(app);
  await person.finishSetup(["stripe"]);
  const [stripe] = (await person.readConnections()).sources;
  assert.ok(stripe);
  await assertRefused(sendEventTo(app, stripe.address, makeSampleRequest(makePaymentEvent(), "")), 403);
  assert.deepEqual((await person.load<EventPage>("events")).events, []);
});

test("the same event twice is one event, even at the same moment", async () => {
  const { pay, list, read, find } = await newShop();
  const event = makePaymentEvent();
  const first = await assertAccepted(pay(event));
  assert.deepEqual(await assertAccepted(pay(event)), { id: first.id, duplicate: true });

  const other = makePaymentEvent();
  const answers = await Promise.all(Array.from({ length: 20 }, () => assertAccepted(pay(other))));
  assert.equal(new Set(answers.map(({ id }) => id)).size, 1);
  assert.equal(answers.filter(({ duplicate }) => !duplicate).length, 1);
  assert.equal((await list()).length, 2);
  assert.equal((await read(first.id)).deliveries.length, 1);

  // Shopify and GitHub name an event in a header, and a custom source may.
  for (const [kind, type] of [["shopify", "orders/create"], ["github", "push"], ["custom", "stock.changed"]] as const) {
    const request = makeSampleRequest({ kind, type, body: { event: type } }, SECRET);
    assert.equal((await assertAccepted(sendEventTo(app, find(kind).address, request))).duplicate, false);
    assert.equal((await assertAccepted(sendEventTo(app, find(kind).address, request))).duplicate, true, kind);
  }
});

test("events with nothing to tell them apart are all kept", async () => {
  const { find, list } = await newShop();
  const request = { headers: { "content-type": "application/json" }, body: '{"type":"stock.changed"}' };
  await assertAccepted(sendEventTo(app, find("custom").address, request));
  await assertAccepted(sendEventTo(app, find("custom").address, request));
  assert.equal((await list()).length, 2);
});

test("one ID used by two sources is two events", async () => {
  const [first, second] = [await newShop(), await newShop()];
  const event = makePaymentEvent();
  assert.equal((await assertAccepted(first.pay(event))).duplicate, false);
  assert.equal((await assertAccepted(second.pay(event))).duplicate, false);
});

test("a disabled source refuses events until it is enabled again", async () => {
  const { person, find, pay, list } = await newShop();
  await person.change("PATCH", `sources/${find("stripe").id}`, { isEnabled: false });
  await assertRefused(pay(), 403);
  assert.deepEqual(await list(), []);
  await person.change("PATCH", `sources/${find("stripe").id}`, { isEnabled: true });
  await assertAccepted(pay());
  assert.equal((await list()).length, 1);
});

test("each destination gets a delivery of its own, also one that is disabled for now", async () => {
  const { person, find, shop, pay, read } = await newShop();
  const sourceIds = [find("stripe").id];
  const add = async (name: string) =>
    (await person.change<{ id: string }>("POST", "destinations", { name, url: `https://${name}.example.com/hooks`, sourceIds })).id;
  const [emails, stock, old] = [await add("emails"), await add("stock"), await add("old")];
  await add("unconnected").then((id) => person.change("PUT", `sources/${find("stripe").id}/destinations/${id}`, { isConnected: false }));
  await person.change("PATCH", `destinations/${old}`, { isEnabled: false });

  const { id } = await assertAccepted(pay());
  const { deliveries } = await read(id);
  assert.deepEqual(deliveries.map(({ destinationId }) => destinationId), [shop.id, emails, stock, old]);
  assert.equal(new Set(deliveries.map((delivery) => delivery.id)).size, 4);
  assert.ok(deliveries.every(({ status, attempts }) => status === "waiting" && attempts.length === 0));
});

test("an event with nowhere to go is still saved", async () => {
  const { person, find, shop, pay, list } = await newShop();
  await person.change("PUT", `sources/${find("stripe").id}/destinations/${shop.id}`, { isConnected: false });
  const { id } = await assertAccepted(pay());
  assert.deepEqual((await list("?status=not-sent")).map((event) => event.id), [id]);
});

test("events outlive their source and their destination", async () => {
  const { person, find, shop, pay, read } = await newShop();
  await person.change("PATCH", `sources/${find("stripe").id}`, { name: "Payments" });
  const { id } = await assertAccepted(pay());

  await person.change<Connections>("DELETE", `sources/${find("stripe").id}`);
  await person.change<Connections>("DELETE", `destinations/${shop.id}`);
  const event = await read(id);
  assert.equal(event.source, "Payments");
  assert.equal(event.sourceId, null);
  assert.deepEqual(
    event.deliveries.map(({ app: name, destinationId, status }) => ({ name, destinationId, status })),
    [{ name: "Shop app", destinationId: null, status: "not-sent" }],
  );
  await assertRefused(pay(), 404);
});

for (const table of ["deliveries", "pgboss.job"]) {
  test(`nothing is saved, and nothing is accepted, when ${table} cannot be written`, () => refuseToSave(table));
}

async function refuseToSave(table: string) {
  const { pay, list } = await newShop();
  await database.db.execute(sql`
    create function refuse() returns trigger language plpgsql as $$ begin raise exception 'the disk is full'; end $$`);
  await database.db.execute(sql`create trigger refuse before insert on ${sql.raw(table)} for each row execute function refuse()`);
  const event = makePaymentEvent();
  try {
    await assertRefused(pay(event), 503);
    assert.deepEqual(await list(), [], "the event was rolled back too");
  } finally {
    await database.db.execute(sql`drop trigger refuse on ${sql.raw(table)}`);
    await database.db.execute(sql`drop function refuse`);
  }
  // The service sends it again, and it is not mistaken for a duplicate.
  assert.equal((await assertAccepted(pay(event))).duplicate, false);
  assert.equal((await list()).length, 1);
}

test("a service is told to try again when the database is away", async () => {
  const { find } = await newShop();
  const away = createDatabase({ url: "postgres://nobody:nothing@127.0.0.1:1/none", onConnectionError: () => {} });
  const api = buildTestApp(away.db);
  const response = await sendEventTo(api, find("stripe").address, makeSampleRequest(makePaymentEvent(), SECRET));
  assert.equal(response.statusCode, 503);
  assert.ok(!response.body.includes("127.0.0.1"));
  await api.close();
  await away.close();
});

test("pages that use up their connections do not keep events waiting", async () => {
  const { find } = await newShop();
  const busy = createDatabase({ url: "postgres://nobody:nothing@127.0.0.1:1/none", onConnectionError: () => {} });
  const api = buildTestApp(busy.db, undefined, undefined, database.db);
  await assertAccepted(sendEventTo(api, find("stripe").address, makeSampleRequest(makePaymentEvent(), SECRET)));
  await api.close();
  await busy.close();
});

test("100 events in a burst are all saved, with no worker running", async () => {
  const { person, find, pay } = await newShop();
  const status = await app.inject({ url: "/status" });
  assert.notEqual(status.json<{ worker: string }>().worker, "running");

  const startedAt = performance.now();
  const answers = await Promise.all(Array.from({ length: 100 }, () => assertAccepted(pay())));
  assert.ok(performance.now() - startedAt < 10_000);

  // Read through a connection of its own, so only what was committed counts.
  const reader = createDatabase({ url: database.url, onConnectionError: () => {} });
  try {
    const [saved] = await reader.db.select({ amount: count() }).from(schema.events).where(eq(schema.events.sourceId, find("stripe").id));
    assert.equal(saved?.amount, 100);
    const waiting = await reader.db
      .select({ amount: count() })
      .from(schema.deliveries)
      .innerJoin(schema.events, eq(schema.events.id, schema.deliveries.eventId))
      .where(eq(schema.events.sourceId, find("stripe").id));
    assert.equal(waiting[0]?.amount, 100);
  } finally {
    await reader.close();
  }

  const seen = new Set<string>();
  let before = "";
  for (;;) {
    const page = await person.load<EventPage>(`events?${before && `before=${before}`}`);
    for (const { id } of page.events) seen.add(id);
    if (!page.hasMore) break;
    before = page.events.at(-1)?.id ?? "";
  }
  assert.deepEqual([...seen].toSorted(), answers.map(({ id }) => id).toSorted());
});

test("changing the project while events arrive loses none of them", async () => {
  const { person, find, shop, pay, list } = await newShop();
  const second = await person.change<{ id: string }>("POST", "destinations", { name: "Emails", url: null, sourceIds: [] });
  const route = `sources/${find("stripe").id}/destinations/${second.id}`;
  const work = [
    ...Array.from({ length: 40 }, () => assertAccepted(pay())),
    ...Array.from({ length: 6 }, (_, index) => person.change("PUT", route, { isConnected: index % 2 === 0 })),
    person.change("PATCH", `sources/${find("github").id}`, { name: "Code" }),
    person.change("DELETE", `destinations/${shop.id}`),
    person.change("DELETE", `sources/${find("custom").id}`),
  ];
  await Promise.all(work);
  assert.equal((await list()).length, 40);
});

test("a request that makes no sense is refused", async () => {
  const { find, list, readSource } = await newShop();
  const json = { "content-type": "application/json" };
  const toCustom = (body: string | Buffer, headers: Record<string, string> = json) => sendEventTo(app, find("custom").address, { headers, body });
  await assertRefused(toCustom("{oops"), 400);
  await assertRefused(toCustom(""), 400);
  assert.equal((await readSource("custom"))?.lastRefusal?.reason, "malformed");
  await assertRefused(toCustom(Buffer.alloc(MAX_EVENT_BYTES + 1, " ")), 413);
  assert.equal((await readSource("custom"))?.lastRefusal?.reason, "too-big");
  // Small to send, and hundreds of megabytes once it is parsed.
  await assertRefused(toCustom(`[${"[],".repeat(300_000)}0]`), 400);
  // Signed, but not something Stripe would send.
  await assertRefused(sendEventTo(app, find("stripe").address, makeSampleRequest({ kind: "stripe", type: "", body: { hello: 1 } }, SECRET)), 400);
  assert.deepEqual(await list(), []);

  await assertRefused(sendEventTo(app, `http://localhost/in/${"a".repeat(32)}`, { headers: json, body: "{}" }), 404);
  await assertRefused(sendEventTo(app, "http://localhost/in/short", { headers: json, body: "{}" }), 404);
  assert.equal((await app.inject({ url: new URL(find("custom").address).pathname })).statusCode, 405);
});

test("a project that used all of its room is told so, and the others go on", async () => {
  const { find, readSource, pay } = await newShop();
  const [source] = await database.db.select().from(schema.sources).where(eq(schema.sources.id, find("custom").id));
  // Large, and quick to make: Postgres keeps them small.
  await database.db.execute(sql`
    insert into events (project_id, source_kind, type, headers, body)
    select ${source?.projectId}, 'custom', 'bulk', '{}', convert_to(repeat('x', ${MAX_PROJECT_BYTES / 10}), 'utf8') from generate_series(1, 10)`);
  const refused = await sendEventTo(app, find("custom").address, { headers: { "content-type": "application/json" }, body: "{}" });
  assert.equal(refused.statusCode, 507);
  assert.equal((await readSource("custom"))?.lastRefusal?.reason, "full");
  await assertRefused(pay(), 507);
  const other = await newShop();
  await assertAccepted(other.pay());
});

test("a custom source can send anything, and GitHub can send a form", async () => {
  const { find, read } = await newShop();
  const xml = await assertAccepted(sendEventTo(app, find("custom").address, { headers: { "content-type": "text/xml" }, body: "<stock left='3'/>" }));
  assert.equal((await read(xml.id)).payload, "<stock left='3'/>");
  assert.equal((await read(xml.id)).type, "event");

  const bytes = Buffer.from([0, 255, 0, 1]);
  const binary = await assertAccepted(sendEventTo(app, find("custom").address, { headers: { "content-type": "application/octet-stream" }, body: bytes }));
  const [row] = await database.db.select().from(schema.events).where(eq(schema.events.id, binary.id));
  assert.ok(row?.body.equals(bytes));
  await read(binary.id);

  const body = `payload=${encodeURIComponent('{"action":"opened","issue":{"number":7,"title":"Basket is empty"}}')}`;
  const { headers } = makeSampleRequest({ kind: "github", type: "issues", body: {} }, SECRET, undefined, body);
  const form = { ...headers, "content-type": "application/x-www-form-urlencoded" };
  const issue = await read((await assertAccepted(sendEventTo(app, find("github").address, { headers: form, body }))).id);
  assert.equal(issue.type, "issues.opened");
  assert.equal(issue.summary, "Issue #7 opened: Basket is empty");
});

test("credentials are never saved, and signatures are never shown", async () => {
  const { find, read, person } = await newShop();
  const { headers, body } = makeSampleRequest(makePaymentEvent(), SECRET);
  const secrets = { authorization: "Bearer private", cookie: "session=private", "x-api-key": "private", "x-forwarded-for": "203.0.113.9" };
  const { id } = await assertAccepted(sendEventTo(app, find("stripe").address, { headers: { ...headers, ...secrets }, body }));

  const [row] = await database.db.select().from(schema.events).where(eq(schema.events.id, id));
  assert.ok(row?.headers["stripe-signature"]);
  assert.ok(!JSON.stringify(row.headers).includes("private"));
  assert.ok(!("x-forwarded-for" in row.headers));

  const shown = await person.get(`events/${id}`);
  assert.ok(!shown.body.includes("v1="));
  assert.ok(!shown.body.includes(SECRET));
  assert.equal((await read(id)).headers["content-type"], "application/json");
});

test("only a few large events are read at the same time, and small ones pass them", async () => {
  const { find } = await newShop();
  const large = JSON.stringify({ type: "stock.counted", items: "x".repeat(2 * 1024 * 1024) });
  const address = new URL(find("custom").address).pathname;
  const origin = await app.listen({ host: "127.0.0.1", port: 0 });
  const post = (body: string) => fetch(origin + address, { method: "POST", headers: { "content-type": "application/json" }, body });

  // Three that stop halfway.
  const stuck = Array.from({ length: 3 }, () => {
    const sending = request(origin + address, { method: "POST", headers: { "content-type": "application/json", "content-length": large.length } });
    sending.on("error", () => {});
    sending.write(large.slice(0, 1_000));
    return sending;
  });
  await Promise.all(stuck.map((sending) => once(sending, "socket")));
  await wait(300);

  let isRead = false;
  const next = post(large).then((response) => {
    isRead = true;
    return response.status;
  });
  assert.equal((await post('{"type":"stock.changed"}')).status, 200);
  await wait(300);
  assert.equal(isRead, false);

  // The line has an end. Whoever is past it is told at once, and small ones still pass.
  const crowd = Array.from({ length: 35 }, () => post(large));
  const turnedAway = await Promise.race(crowd);
  assert.equal(turnedAway.status, 503);
  assert.equal(turnedAway.headers.get("retry-after"), "10");
  assert.equal((await post('{"type":"stock.changed"}')).status, 200);

  // One of them leaves, and its place is free. The others give theirs back too.
  stuck.pop()?.destroy();
  assert.equal(await next, 200);
  for (const sending of stuck) sending.destroy();
  const answers = (await Promise.all(crowd)).map(({ status }) => status);
  assert.equal(answers.filter((status) => status === 200).length, 29);
  const statuses = await Promise.all(Array.from({ length: 10 }, async () => (await post(large)).status));
  assert.deepEqual(new Set(statuses), new Set([200]));
});
