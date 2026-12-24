import { setTimeout as wait } from "node:timers/promises";
import type { AttemptResult, TestAppBehaviour } from "@relaymark/shared";

const SLOW_MS = 7_000;

const answers: Record<TestAppBehaviour, AttemptResult> = {
  works: { kind: "response", status: 200, body: '{"received":true}' },
  slow: { kind: "response", status: 200, body: '{"received":true}' },
  fails: { kind: "response", status: 500, body: '{"error":"This test app is set to fail."}' },
  offline: { kind: "no-response", reason: "Couldn’t connect" },
};

// The receiving app for someone who has no server. It answers the way they
// chose, so each kind of failure can be seen without breaking anything.
export async function answerAsTestApp(behaviour: TestAppBehaviour): Promise<{ durationMs: number; result: AttemptResult }> {
  const startedAt = performance.now();
  if (behaviour === "slow") await wait(SLOW_MS);
  return { durationMs: Math.round(performance.now() - startedAt), result: answers[behaviour] };
}
