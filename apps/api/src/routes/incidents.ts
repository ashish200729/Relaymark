import type { FastifyInstance } from "fastify";
import { requireSignIn } from "../plugins/signed-in.ts";
import type { Auth } from "../services/auth.ts";
import type { IncidentsService } from "../services/incidents.ts";

interface IncidentsRoutesOptions {
  auth: Auth;
  incidents: IncidentsService;
  webUrl: string;
}

export function incidentRoutes(app: FastifyInstance, { auth, webUrl }: IncidentsRoutesOptions, done: () => void): void {
  requireSignIn(app, { auth, webUrl });
  done();
}
