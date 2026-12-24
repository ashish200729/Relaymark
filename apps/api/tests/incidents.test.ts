import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { createQueue, finishAttempt, schema, startAttempt, type Queue } from "@relaymark/db";
import { createTestDatabase } from "@relaymark/db/testing";
import {
  INCIDENTS_PER_PAGE,
  nameIncident,
  type AttemptResult,
  type EventPage,
  type Incident,
  type IncidentDetails,
  type IncidentPage,
  type Overview,
} from "@relaymark/shared";
import { and, eq, inArray, sql } from "drizzle-orm";
import { buildTestApp } from "./build-test-app.ts";
import { assertRefused, createPerson } from "./person.ts";
import { assertAccepted, sendEventTo } from "./send-event-to.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let app: ReturnType<typeof buildTestApp>;
let queue: Queue;
before(async () => {
  database = await createTestDatabase();
  app = buildTestApp(database.db);
  queue = createQueue(database.db, (error) => console.error(error));
});
after(async () => {
  await app.close();
  await queue.close();
  await database.close();
});

const answer = (status: number, body = ""): AttemptResult => ({ kind: "response", status, body });
const ok = answer(200);
const down = answer(503, "down");
const offline: AttemptResult = { kind: "no-response", reason: "It refused the connection" };

// Events arrive the real way. The test plays the worker, so it decides what each
// destination answers and when.
async function newShop() {
  const { db } = database;
  const person = await createPerson(app);
  await person.finishSetup(["custom"]);
  const { sources, destinations } = await person.readConnections();
  const [custom] = sources;
  const [shop] = destinations;
  assert.ok(custom && shop);
  const shopId = shop.id;

  const send = async (body: object = { type: "stock.changed" }) =>
    (await assertAccepted(sendEventTo(app, custom.address, { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }))).id;
  const sendMany = (amount: number) => Promise.all(Array.from({ length: amount }, () => send()));
  const readDelivery = async (eventId: string, destinationId = shopId) => {
    const isWanted = and(eq(schema.deliveries.eventId, eventId), eq(schema.deliveries.appId, destinationId));
    const [delivery] = await db.select().from(schema.deliveries).where(isWanted);
    assert.ok(delivery);
    return delivery;
  };
  async function attempt(eventId: string, result: AttemptResult, destinationId = shopId) {
    const delivery = await readDelivery(eventId, destinationId);
    const job = { id: delivery.jobId ?? "", deliveryId: delivery.id };
    const started = await startAttempt(db, queue, job);
    assert.ok(started);
    return finishAttempt(db, queue, job, started.number, { durationMs: 5, result });
  }
  // The next failure is the last one.
  async function useUpTime(eventIds: string[]) {
    await db
      .update(schema.deliveries)
      .set({ firstAttemptAt: sql`now() - interval '9 days'` })
      .where(inArray(schema.deliveries.eventId, eventIds));
  }
  async function giveUp(eventIds: string[], result = down) {
    await useUpTime(eventIds);
    for (const id of eventIds) assert.equal((await attempt(id, result))?.state, "failed");
  }
  // What sending them again changes.
  async function sendAgain(eventIds: string[]) {
    const [project] = await db.select({ id: schema.events.projectId }).from(schema.events).where(eq(schema.events.id, eventIds[0] ?? ""));
    const [replay] = await db.insert(schema.replays).values({ projectId: project?.id ?? "", total: eventIds.length }).returning();
    await db
      .update(schema.deliveries)
      .set({
        state: "pending",
        jobId: sql`gen_random_uuid()`,
        replayId: replay?.id,
        earlierAttempts: sql`${schema.deliveries.attempts}`,
        firstAttemptAt: null,
        finishedAt: null,
      })
      .where(inArray(schema.deliveries.eventId, eventIds));
  }
  const list = (query = "") => person.load<IncidentPage>(`incidents${query}`);
  const read = (id: string) => person.load<IncidentDetails>(`incidents/${id}`);
  async function readOnly(): Promise<IncidentDetails> {
    const { incidents } = await list();
    assert.equal(incidents.length, 1);
    return read(incidents[0]?.id ?? "");
  }
  return { person, custom, shop, send, sendMany, attempt, giveUp, sendAgain, list, read, readOnly };
}

const getNumbers = ({ affected, recoveredAutomatically, recoveredManually, waiting, needsYou }: Incident) => ({
  affected,
  automatically: recoveredAutomatically,
  manually: recoveredManually,
  waiting,
  needsYou,
});
const getKinds = ({ steps }: IncidentDetails) => steps.map(({ kind }) => kind);

test("an outage is told from the first failure until everything has arrived", async () => {
  const { shop, sendMany, attempt, giveUp, sendAgain, list, readOnly } = await newShop();
  assert.deepEqual(await list(), { incidents: [], hasMore: false, total: 0, open: 0, needsYou: 0 });

  const events = await sendMany(6);
  const [first = "", second = "", third = "", ...rest] = events;
  const [other = ""] = await sendMany(1);
  await attempt(other, ok);
  for (const id of events) await attempt(id, down);

  const active = await readOnly();
  assert.equal(active.status, "active");
  assert.equal(active.destinationId, shop.id);
  assert.equal(active.acceptedAt, null);
  assert.deepEqual(getNumbers(active), { affected: 6, automatically: 0, manually: 0, waiting: 6, needsYou: 0 }, "the one that arrived at once is not in it");
  assert.deepEqual(getKinds(active), ["started"]);

  // Three are given up. One of the others arrives.
  await giveUp([first, second, third]);
  await attempt(rest[0] ?? "", ok);
  const recovering = await readOnly();
  assert.equal(recovering.status, "recovering");
  assert.ok(recovering.acceptedAt);
  assert.deepEqual(getNumbers(recovering), { affected: 6, automatically: 1, manually: 0, waiting: 2, needsYou: 3 });
  assert.deepEqual(getKinds(recovering), ["started", "gave-up", "accepted"]);
  const { needsYou, open, total } = await list();
  assert.deepEqual({ needsYou, open, total }, { needsYou: 3, open: 1, total: 1 });

  // The rest arrive by themselves. What was given up keeps it open.
  for (const id of rest.slice(1)) await attempt(id, ok);
  assert.deepEqual(getNumbers(await readOnly()), { affected: 6, automatically: 3, manually: 0, waiting: 0, needsYou: 3 });
  assert.equal((await readOnly()).status, "recovering");

  // Sent again, and not there yet: neither recovered nor given up.
  await sendAgain([first, second, third]);
  assert.deepEqual(getNumbers(await readOnly()), { affected: 6, automatically: 3, manually: 0, waiting: 3, needsYou: 0 });
  for (const id of [first, second, third]) await attempt(id, ok);
  const resolved = await readOnly();
  assert.equal(resolved.status, "resolved");
  assert.ok(resolved.resolvedAt);
  assert.deepEqual(getNumbers(resolved), { affected: 6, automatically: 3, manually: 3, waiting: 0, needsYou: 0 });
  assert.deepEqual(getKinds(resolved), ["started", "accepted", "replayed", "resolved"]);
  assert.deepEqual(resolved.steps.flatMap((step) => (step.kind === "replayed" ? [step.deliveries] : [])), [3]);
  const after = await list();
  assert.deepEqual([after.needsYou, after.open, after.total], [0, 0, 1]);
});

test("that a destination worked again for a while is still told after it fails again", async () => {
  const { sendMany, attempt, readOnly } = await newShop();
  const [waiting = "", fine = "", last = ""] = await sendMany(3);
  await attempt(waiting, down);
  await database.db
    .update(schema.deliveries)
    .set({ nextAttemptAt: sql`now() + interval '2 hours'` })
    .where(eq(schema.deliveries.eventId, waiting));
  await attempt(fine, ok);
  const [, accepted] = (await readOnly()).steps;
  assert.equal(accepted?.kind, "accepted");

  await attempt(last, down);
  const incident = await readOnly();
  assert.deepEqual([incident.status, incident.acceptedAt], ["active", null]);
  assert.deepEqual(incident.steps.slice(1), [accepted]);
});

test("an incident says when the next try is, and until when nobody has to do anything", async () => {
  const { person, shop, sendMany, attempt, giveUp, list, readOnly } = await newShop();
  const { db } = database;
  const [first = "", second = "", third = ""] = await sendMany(3);
  for (const id of [first, second, third]) await attempt(id, down);
  const plan = (eventId: string, firstAttemptAt: string, nextAttemptAt: string) =>
    db.update(schema.deliveries).set({ firstAttemptAt: new Date(firstAttemptAt), nextAttemptAt: new Date(nextAttemptAt) }).where(eq(schema.deliveries.eventId, eventId));
  await plan(first, "2026-12-20T08:00:00.000Z", "2026-12-20T12:00:00.000Z");
  await plan(second, "2026-12-20T09:00:00.000Z", "2026-12-20T11:00:00.000Z");

  // The first of each, whichever event it belongs to. The destination is set to one day.
  const { nextAttemptAt, triesUntil } = await readOnly();
  assert.deepEqual([nextAttemptAt, triesUntil], ["2026-12-20T11:00:00.000Z", "2026-12-21T08:00:00.000Z"]);
  assert.equal((await list()).incidents[0]?.nextAttemptAt, nextAttemptAt);
  const { items } = (await person.load<Overview>("overview")).incidents;
  assert.deepEqual([items[0]?.nextAttemptAt, items[0]?.triesUntil], [nextAttemptAt, triesUntil]);
  assert.deepEqual(items[0]?.reason, { result: down, deliveries: 3 });

  await person.change("PATCH", `destinations/${shop.id}`, { isEnabled: false });
  assert.equal((await readOnly()).nextAttemptAt, null, "nothing is sent to it now");
  await person.change("PATCH", `destinations/${shop.id}`, { isEnabled: true });

  await giveUp([first, second, third]);
  const over = await readOnly();
  assert.deepEqual([over.nextAttemptAt, over.triesUntil], [null, null], "nothing more is planned");
});

test("the recovery line starts at the first failure, never goes down, and ends at the numbers of the incident", async () => {
  const { sendMany, attempt, readOnly } = await newShop();
  const events = await sendMany(9);
  for (const id of events) await attempt(id, down);
  for (const id of events.slice(0, 5)) await attempt(id, ok);

  const { progress, startedAt, affected } = await readOnly();
  assert.ok(progress.length > 1 && progress.length <= 60, `${progress.length} points`);
  assert.equal(progress[0]?.at, startedAt);
  assert.ok((progress[0]?.affected ?? 0) >= 1);
  assert.deepEqual([progress.at(-1)?.affected, progress.at(-1)?.recovered], [affected, 5]);
  for (const [index, point] of progress.entries()) {
    const last = progress[index - 1];
    assert.ok(point.recovered <= point.affected);
    if (last) assert.ok(point.at > last.at && point.affected >= last.affected && point.recovered >= last.recovered);
  }

  for (const id of events.slice(5)) await attempt(id, ok);
  const { progress: done, resolvedAt } = await readOnly();
  assert.deepEqual([done.at(-1)?.at, done.at(-1)?.affected, done.at(-1)?.recovered], [resolvedAt, 9, 9]);
});

test("the reasons count each event once, and the most common one names the incident", async () => {
  const { sendMany, attempt, list, readOnly } = await newShop();
  const [first = "", second = "", third = ""] = await sendMany(3);
  await attempt(first, offline);
  await attempt(first, offline);
  await attempt(first, answer(500, "first body"));
  await attempt(second, answer(500, "second body"));
  await attempt(third, answer(500, "third body"));

  const incident = await readOnly();
  assert.deepEqual(incident.reasons, [
    { result: answer(500, "third body"), deliveries: 3 },
    { result: offline, deliveries: 1 },
  ]);
  assert.deepEqual(incident.reason, incident.reasons[0]);
  assert.equal(nameIncident(incident), "Shop app answered 500");
  assert.deepEqual((await list()).incidents[0]?.reason, incident.reason);
  assert.equal(nameIncident({ destination: "Emails", reason: { result: offline } }), "Emails did not answer");
  assert.equal(nameIncident({ destination: "Emails", reason: null }), "Emails missed events");
});

test("it says which event was the first, and how many customers were affected", async () => {
  const { send, attempt, readOnly } = await newShop();
  const { db } = database;
  const maya = await send();
  const again = await send();
  const jonas = await send();
  const nobody = await send();
  const describe = (id: string, summary: string, customer: string) =>
    db.update(schema.events).set({ summary, customer }).where(eq(schema.events.id, id));
  await describe(maya, "Maya paid $84.00", "maya@example.com");
  await describe(again, "Maya paid $12.00", "maya@example.com");
  await describe(jonas, "Jonas paid $12.50", "jonas@example.com");
  for (const id of [maya, again, jonas, nobody]) await attempt(id, down);

  const { customers, steps, isSimulated } = await readOnly();
  assert.equal(customers, 2);
  assert.equal(isSimulated, false);
  const [started] = steps;
  assert.equal(started?.kind === "started" && started.event, "Maya paid $84.00");
  // One real event is enough: it is not a simulation.
  await db.update(schema.events).set({ isSimulated: true }).where(inArray(schema.events.id, [maya, again, jonas]));
  assert.equal((await readOnly()).isSimulated, false);
  await db.update(schema.events).set({ isSimulated: true }).where(eq(schema.events.id, nobody));
  assert.equal((await readOnly()).isSimulated, true);
});

test("deleting the destination closes an incident, which is not a recovery", async () => {
  const { person, shop, sendMany, attempt, giveUp, list, readOnly } = await newShop();
  const [arrived = "", failed = "", trying = ""] = await sendMany(3);
  for (const id of [arrived, failed, trying]) await attempt(id, down);
  await attempt(arrived, ok);
  await giveUp([failed]);
  await person.change("DELETE", `destinations/${shop.id}`);

  const closed = await readOnly();
  assert.equal(closed.status, "closed");
  assert.equal(closed.destinationId, null);
  assert.equal(closed.destination, "Shop app", "it keeps the name it had");
  assert.deepEqual(getNumbers(closed), { affected: 3, automatically: 1, manually: 0, waiting: 0, needsYou: 0 }, "nothing more will happen");
  assert.deepEqual(closed.steps.at(-1), { kind: "closed", at: null });
  assert.equal(closed.progress.at(-1)?.recovered, 1);
  const { open, needsYou } = await list();
  assert.deepEqual([open, needsYou], [0, 0]);
});

test("one destination that fails does not change what the other got", async () => {
  const { person, custom, shop, send, attempt, giveUp, list } = await newShop();
  const { id: emails } = await person.change<{ id: string }>("POST", "destinations", { name: "Emails", url: null, sourceIds: [custom.id] });
  const [first, second] = [await send(), await send()];
  for (const id of [first, second]) {
    await attempt(id, down, shop.id);
    await attempt(id, offline, emails);
  }
  await attempt(first, ok, shop.id);
  await giveUp([second], down);

  const { incidents } = await list();
  const byName = (name: string) => incidents.find(({ destination }) => destination === name);
  assert.deepEqual(getNumbers(byName("Shop app")!), { affected: 2, automatically: 1, manually: 0, waiting: 0, needsYou: 1 });
  assert.deepEqual(getNumbers(byName("Emails")!), { affected: 2, automatically: 0, manually: 0, waiting: 2, needsYou: 0 });

  // The events of an incident are counted by how they did there, not elsewhere.
  const events = await person.load<EventPage>(`events?incident=${byName("Shop app")?.id}&status=delivered`);
  assert.deepEqual(events.events.map(({ id }) => id), [first]);
  assert.deepEqual(events.counts, { "needs-you": 1, waiting: 0, delivered: 1, "not-sent": 0 });
});

test("incidents come a page at a time, the open ones first, without gaps or repeats", async () => {
  const { person, shop, list } = await newShop();
  const { db } = database;
  const [found] = await db.select({ projectId: schema.apps.projectId }).from(schema.apps).where(eq(schema.apps.id, shop.id));
  assert.ok(found);
  const total = INCIDENTS_PER_PAGE + 4;
  const saved = await db
    .insert(schema.incidents)
    .values(
      Array.from({ length: total }, (_, index) => {
        const startedAt = new Date(Date.UTC(2026, 11, 1, 0, index));
        // The oldest and one in the middle are still open.
        const isOpen = index === 0 || index === 9;
        return { ...found, appId: shop.id, appName: "Shop app", startedAt, lastFailedAt: startedAt, resolvedAt: isOpen ? null : startedAt };
      }),
    )
    .returning();
  const ids = saved.map(({ id }) => id);
  const expected = [ids[9], ids[0], ...ids.filter((_, index) => index !== 0 && index !== 9).toReversed()];

  const first = await list();
  assert.deepEqual([first.incidents.length, first.hasMore, first.total, first.open], [INCIDENTS_PER_PAGE, true, total, 2]);
  const second = await list(`?before=${first.incidents.at(-1)?.id}`);
  assert.equal(second.hasMore, false);
  assert.deepEqual([...first.incidents, ...second.incidents].map(({ id }) => id), expected);
  await assertRefused(person.get("incidents?before=1"), 400);
});

test("nobody can see the incidents of someone else", async () => {
  const [mine, theirs] = [await newShop(), await newShop()];
  const [event = ""] = await theirs.sendMany(1);
  await theirs.attempt(event, down);
  const [own = ""] = await mine.sendMany(1);
  await mine.attempt(own, down);
  const { id } = await theirs.readOnly();

  assert.equal((await mine.list()).total, 1);
  assert.deepEqual((await mine.list(`?before=${id}`)).incidents, []);
  assert.deepEqual((await mine.person.load<EventPage>(`events?incident=${id}`)).events, []);
  const [foreign, missing] = [await mine.person.get(`incidents/${id}`), await mine.person.get(`incidents/${randomUUID()}`)];
  assert.equal(foreign.statusCode, 404);
  assert.deepEqual(foreign.json(), missing.json());
  await assertRefused(mine.person.get("incidents/not-an-id"), 400);
  for (const path of ["/api/incidents", `/api/incidents/${id}`]) await assertRefused(app.inject({ url: path }), 401);
});
