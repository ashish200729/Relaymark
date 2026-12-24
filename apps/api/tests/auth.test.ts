import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { createDatabase, schema } from "@relaymark/db";
import { createTestDatabase } from "@relaymark/db/testing";
import { CLIENT_IP_HEADER, WEB_SECRET_HEADER, type ErrorResponse } from "@relaymark/shared";
import { BREACHED_PASSWORD, buildTestApp, WEB_SECRET, WEB_URL } from "./build-test-app.ts";

const PASSWORD = "violet kettle under the stairs";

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

const newEmail = () => `riya-${randomUUID()}@example.com`;

let visitors = 0;
const newVisitor = () => `203.0.113.${++visitors}`;

interface PostOptions {
  body?: object;
  headers?: Record<string, string>;
  from?: string;
}

// Each request comes from a new visitor, unless a test is about the limits.
const post = (path: string, { body = {}, headers = {}, from = newVisitor() }: PostOptions = {}) =>
  app.inject({
    method: "POST",
    url: `/api/auth/${path}`,
    headers: { origin: WEB_URL, [WEB_SECRET_HEADER]: WEB_SECRET, [CLIENT_IP_HEADER]: from, ...headers },
    body,
  });

type Response = Awaited<ReturnType<typeof post>>;

const readCookie = (response: Response) =>
  response.cookies.map(({ name, value }) => `${name}=${encodeURIComponent(value)}`).join("; ");

const getMe = (cookie: string) => app.inject({ url: "/api/me", headers: { cookie } });

async function signUp(email = newEmail()) {
  const response = await post("sign-up/email", { body: { email, password: PASSWORD } });
  assert.equal(response.statusCode, 200, response.body);
  return { email, response, cookie: readCookie(response) };
}

test("someone can sign up, sign out, and sign in again", async () => {
  const { email, cookie } = await signUp();
  assert.deepEqual((await getMe(cookie)).json(), { email, setupStep: "project" });

  assert.equal((await post("sign-out", { headers: { cookie } })).statusCode, 200);
  assert.equal((await getMe(cookie)).statusCode, 401, "the old cookie stops working at once");

  // The email is not case sensitive.
  const again = await post("sign-in/email", { body: { email: email.toUpperCase(), password: PASSWORD } });
  assert.equal(again.statusCode, 200);
  assert.deepEqual((await getMe(readCookie(again))).json(), { email, setupStep: "project" });
});

test("the session cookie is hidden from scripts, and is sent only over HTTPS in production", async () => {
  const { response } = await signUp();
  const [local] = response.cookies;
  assert.equal(local?.httpOnly, true);
  assert.equal(local?.sameSite, "Lax");

  const production = buildTestApp(database.db, "https://relaymark.example");
  const secure = await production.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    headers: { origin: "https://relaymark.example" },
    body: { email: newEmail(), password: PASSWORD },
  });
  assert.equal(secure.statusCode, 200, secure.body);
  assert.equal(secure.cookies[0]?.secure, true);
  await production.close();
});

test("a changed or missing cookie signs nobody in", async () => {
  const { cookie } = await signUp();
  assert.equal((await getMe("")).statusCode, 401);
  assert.equal((await getMe(cookie.replace(/=./, "=_"))).statusCode, 401);
});

test("passwords are stored as hashes", async () => {
  await signUp();
  const [account] = await database.db.select().from(schema.accounts);
  assert.ok(account?.password);
  assert.ok(!account.password.includes(PASSWORD));
});

test("a wrong password and an unknown email get the same answer", async () => {
  const { email } = await signUp();
  const wrongPassword = await post("sign-in/email", { body: { email, password: "not the right password" } });
  const unknownEmail = await post("sign-in/email", { body: { email: newEmail(), password: PASSWORD } });

  assert.equal(wrongPassword.statusCode, 401);
  assert.equal(unknownEmail.statusCode, 401);
  assert.equal(wrongPassword.body, unknownEmail.body);
  assert.equal(wrongPassword.json<ErrorResponse>().error.code, "wrong-credentials");
});

test("sign up refuses short, leaked and already used details", async () => {
  const { email } = await signUp();
  const refuse = async (body: object, statusCode: number, code: string) => {
    const response = await post("sign-up/email", { body });
    assert.equal(response.statusCode, statusCode);
    assert.equal(response.json<ErrorResponse>().error.code, code);
    assert.equal(response.cookies.length, 0);
  };

  await refuse({ email: newEmail(), password: "fourteen chars" }, 400, "invalid-request");
  await refuse({ email: newEmail(), password: BREACHED_PASSWORD }, 422, "leaked-password");
  await refuse({ email: email.toUpperCase(), password: PASSWORD }, 409, "email-taken");
});

test("details that are not an email and a password are refused", async () => {
  assert.equal((await post("sign-in/email", { body: { email: ["a"], password: {} } })).statusCode, 400);
  assert.equal((await post("sign-up/email", { body: { email: "riya", password: PASSWORD } })).statusCode, 400);
  assert.equal((await post("sign-up/email")).statusCode, 400);
  assert.equal((await post("sign-up/email", { body: { email: "x".repeat(5_000), password: "" } })).statusCode, 413);
});

test("another website cannot sign someone in or out", async () => {
  const { email, cookie } = await signUp();
  const headers = { origin: "https://evil.example" };

  const signIn = await post("sign-in/email", { body: { email, password: PASSWORD }, headers });
  assert.equal(signIn.statusCode, 403);
  assert.equal(signIn.json<ErrorResponse>().error.code, "forbidden");

  assert.equal((await post("sign-out", { headers: { ...headers, cookie } })).statusCode, 403);
  assert.equal((await getMe(cookie)).statusCode, 200);
});

test("one visitor gets three tries, and cannot get more by inventing addresses", async () => {
  const body = { email: newEmail(), password: PASSWORD };
  const tryFrom = async (from: string, headers = {}) =>
    (await post("sign-in/email", { body: { ...body, email: newEmail() }, from, headers })).statusCode;

  const visitor = newVisitor();
  const statuses = await Promise.all(Array.from({ length: 5 }, () => tryFrom(visitor)));
  assert.deepEqual(statuses.sort(), [401, 401, 401, 429, 429]);

  const forged = { [WEB_SECRET_HEADER]: "a guess", "x-forwarded-for": newVisitor() };
  const forgedStatuses = [];
  for (let i = 0; i < 4; i++) forgedStatuses.push(await tryFrom(newVisitor(), forged));
  assert.deepEqual(forgedStatuses, [401, 401, 401, 429]);
});

test("too many tries from one address do not lock the owner out, too many from everywhere do", async () => {
  const { email } = await signUp();
  const stranger = newVisitor();
  const signIn = (from: string) => post("sign-in/email", { body: { email, password: PASSWORD }, from });
  const tried = (key: string, count: number) =>
    database.db
      .insert(schema.rateLimits)
      .values({ key, count, resetsAt: new Date(Date.now() + 15 * 60_000) })
      .onConflictDoUpdate({ target: schema.rateLimits.key, set: { count } });

  await tried(`sign-in:${email}:${stranger}`, 20);
  const blocked = await signIn(stranger);
  assert.equal(blocked.statusCode, 429);
  assert.ok(Number(blocked.headers["retry-after"]) > 800);
  assert.equal((await signIn(newVisitor())).statusCode, 200);

  await tried(`sign-in:${email}`, 200);
  assert.equal((await signIn(newVisitor())).statusCode, 429);
});

test("one address can make only so many accounts in an hour", async () => {
  const from = newVisitor();
  const statuses = [];
  for (let i = 0; i < 21; i++) statuses.push((await post("sign-up/email", { body: { name: "", email: newEmail(), password: PASSWORD }, from })).statusCode);
  assert.deepEqual([statuses.filter((status) => status === 200).length, statuses.at(-1)], [20, 429]);
});

test("Better Auth's other endpoints are closed", async () => {
  const { cookie } = await signUp();
  for (const url of ["/api/auth/get-session", "/api/auth/list-sessions", "/api/auth/ok"]) {
    assert.equal((await app.inject({ url, headers: { cookie } })).statusCode, 404);
  }
  assert.equal((await post("update-user", { headers: { cookie }, body: { name: "x" } })).statusCode, 404);
});

test("when Postgres is down, signing in fails without details", async () => {
  const unreachable = createDatabase({
    url: "postgres://nobody:hunter2@127.0.0.1:1/none",
    onConnectionError: () => {},
  });
  const broken = buildTestApp(unreachable.db);
  const signIn = await broken.inject({
    method: "POST",
    url: "/api/auth/sign-in/email",
    headers: { origin: WEB_URL },
    body: { email: newEmail(), password: PASSWORD },
  });
  const me = await broken.inject({ url: "/api/me", headers: { cookie: (await signUp()).cookie } });

  for (const { statusCode, body } of [signIn, me]) {
    assert.equal(statusCode, 500);
    assert.ok(!/select|insert|hunter2/.test(body), body);
  }
  await broken.close();
  await unreachable.close();
});
