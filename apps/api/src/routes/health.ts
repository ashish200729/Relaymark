import type { Database } from "@relaymark/db";
import type { FastifyInstance } from "fastify";
import { getStatus } from "../services/status.ts";

export function healthRoutes(app: FastifyInstance, { db }: { db: Database }, done: () => void): void {
  // Hosts restart the API when this fails, so it must not depend on Postgres:
  // a restart would not bring the database back.
  app.get("/health", () => ({ status: "ok" }));

  app.get("/status", async (request, reply) => {
    const status = await getStatus(db, request.log);
    return reply.code(status.database === "connected" ? 200 : 503).send(status);
  });

  done();
}
