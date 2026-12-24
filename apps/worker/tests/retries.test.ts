import assert from "node:assert/strict";
import { test } from "node:test";
import { getNextAttempt, type Failure } from "@relaymark/db";

const now = new Date("2026-03-02T10:00:00Z");
const secondsUntilNext = (failure: Partial<Failure>) => {
  const next = getNextAttempt({ attempts: 1, firstAttemptAt: now, now, retryHours: 72, random: () => 0.5, ...failure });
  return next && (next.getTime() - now.getTime()) / 1_000;
};

test("waits longer after each failure, up to two hours", () => {
  const waits = Array.from({ length: 10 }, (_, index) => secondsUntilNext({ attempts: index + 1 }));
  assert.deepEqual(waits, [10, 30, 60, 300, 900, 1_800, 3_600, 7_200, 7_200, 7_200]);
});

test("later waits are spread out, the first four are exact", () => {
  for (const random of [() => 0, () => 0.999]) assert.equal(secondsUntilNext({ attempts: 4, random }), 300);
  assert.equal(secondsUntilNext({ attempts: 5, random: () => 0 }), 720);
  assert.equal(secondsUntilNext({ attempts: 5, random: () => 1 }), 1_080);
});

test("an app can ask for more time, but not for less, and not for days", () => {
  assert.equal(secondsUntilNext({ retryAfterSeconds: 120 }), 120);
  assert.equal(secondsUntilNext({ attempts: 4, retryAfterSeconds: 5 }), 300);
  assert.equal(secondsUntilNext({ retryAfterSeconds: 999_999 }), 7_200);
});

test("the last attempt is right at the end of the time to keep trying, and then it is over", () => {
  for (const retryHours of [1, 24, 72]) {
    const endsAt = now.getTime() + retryHours * 3_600_000;
    const last = getNextAttempt({ attempts: 9, firstAttemptAt: now, now: new Date(endsAt - 1_000), retryHours });
    assert.equal(last?.getTime(), endsAt);
    assert.equal(getNextAttempt({ attempts: 10, firstAttemptAt: now, now: new Date(endsAt), retryHours }), undefined);
  }
});

test("an app that stays down gets a number of attempts that makes sense", () => {
  const countAttempts = (retryHours: number) => {
    let at: Date | undefined = now;
    let attempts = 0;
    while (at) at = getNextAttempt({ attempts: ++attempts, firstAttemptAt: now, now: at, retryHours, random: () => 0.5 });
    return attempts;
  };
  assert.deepEqual([1, 24, 72].map(countAttempts), [8, 20, 44]);
});
