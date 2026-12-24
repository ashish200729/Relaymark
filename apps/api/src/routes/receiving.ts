import type { SourceRow } from "@relaymark/db";
import { MAX_EVENT_BYTES, type RefusalReason } from "@relaymark/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { parse } from "../lib/parse.ts";
import { RequestError } from "../lib/request-error.ts";
import type { ReceivingService } from "../services/receiving.ts";

const params = z.object({ token: z.string() });

// Only what someone can fix by looking at the source. One that is disabled or has
// no secret says so already.
const reasons: Record<number, RefusalReason> = { 400: "malformed", 401: "bad-signature", 413: "too-big" };

// A large event stays in memory from its first byte until it is saved. Too many at
// once would stop the API for everyone, so the rest are asked to come again. Small
// ones always fit.
const LARGE_BYTES = 256 * 1024;
const MAX_LARGE_BYTES_AT_ONCE = 6 * MAX_EVENT_BYTES;

declare module "fastify" {
  interface FastifyRequest {
    source: SourceRow | null;
  }
}

// The addresses other services send events to. Nobody signs in here: a private
// address and a signature take the place of that.
export function receivingRoutes(app: FastifyInstance, { receiving }: { receiving: ReceivingService }, done: () => void): void {
  app.decorateRequest("source", null);

  let largeBytes = 0;
  function makeRoom(request: FastifyRequest, reply: FastifyReply): void {
    // One that does not say how long it is could be as long as they get.
    const bytes = Number(request.headers["content-length"] ?? MAX_EVENT_BYTES);
    // Whoever sent it may have left already, and one that is too big is refused anyway.
    if (bytes <= LARGE_BYTES || bytes > MAX_EVENT_BYTES || reply.raw.destroyed) return;
    if (largeBytes + bytes > MAX_LARGE_BYTES_AT_ONCE) {
      throw new RequestError("server-error", "Too many large events at once. Send it again.", { statusCode: 503, retryAfterSeconds: 10 });
    }
    largeBytes += bytes;
    reply.raw.once("close", () => (largeBytes -= bytes));
  }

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
        makeRoom(request, reply);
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
