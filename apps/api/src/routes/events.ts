import { EVENT_FILTERS } from "@relaymark/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { moment, parse, searchText } from "../lib/parse.ts";
import { requireSignIn } from "../plugins/signed-in.ts";
import type { Auth } from "../services/auth.ts";
import type { EventsService } from "../services/events.ts";

const listQuery = z
  .object({
    source: z.uuid(),
    destination: z.uuid(),
    status: z.enum(EVENT_FILTERS),
    q: searchText,
    before: z.uuid(),
    incident: z.uuid(),
    from: moment,
    to: moment,
    simulated: z.literal("1").transform(() => true),
  })
  .partial();
const one = z.object({ id: z.uuid() });

interface EventRoutesOptions {
  auth: Auth;
  events: EventsService;
  webUrl: string;
}

export function eventRoutes(app: FastifyInstance, { auth, events, webUrl }: EventRoutesOptions, done: () => void): void {
  const requireUserId = requireSignIn(app, { auth, webUrl });

  app.get("/api/overview", async (request) => events.readOverview(await requireUserId(request)));

  // Apart from the destinations themselves, because those are read on every page.
  app.get("/api/destinations/health", async (request) => events.readDestinationHealth(await requireUserId(request)));

  app.get("/api/events", async (request) => {
    const userId = await requireUserId(request);
    const { source, destination, status, q, before, incident, from, to, simulated } = parse(listQuery, request.query);
    return events.list(userId, {
      sourceId: source,
      destinationId: destination,
      incidentId: incident,
      isSimulated: simulated,
      from,
      to,
      status,
      search: q,
      beforeId: before,
    });
  });

  app.get("/api/events/:id", async (request) => {
    const userId = await requireUserId(request);
    return events.read(userId, parse(one, request.params).id);
  });

  done();
}
