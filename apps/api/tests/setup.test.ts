import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { createTestDatabase } from "@relaymark/db/testing";
import type { ErrorResponse, Setup, User } from "@relaymark/shared";
import { createSecretBox } from "../src/services/secret-box.ts";
import { buildTestApp, WEB_URL } from "./build-test-app.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let app: ReturnType<typeof buildTestApp>;
before(async () => {
  database = await createTestDatabase();
  app = buildTestApp(database.db);
});
after(() => database.close());

let visitors = 0;

// Someone who has just signed up, and the requests they can make.
async function newPerson() {
  const signUp = await app.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    headers: { origin: WEB_URL },
    remoteAddress: `203.0.113.${++visitors}`,
    body: { email: `riya-${randomUUID()}@example.com`, password: "violet kettle under the stairs" },
  });
  assert.equal(signUp.statusCode, 200, signUp.body);
  const cookie = signUp.cookies.map(({ name, value }) => `${name}=${encodeURIComponent(value)}`).join("; ");

  const send = (method: "PUT" | "PATCH" | "POST", path: string, body: object = {}, headers = {}) =>
    app.inject({ method, url: `/api/setup/${path}`, headers: { origin: WEB_URL, cookie, ...headers }, body });
  const save = async (method: "PUT" | "PATCH" | "POST", path: string, body?: object) => {
    const response = await send(method, path, body);
    assert.equal(response.statusCode, 200, response.body);
    return response.json<Setup>();
  };
  const read = async () => (await app.inject({ url: "/api/setup", headers: { cookie } })).json<Setup>();
  const readStep = async () => (await app.inject({ url: "/api/me", headers: { cookie } })).json<User>().setupStep;
  return { send, save, read, readStep };
}

type Person = Awaited<ReturnType<typeof newPerson>>;

async function findSource(person: Person, kind: string) {
  const source = (await person.read()).sources.find((each) => each.kind === kind);
  assert.ok(source);
  return source;
}

const assertRefused = async (response: ReturnType<Person["send"]>, statusCode: number) => {
  const { statusCode: actual, body } = await response;
  assert.equal(actual, statusCode, body);
  assert.ok((JSON.parse(body) as ErrorResponse).error.message);
};

test("setup goes from nothing to done, and remembers where someone stopped", async () => {
  const person = await newPerson();
  assert.deepEqual(await person.read(), { project: null, sources: [], app: null });
  assert.equal(await person.readStep(), "project");

  await person.save("PUT", "project", { name: "  Juniper Goods  " });
  assert.equal(await person.readStep(), "sources");

  await person.save("PATCH", "sources", { add: ["custom", "stripe"], remove: [] });
  assert.equal(await person.readStep(), "connect");

  await person.save("PUT", "app", { name: "Shop app", url: "https://shop.example.com/webhooks" });
  assert.equal(await person.readStep(), "done");

  const { project, sources, app: saved } = await person.read();
  assert.deepEqual(project, { name: "Juniper Goods" });
  assert.deepEqual(sources.map(({ kind }) => kind), ["stripe", "custom"]);
  assert.deepEqual(saved, { name: "Shop app", url: "https://shop.example.com/webhooks" });
});

test("steps cannot be done out of order", async () => {
  const person = await newPerson();
  await assertRefused(person.send("PATCH", "sources", { add: ["stripe"], remove: [] }), 404);
  await assertRefused(person.send("PUT", "app", { name: "Shop app", url: null }), 404);
});

test("saving twice at the same moment adds nothing twice", async () => {
  const person = await newPerson();
  await Promise.all([1, 2, 3].map(() => person.save("PUT", "project", { name: "Juniper Goods" })));
  await Promise.all([1, 2, 3].map(() => person.save("PATCH", "sources", { add: ["stripe", "github"], remove: [] })));
  await Promise.all([1, 2, 3].map(() => person.save("PUT", "app", { name: "Test app", url: null })));

  assert.equal((await person.read()).sources.length, 2);
  const { rowCount } = await database.db.execute("select 1 from apps where name = 'Test app'");
  assert.equal(rowCount, 1);
});

test("changing the choice keeps the addresses of the sources that stay", async () => {
  const person = await newPerson();
  await person.save("PUT", "project", { name: "Juniper Goods" });
  await person.save("PATCH", "sources", { add: ["stripe", "github"], remove: [] });
  const before = await findSource(person, "stripe");

  const { sources } = await person.save("PATCH", "sources", { add: ["stripe", "shopify"], remove: ["github"] });
  assert.deepEqual(sources.map(({ kind }) => kind), ["stripe", "shopify"]);
  assert.equal(sources[0]?.address, before.address);
  assert.notEqual(sources[1]?.address, before.address);
});

test("a tab that was opened earlier cannot remove a source it never showed", async () => {
  const person = await newPerson();
  await person.save("PUT", "project", { name: "Juniper Goods" });
  await person.save("PATCH", "sources", { add: ["stripe"], remove: [] });
  const { address } = await findSource(person, "stripe");

  await person.save("PATCH", "sources", { add: ["github"], remove: [] });
  assert.equal((await findSource(person, "stripe")).address, address);
});

test("a source is connected only after its secret is saved and checked", async () => {
  const person = await newPerson();
  await person.save("PUT", "project", { name: "Juniper Goods" });
  await person.save("PATCH", "sources", { add: ["stripe", "custom"], remove: [] });
  const stripe = await findSource(person, "stripe");
  const custom = await findSource(person, "custom");

  await assertRefused(person.send("POST", `sources/${stripe.id}/check`), 400);
  await assertRefused(person.send("PUT", `sources/${stripe.id}/secret`, { secret: "an API key by mistake" }), 400);
  await assertRefused(person.send("PUT", `sources/${custom.id}/secret`, { secret: "whsec_made_up" }), 400);

  await person.save("PUT", `sources/${stripe.id}/secret`, { secret: " whsec_made_up " });
  await person.save("POST", `sources/${stripe.id}/check`);
  await person.save("POST", `sources/${custom.id}/check`);
  assert.ok((await person.read()).sources.every(({ isConnected }) => isConnected));

  await person.save("PUT", `sources/${stripe.id}/secret`, { secret: "whsec_another" });
  assert.equal((await findSource(person, "stripe")).isConnected, false, "a new secret has to be checked again");
});

test("a custom source can be named, and the others cannot", async () => {
  const person = await newPerson();
  await person.save("PUT", "project", { name: "Juniper Goods" });
  await person.save("PATCH", "sources", { add: ["stripe", "custom"], remove: [] });
  const stripe = await findSource(person, "stripe");
  const custom = await findSource(person, "custom");

  await person.save("PUT", `sources/${custom.id}/name`, { name: " Warehouse scanner " });
  assert.equal((await findSource(person, "custom")).name, "Warehouse scanner");
  await assertRefused(person.send("PUT", `sources/${custom.id}/name`, { name: "" }), 400);
  await assertRefused(person.send("PUT", `sources/${stripe.id}/name`, { name: "Payments" }), 400);
});

test("a signing secret is encrypted, and never sent back", async () => {
  const person = await newPerson();
  await person.save("PUT", "project", { name: "Juniper Goods" });
  await person.save("PATCH", "sources", { add: ["stripe"], remove: [] });
  const { id } = await findSource(person, "stripe");
  const answer = await person.send("PUT", `sources/${id}/secret`, { secret: "whsec_made_up" });
  assert.ok(!answer.body.includes("whsec"));

  const { rows } = await database.db.execute<{ secret: string }>(`select secret from sources where id = '${id}'`);
  assert.ok(rows[0]);
  assert.ok(!Buffer.from(rows[0].secret, "base64url").includes("whsec"));

  const box = createSecretBox("only-the-tests-use-this-secrets-key");
  assert.equal(box.open(rows[0].secret, id), "whsec_made_up");
  assert.throws(() => box.open(rows[0]?.secret ?? "", randomUUID()), "it opens only for the source it belongs to");
  assert.throws(() => createSecretBox("another key").open(rows[0]?.secret ?? "", id));
});

test("nobody can see or change someone else's project", async () => {
  const riya = await newPerson();
  const other = await newPerson();
  await riya.save("PUT", "project", { name: "Juniper Goods" });
  await riya.save("PATCH", "sources", { add: ["stripe"], remove: [] });
  const { id } = await findSource(riya, "stripe");

  await other.save("PUT", "project", { name: "Not Riya’s" });
  assert.deepEqual((await other.read()).sources, []);
  await assertRefused(other.send("PUT", `sources/${id}/secret`, { secret: "whsec_theirs" }), 404);
  await assertRefused(other.send("PUT", `sources/${id}/name`, { name: "Theirs" }), 404);
  await assertRefused(other.send("POST", `sources/${id}/check`), 404);
  assert.equal((await findSource(riya, "stripe")).hasSecret, false);
});

test("setup needs a signed-in person on our own site", async () => {
  const person = await newPerson();
  assert.equal((await app.inject("/api/setup")).statusCode, 401);
  await assertRefused(person.send("PUT", "project", { name: "Juniper Goods" }, { cookie: "" }), 401);
  await assertRefused(person.send("PUT", "project", { name: "Hijacked" }, { origin: "https://evil.example" }), 403);
  assert.equal((await person.read()).project, null);
});

test("details that cannot work are refused", async () => {
  const person = await newPerson();
  for (const name of ["", "   ", "x".repeat(61), "a\u0000b", 7]) {
    await assertRefused(person.send("PUT", "project", { name }), 400);
  }
  await person.save("PUT", "project", { name: "Juniper Goods" });
  for (const add of [["paypal"], "stripe", undefined]) {
    await assertRefused(person.send("PATCH", "sources", { add, remove: [] }), 400);
  }
  await assertRefused(person.send("POST", "sources/not-an-id/check"), 400);

  const urls = [
    "",
    "shop.example.com",
    "http://shop.example.com",
    "javascript:alert(1)",
    "https://riya:secret@shop.example.com",
    "https://localhost/webhooks",
    "https://localhost./webhooks",
    "https://postgres.internal",
    "https://127.0.0.1",
    "https://0x7f000001",
    "https://169.254.169.254/latest/meta-data",
    "https://[::1]",
  ];
  for (const url of urls) await assertRefused(person.send("PUT", "app", { name: "Shop app", url }), 400);
  assert.equal((await person.read()).app, null);

  // Allowed, but saved in a form that is safe to store and send to.
  const { app: saved } = await person.save("PUT", "app", { name: "Shop app", url: "https://shop.example.com/\u0000x\n" });
  assert.equal(saved?.url, "https://shop.example.com/%00x");
});
