import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createTestDatabase } from "@relaymark/db/testing";
import { describeError, type ErrorResponse } from "@relaymark/shared";
import { RequestError } from "../src/lib/request-error.ts";
import { buildTestApp } from "./build-test-app.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
before(async () => {
  database = await createTestDatabase();
});
after(() => database.close());

test("every kind of failure is answered in the same shape", async (context) => {
  const app = buildTestApp(database.db);
  context.after(() => app.close());
  app.get("/refused", () => {
    throw new RequestError("forbidden", "Not yours.");
  });
  app.get("/broken", () => {
    throw new Error("password is hunter2");
  });
  const signIn = (contentType: string, payload: string) =>
    app.inject({ method: "POST", url: "/api/auth/sign-in/email", headers: { "content-type": contentType }, payload });

  const failures = [
    { response: await app.inject("/nowhere"), statusCode: 404, code: "not-found" },
    { response: await app.inject("/refused"), statusCode: 403, code: "forbidden" },
    { response: await app.inject("/api/me"), statusCode: 401, code: "not-signed-in" },
    { response: await signIn("application/json", "{oops"), statusCode: 400, code: "invalid-request" },
    { response: await signIn("application/json", JSON.stringify("x".repeat(5_000))), statusCode: 413, code: "invalid-request" },
    { response: await signIn("application/xml", "<a/>"), statusCode: 415, code: "invalid-request" },
    { response: await app.inject("/broken"), statusCode: 500, code: "server-error" },
  ];
  for (const { response, statusCode, code } of failures) {
    assert.equal(response.statusCode, statusCode);
    const { error, ...rest } = response.json<ErrorResponse>();
    assert.equal(error.code, code);
    assert.ok(error.message);
    assert.deepEqual(rest, {});
    assert.ok(!response.body.includes("hunter2"), "the details stay in the log");
  }
});

test("a refusal that will pass says when to try again", async (context) => {
  const app = buildTestApp(database.db);
  context.after(() => app.close());
  app.get("/busy", () => {
    throw new RequestError("too-many-tries", "Slow down.", { retryAfterSeconds: 30 });
  });

  const response = await app.inject("/busy");
  assert.equal(response.statusCode, 429);
  assert.equal(response.headers["retry-after"], "30");
  assert.equal(response.json<ErrorResponse>().error.retryAfterSeconds, 30);
});

test("a failed query is logged without the values it was given", () => {
  const cause = new Error("relation does not exist");
  const error = new Error("Failed query: insert into accounts, params: hunter2", { cause });
  assert.ok(!JSON.stringify(describeError(error)).includes("hunter2"));
  assert.equal(describeError(error).message, cause.message);
});
