import assert from "node:assert/strict";
import { test } from "node:test";
import { repeat } from "../src/lib/repeat.ts";

test("keeps running after a run fails", async () => {
  const shutdown = new AbortController();
  const errors: unknown[] = [];
  let runs = 0;

  await repeat(
    () => {
      runs += 1;
      if (runs === 1) return Promise.reject(new Error("database is down"));
      shutdown.abort();
      return Promise.resolve();
    },
    { intervalMs: 1, signal: shutdown.signal, onError: (error) => errors.push(error) },
  );

  assert.equal(runs, 2);
  assert.equal(errors.length, 1);
});

test("on shutdown, finishes the current run and skips the wait", async () => {
  const shutdown = new AbortController();
  let finished = false;

  await repeat(
    async () => {
      shutdown.abort();
      await new Promise((resolve) => setTimeout(resolve, 20));
      finished = true;
    },
    { intervalMs: 60_000, signal: shutdown.signal, onError: () => assert.fail() },
  );

  assert.ok(finished);
});
