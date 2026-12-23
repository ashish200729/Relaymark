import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createDatabase, recordHeartbeat, schema } from "@relaymark/db";
import { createTestDatabase } from "@relaymark/db/testing";
import { sql } from "drizzle-orm";
import { buildApp } from "../src/app.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
before(async () => {
  database = await createTestDatabase();
});
after(() => database.close());

test("status follows the worker from never started, to running, to stopped", async () => {
  const app = buildApp({ db: database.db });
  const readStatus = async () => (await app.inject("/status")).json<unknown>();

  assert.deepEqual(await readStatus(), { database: "connected", worker: "never started" });

  await recordHeartbeat(database.db);
  assert.deepEqual(await readStatus(), { database: "connected", worker: "running" });

  await database.db
    .update(schema.workerHeartbeats)
    .set({ lastSeenAt: sql`now() - interval '1 minute'` });
  assert.deepEqual(await readStatus(), { database: "connected", worker: "stopped" });
});

test("when Postgres is down, health stays up and status reports it", async () => {
  const unreachable = createDatabase({
    url: "postgres://nobody:secret@127.0.0.1:1/none",
    onConnectionError: () => {},
  });
  const app = buildApp({ db: unreachable.db });

  assert.equal((await app.inject("/health")).statusCode, 200);

  const status = await app.inject("/status");
  assert.equal(status.statusCode, 503);
  assert.deepEqual(status.json(), { database: "unreachable", worker: "unknown" });
  await unreachable.close();
});

test("an unexpected error never shows its details to the caller", async () => {
  const app = buildApp({ db: database.db });
  app.get("/broken", () => {
    throw new Error("password is hunter2");
  });

  const response = await app.inject("/broken");
  assert.equal(response.statusCode, 500);
  assert.ok(!response.body.includes("hunter2"));
});
