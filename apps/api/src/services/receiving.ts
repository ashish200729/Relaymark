import type { IncomingHttpHeaders } from "node:http";
import { findSourceByToken, noteRefusal, saveEvent, type Database, type Queue, type SourceRow } from "@relaymark/db";
import type { SecretBox } from "@relaymark/sending";
import type { Received, RefusalReason, SourceKind } from "@relaymark/shared";
import type { FastifyBaseLogger } from "fastify";
import { RequestError } from "../lib/request-error.ts";
import { describeEvent, type Description } from "./describe-event.ts";
import { getHeadersToSave } from "./event-headers.ts";
import { readEvent } from "./read-event.ts";
import { isSignedBy } from "./signatures.ts";
import { createStorage } from "./storage.ts";

const TOKEN = /^[\w-]{32}$/;

export interface ReceivingOptions {
  db: Database;
  queue: Queue;
  secretBox: SecretBox;
  log: FastifyBaseLogger;
}

// Takes events from other services, saves them and queues what has to be sent, in
// one transaction. It needs only the database:
// not the worker, and not the apps the events go to.
export function createReceivingService({ db, queue, secretBox, log }: ReceivingOptions) {
  const storage = createStorage(db);

  // Words are a help, not part of the event. A mistake in ours must not cost one.
  function describe(kind: SourceKind, type: string, payload: unknown): Description {
    try {
      return describeEvent(kind, type, payload);
    } catch (error) {
      log.error({ err: error, type }, "event not described");
      return { summary: null, customer: null, reference: null };
    }
  }

  // A payload that was parsed can take 20 times the memory of its text, so it is
  // gone again before the event is saved. Several at once would stop the API.
  function read({ kind }: SourceRow, headers: IncomingHttpHeaders, body: Buffer) {
    const { payload, ...event } = readEvent(kind, headers, body);
    return { ...event, ...describe(kind, event.type, payload) };
  }

  return {
    // Who an address belongs to, if it takes events right now.
    async findSource(token: string): Promise<SourceRow> {
      const source = TOKEN.test(token) ? await findSourceByToken(db, token) : undefined;
      if (!source) throw new RequestError("not-found", "This address does not exist.");
      if (!source.isEnabled) throw new RequestError("source-disabled", "This source is disabled in Relaymark.");
      return source;
    },

    // Returns only once the event is safe in the database.
    async receive(source: SourceRow, headers: IncomingHttpHeaders, body: Buffer): Promise<Received> {
      const { id, kind, secret } = source;
      if (kind !== "custom") {
        // Without the secret there is no telling who sent it. The service will try again.
        if (secret === null) throw new RequestError("secret-missing", "Save the signing secret of this source in Relaymark first.");
        if (!isSignedBy(kind, { secret: secretBox.open(secret, id), headers, body, now: new Date() })) {
          throw new RequestError("bad-signature", "The signature does not match, or is too old.");
        }
      }
      const event = read(source, headers, body);
      await storage.makeSureItFits(source.projectId, body.length);
      const { id: eventId, isDuplicate } = await saveEvent(db, queue, source, {
        ...event,
        headers: getHeadersToSave(headers),
        body,
      });
      return { id: eventId, duplicate: isDuplicate };
    },

    noteRefusal: (source: SourceRow, reason: RefusalReason) =>
      noteRefusal(db, source, { at: new Date().toISOString(), reason }),
  };
}

export type ReceivingService = ReturnType<typeof createReceivingService>;
