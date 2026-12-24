import { checkPayload, MAX_PLAYGROUND_BATCH, PLAYGROUND_EVENTS, type PlaygroundEvent } from "@relaymark/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { parse, text } from "../lib/parse.ts";
import { requireSignIn } from "../plugins/signed-in.ts";
import type { Auth } from "../services/auth.ts";
import type { ConnectionsService } from "../services/connections.ts";
import type { PlaygroundService } from "../services/playground.ts";

// Enough for the longest JSON that someone may write, wrapped in ours.
const MAX_BODY_BYTES = 1024 * 1024;

const events = Object.keys(PLAYGROUND_EVENTS) as PlaygroundEvent[];
const count = z.int().min(1).max(MAX_PLAYGROUND_BATCH);
const what = z.discriminatedUnion("event", [
  z.strictObject({ event: z.enum(events).exclude(["custom"]), count }),
  z.strictObject({ event: z.literal("custom"), count, payload: text(checkPayload) }),
]);

interface PlaygroundRoutesOptions {
  auth: Auth;
  playground: PlaygroundService;
  connections: ConnectionsService;
  webUrl: string;
}

export function playgroundRoutes(
  app: FastifyInstance,
  { auth, playground, connections, webUrl }: PlaygroundRoutesOptions,
  done: () => void,
): void {
  const requireUserId = requireSignIn(app, { auth, webUrl });

  app.get("/api/playground", async (request) => playground.readProgress(await requireUserId(request)));

  // Makes the simulated sources and the test apps that are not there yet. Doing it
  // again changes nothing.
  app.put("/api/playground", async (request) => {
    const userId = await requireUserId(request);
    await playground.prepare(userId);
    return connections.read(userId);
  });

  app.post("/api/playground", { bodyLimit: MAX_BODY_BYTES }, async (request, reply) => {
    const userId = await requireUserId(request);
    return reply.code(201).send(await playground.send(userId, parse(what, request.body)));
  });

  done();
}
