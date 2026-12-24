import type { SourceRow } from "@relaymark/db";
import { MAX_EVENT_BYTES, type RefusalReason } from "@relaymark/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { parse } from "../lib/parse.ts";
import { RequestError } from "../lib/request-error.ts";
import { createTurns } from "../lib/turns.ts";
import type { ReceivingService } from "../services/receiving.ts";

const params = z.object({ token: z.string() });

// Only what someone can fix by looking at the source. One that is disabled or has
// no secret says so already.
const reasons: Record<number, RefusalReason> = { 400: "malformed", 401: "bad-signature", 413: "too-big", 507: "full" };

// While it is read, an event takes a few times its size in memory. Many large ones
// at once would stop a small host, so they wait for each other, still unread. When
// the line is long, the next ones are asked to come again.
const LARGE_BYTES = 256 * 1024;
const LARGE_AT_ONCE = 3;
const LARGE_WAITING = 30;

declare module "fastify" {
  interface FastifyRequest {
    source: SourceRow | null;
  }
}

// The addresses other services send events to. Nobody signs in here: a private
// address and a signature take the place of that.
export function receivingRoutes(app: FastifyInstance, { receiving }: { receiving: ReceivingService }, done: () => void): void {
  app.decorateRequest("source", null);
  const largeEvents = createTurns(LARGE_AT_ONCE);

  // Every kind of body arrives as the bytes that were sent, because that is what
  // was signed.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser("*", { parseAs: "buffer" }, (_request, body, parsed) => parsed(null, body));

  app.addHook("onError", async (request, _reply, error) => {
    const reason = reasons[error.statusCode ?? 500];
    if (!request.source || !reason) return;
    await receiving
      .noteRefusal(request.source, reason)
      .catch((problem: unknown) => request.log.error({ err: problem }, "refusal not noted"));
  });

  app.post(
    "/in/:token",
    {
      bodyLimit: MAX_EVENT_BYTES,
      // Before the body is read, so a stranger cannot make us take in megabytes.
      onRequest: async (request, reply) => {
        request.source = await receiving.findSource(parse(params, request.params).token).catch(refuseOrRetry);
        // One that does not say how large it is may be large. One that is too large
        // is refused without being read.
        const bytes = Number(request.headers["content-length"] ?? MAX_EVENT_BYTES);
        if (bytes < LARGE_BYTES || bytes > MAX_EVENT_BYTES) return;
        if (largeEvents.waiting() >= LARGE_WAITING) {
          throw new RequestError("server-error", "Too many large events at once. Send it again.", { statusCode: 503, retryAfterSeconds: 10 });
        }
        await largeEvents.take();
        // Also when whoever sent it left, which can be before its turn.
        if (reply.raw.destroyed) largeEvents.giveBack();
        else reply.raw.once("close", () => largeEvents.giveBack());
      },
    },
    async (request) => {
      if (!request.source) throw new Error("The source was not found");
      const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      return receiving.receive(request.source, request.headers, body).catch(refuseOrRetry);
    },
  );

  app.get("/in/:token", () => {
    throw new RequestError("invalid-request", "This address takes events. Send them with POST.", { statusCode: 405 });
  });

  // Anything we did not decide ourselves means the event is not saved. 503 tells
  // the service to send it again later.
  function refuseOrRetry(error: unknown): never {
    if (error instanceof RequestError) throw error;
    app.log.error({ err: error }, "event not saved");
    throw new RequestError("server-error", "The event was not saved. Send it again.", { statusCode: 503 });
  }

  done();
}
