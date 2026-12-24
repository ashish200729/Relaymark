import { setTimeout as wait } from "node:timers/promises";
import { finishAttempt, startAttempt, type Database, type Job, type Queue, type StartedAttempt } from "@relaymark/db";
import type { SecretBox, SendEvent, SendToTestApp, Sent } from "@relaymark/sending";
import type { Logger } from "pino";
import { makeRequest } from "./make-request.ts";

export interface DeliverOptions {
  db: Database;
  queue: Queue;
  secretBox: SecretBox;
  sendEvent: SendEvent;
  sendToTestApp: SendToTestApp;
  log: Logger;
}

// How long to hold on to an answer when the database cannot take it, such as while
// it restarts. Without the answer, an event that arrived would be sent again.
const HOLD_MS = 2 * 60_000;
const SAVE_AGAIN_MS = 500;

async function insist<Result>(save: () => Promise<Result>): Promise<Result> {
  const until = performance.now() + HOLD_MS;
  while (performance.now() < until) {
    try {
      return await save();
    } catch {
      // A worker that was told to stop does not stay for this.
      await wait(SAVE_AGAIN_MS, undefined, { ref: false });
    }
  }
  return save();
}

// Makes one attempt to deliver one event to one app. When it fails, the next
// attempt is planned as part of saving that it did.
export function createDeliver({ db, queue, secretBox, sendEvent, sendToTestApp, log }: DeliverOptions) {
  function send({ number, startedAt, event, app }: StartedAttempt, deliveryId: string): Promise<Sent> {
    // The time of the database, because an app refuses a signature that is minutes off.
    const request = makeRequest({ event, deliveryId, number, secretBox, now: startedAt });
    return app.url === null ? sendToTestApp(app.id, request) : sendEvent(app.url, request);
  }

  return async (job: Job): Promise<void> => {
    const { deliveryId } = job;
    const attempt = await startAttempt(db, queue, job);
    if (!attempt) return log.info({ deliveryId }, "nothing to send");

    const { number } = attempt;
    const sent = await send(attempt, deliveryId);
    const outcome = await insist(() => finishAttempt(db, queue, job, number, sent));

    const { durationMs, result } = sent;
    const answer = result.kind === "response" ? result.status : result.reason;
    const details = { deliveryId, appId: attempt.app.id, attempt: number, answer, durationMs };
    if (!outcome) log.warn(details, "answer came too late");
    else if (outcome.state === "retrying") log.info({ ...details, nextAttemptAt: outcome.nextAttemptAt }, "not delivered, will try again");
    else log[outcome.state === "failed" ? "warn" : "info"](details, outcome.state === "failed" ? "not delivered, gave up" : "delivered");
  };
}
