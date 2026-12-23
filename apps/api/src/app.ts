import type { Database } from "@relaymark/db";
import Fastify, { type FastifyServerOptions } from "fastify";
import { handleErrors } from "./plugins/errors.ts";
import { healthRoutes } from "./routes/health.ts";

export interface AppOptions {
  db: Database;
  logger?: FastifyServerOptions["logger"];
}

export function buildApp({ db, logger = false }: AppOptions) {
  const app = Fastify({ logger });
  handleErrors(app);
  app.register(healthRoutes, { db });
  return app;
}
