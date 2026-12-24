import { randomBytes, randomUUID } from "node:crypto";
import { countAttempt, countSimulated, preparePlayground, type Database, type PlaygroundSource } from "@relaymark/db";
import type { SecretBox } from "@relaymark/sending";
import {
  needsSecret,
  PLAYGROUND_EVENTS,
  SOURCE_KINDS,
  type PlaygroundProgress,
  type PlaygroundRequest,
  type PlaygroundSent,
  type Received,
  type SourceKind,
} from "@relaymark/shared";
import { makePlaygroundMoment } from "../demo/playground-samples.ts";
import { makeSampleRequest, type SampleRequest } from "../demo/sample-request.ts";
import { RequestError } from "../lib/request-error.ts";

const SEND_LIMIT = { max: 30, windowSeconds: 60 };
// Leaves room for the events of everybody else.
const AT_ONCE = 10;

const names: Record<SourceKind, string> = { stripe: "Test Stripe", shopify: "Test Shopify", github: "Test GitHub", custom: "Test JSON" };

// Sends something to the address of a source, the way another service does. Returns
// nothing when it was refused.
export type SendToSource = (token: string, request: SampleRequest) => Promise<Received | undefined>;

interface PlaygroundOptions {
  db: Database;
  secretBox: SecretBox;
  sendToSource: SendToSource;
}

// The simulated services. What they send goes through the same address, signature,
// queue and worker as everything else, so nothing after that is made up.
export function createPlaygroundService({ db, secretBox, sendToSource }: PlaygroundOptions) {
  function makeSource(kind: SourceKind): PlaygroundSource {
    const id = randomUUID();
    const secret = needsSecret(kind) ? secretBox.lock(`whsec_${randomBytes(24).toString("hex")}`, id) : null;
    return { id, kind, name: names[kind], secret };
  }

  async function prepare(ownerId: string) {
    const sources = await preparePlayground(db, ownerId, SOURCE_KINDS.map(makeSource));
    if (!sources) throw new RequestError("not-found", "Finish setting up your project first.");
    return sources;
  }

  return {
    prepare,

    async send(ownerId: string, wanted: PlaygroundRequest): Promise<PlaygroundSent> {
      const { allowed, retryAfterSeconds } = await countAttempt(db, `playground:${ownerId}`, SEND_LIMIT);
      if (!allowed) throw new RequestError("too-many-tries", "Too many sample events in a minute.", { retryAfterSeconds });

      const { count } = wanted;
      const { kind, type } = PLAYGROUND_EVENTS[wanted.event];
      const source = (await prepare(ownerId)).find((each) => each.kind === kind);
      if (!source) throw new Error(`There is no simulated ${kind} source`);
      const secret = source.secret === null ? undefined : secretBox.open(source.secret, source.id);
      const makeRequest = () =>
        wanted.event === "custom"
          ? makeSampleRequest({ kind, type, body: {} }, secret, new Date(), wanted.payload)
          : makeSampleRequest(makePlaygroundMoment(wanted.event), secret);

      const received: (Received | undefined)[] = [];
      while (received.length < count) {
        const amount = Math.min(AT_ONCE, count - received.length);
        received.push(...(await Promise.all(Array.from({ length: amount }, () => sendToSource(source.token, makeRequest())))));
      }
      const eventIds = received.flatMap((each) => each?.id ?? []);
      return { eventIds, refused: count - eventIds.length };
    },

    async readProgress(ownerId: string): Promise<PlaygroundProgress> {
      const { events, apps } = await countSimulated(db, ownerId);
      return {
        events,
        destinations: apps.map(({ nextAttemptAt, ...app }) => ({ ...app, nextAttemptAt: nextAttemptAt?.toISOString() ?? null })),
      };
    },
  };
}

export type PlaygroundService = ReturnType<typeof createPlaygroundService>;
