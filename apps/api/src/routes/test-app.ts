import { setTimeout as wait } from "node:timers/promises";
import { readBehaviour, type Database } from "@relaymark/db";
import { MAX_EVENT_BYTES } from "@relaymark/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { parse } from "../lib/parse.ts";
import { RequestError } from "../lib/request-error.ts";

const one = z.object({ id: z.uuid() });
// Longer than Relaymark waits for any app.
const SLOW_MS = 15_000;

// The receiving app for someone who has no server. The requests to it are as real
// as those to any other app, and it answers the way its owner chose. Nobody signs
// in here: it keeps nothing, and says nothing but that.
export function testAppRoutes(app: FastifyInstance, { db }: { db: Database }, done: () => void): void {
  // What arrives is read to the end, as a real app would, and then forgotten.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser("*", (_request, body, parsed) => {
    body.once("end", () => parsed(null)).once("error", parsed).resume();
  });

  app.post("/test-app/:id", { bodyLimit: MAX_EVENT_BYTES }, async (request, reply) => {
    const behaviour = await readBehaviour(db, parse(one, request.params).id);
    switch (behaviour) {
      case undefined:
        throw new RequestError("not-found", "This test app does not exist.");
      case "fails":
        return reply.code(500).send({ error: "This test app is set to fail." });
      case "offline":
        reply.hijack();
        request.raw.socket.destroy();
        return;
      case "slow": {
        // Whoever asked has usually left before the answer.
        const left = new AbortController();
        reply.raw.once("close", () => left.abort());
        await wait(SLOW_MS, undefined, { signal: left.signal }).catch(() => {});
      }
    }
    return { received: true };
  });

  done();
}
