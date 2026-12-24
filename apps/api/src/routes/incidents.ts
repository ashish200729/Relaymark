import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { parse } from "../lib/parse.ts";
import { requireSignIn } from "../plugins/signed-in.ts";
import type { Auth } from "../services/auth.ts";
import type { IncidentsService } from "../services/incidents.ts";

const listQuery = z.object({ before: z.uuid() }).partial();
const one = z.object({ id: z.uuid() });

interface IncidentsRoutesOptions {
  auth: Auth;
  incidents: IncidentsService;
  webUrl: string;
}

export function incidentRoutes(app: FastifyInstance, { auth, incidents, webUrl }: IncidentsRoutesOptions, done: () => void): void {
  const requireUserId = requireSignIn(app, { auth, webUrl });

  app.get("/api/incidents", async (request) => {
    const userId = await requireUserId(request);
    return incidents.list(userId, parse(listQuery, request.query).before);
  });

  app.get("/api/incidents/:id", async (request) => {
    const userId = await requireUserId(request);
    return incidents.read(userId, parse(one, request.params).id);
  });

  done();
}
