import { PLAYGROUND_APPS } from "@relaymark/db";
import {
  checkAppUrl,
  checkName,
  MAX_DESTINATIONS,
  MAX_SOURCES,
  RETRY_HOURS,
  SOURCE_KINDS,
  TEST_APP_BEHAVIOURS,
} from "@relaymark/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { parse, text } from "../lib/parse.ts";
import { requireSignIn } from "../plugins/signed-in.ts";
import type { Auth } from "../services/auth.ts";
import type { ConnectionsService } from "../services/connections.ts";

const MAX_BODY_BYTES = 8 * 1024;

const name = text(checkName);
// Saved the way it was checked, not the way it was typed.
const url = text(checkAppUrl).transform((typed) => new URL(typed).href);

const newSource = z.object({
  kind: z.enum(SOURCE_KINDS),
  name,
  // Those of the playground do not count towards the limit.
  destinationIds: z.array(z.uuid()).max(MAX_DESTINATIONS + PLAYGROUND_APPS.length),
});
// Strict, so a misspelled change is refused instead of quietly doing nothing.
const sourceChanges = z
  .strictObject({ name, isEnabled: z.boolean(), secret: z.string().trim() })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, "Say what to change.");

const newDestination = z.object({ name, url: url.nullable(), sourceIds: z.array(z.uuid()).max(MAX_SOURCES) });
const destinationChanges = z
  .strictObject({
    name,
    url,
    isEnabled: z.boolean(),
    retryHours: z.literal([...RETRY_HOURS]),
    behaviour: z.enum(TEST_APP_BEHAVIOURS),
  })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, "Say what to change.");

const connection = z.object({ isConnected: z.boolean() });
const one = z.object({ id: z.uuid() });
const pair = z.object({ id: z.uuid(), destinationId: z.uuid() });

interface ConnectionRoutesOptions {
  auth: Auth;
  connections: ConnectionsService;
  webUrl: string;
}

export function connectionRoutes(
  app: FastifyInstance,
  { auth, connections, webUrl }: ConnectionRoutesOptions,
  done: () => void,
): void {
  const requireUserId = requireSignIn(app, { auth, webUrl });
  const options = { bodyLimit: MAX_BODY_BYTES };

  app.get("/api/connections", async (request) => connections.read(await requireUserId(request)));

  app.post("/api/sources", options, async (request, reply) => {
    const userId = await requireUserId(request);
    const added = await connections.addSource(userId, parse(newSource, request.body));
    return reply.code(201).send(added);
  });

  app.patch("/api/sources/:id", options, async (request) => {
    const userId = await requireUserId(request);
    return connections.changeSource(userId, parse(one, request.params).id, parse(sourceChanges, request.body));
  });

  app.delete("/api/sources/:id", options, async (request) => {
    const userId = await requireUserId(request);
    return connections.deleteSource(userId, parse(one, request.params).id);
  });

  app.put("/api/sources/:id/destinations/:destinationId", options, async (request) => {
    const userId = await requireUserId(request);
    const { id, destinationId } = parse(pair, request.params);
    return connections.connect(userId, id, destinationId, parse(connection, request.body).isConnected);
  });

  app.post("/api/destinations", options, async (request, reply) => {
    const userId = await requireUserId(request);
    const added = await connections.addDestination(userId, parse(newDestination, request.body));
    return reply.code(201).send(added);
  });

  app.patch("/api/destinations/:id", options, async (request) => {
    const userId = await requireUserId(request);
    return connections.changeDestination(userId, parse(one, request.params).id, parse(destinationChanges, request.body));
  });

  app.delete("/api/destinations/:id", options, async (request) => {
    const userId = await requireUserId(request);
    return connections.deleteDestination(userId, parse(one, request.params).id);
  });

  app.post("/api/destinations/:id/test", options, async (request) => {
    const userId = await requireUserId(request);
    return connections.testDestination(userId, parse(one, request.params).id);
  });

  done();
}
