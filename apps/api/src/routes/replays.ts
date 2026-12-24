import { ATTENTION_PER_PAGE, MAX_ATTENTION_ITEMS, MAX_REPLAY_IDS } from "@relaymark/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { moment, parse, searchText } from "../lib/parse.ts";
import { requireSignIn } from "../plugins/signed-in.ts";
import type { Auth } from "../services/auth.ts";
import type { ReplaysService } from "../services/replays.ts";

// Enough for the longest list of IDs.
const MAX_BODY_BYTES = 32 * 1024;

const ids = z.array(z.uuid()).min(1).max(MAX_REPLAY_IDS);
const filter = z
  .strictObject({
    sourceId: z.uuid(),
    destinationId: z.uuid(),
    incidentId: z.uuid(),
    search: searchText,
    from: moment,
    to: moment,
    status: z.enum(["needs-you", "retrying"]),
  })
  .partial();
// Strict, so a misspelled filter is refused instead of sending everything.
const newReplay = z.strictObject({
  selection: z.union([
    z.strictObject({ deliveryIds: ids }),
    z.strictObject({ eventIds: ids, destinationId: z.uuid().optional() }),
    z.strictObject({ filter }),
  ]),
});
const one = z.object({ id: z.uuid() });

const attentionQuery = z
  .object({ source: z.uuid(), destination: z.uuid(), incident: z.uuid(), q: searchText, from: moment, to: moment })
  .partial()
  .extend({ limit: z.coerce.number().int().min(1).max(MAX_ATTENTION_ITEMS).default(ATTENTION_PER_PAGE) });

interface ReplaysRoutesOptions {
  auth: Auth;
  replays: ReplaysService;
  webUrl: string;
}

export function replayRoutes(app: FastifyInstance, { auth, replays, webUrl }: ReplaysRoutesOptions, done: () => void): void {
  const requireUserId = requireSignIn(app, { auth, webUrl });
  const options = { bodyLimit: MAX_BODY_BYTES };

  app.post("/api/replays", options, async (request, reply) => {
    const userId = await requireUserId(request);
    const replay = await replays.start(userId, parse(newReplay, request.body).selection);
    return reply.code(201).send(replay);
  });

  app.post("/api/replays/preview", options, async (request) => {
    const userId = await requireUserId(request);
    return replays.preview(userId, parse(newReplay, request.body).selection);
  });

  app.get("/api/replays/latest", async (request) => replays.readLatest(await requireUserId(request)));

  app.get("/api/replays/:id", async (request) => {
    const userId = await requireUserId(request);
    return replays.read(userId, parse(one, request.params).id);
  });

  app.get("/api/attention", async (request) => {
    const userId = await requireUserId(request);
    const { source, destination, incident, q, from, to, limit } = parse(attentionQuery, request.query);
    return replays.listAttention(userId, { sourceId: source, destinationId: destination, incidentId: incident, search: q, from, to }, limit);
  });

  done();
}
