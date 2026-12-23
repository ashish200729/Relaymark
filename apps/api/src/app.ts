import { describeError } from "@relaymark/shared";
import Fastify from "fastify";
import { handleErrors } from "./plugins/errors.ts";
import { authRoutes } from "./routes/auth.ts";
import { healthRoutes } from "./routes/health.ts";
import { createAuth, type AuthOptions } from "./services/auth.ts";

export interface AppOptions extends Omit<AuthOptions, "log"> {
  webSecret: string;
  // Nothing is logged without one.
  logLevel?: string;
}

export function buildApp({ webSecret, logLevel, ...authOptions }: AppOptions) {
  const app = Fastify({
    logger: logLevel ? { level: logLevel, serializers: { err: describeError } } : false,
  });
  const auth = createAuth({ ...authOptions, log: app.log });

  handleErrors(app);
  app.register(healthRoutes, { db: authOptions.db });
  app.register(authRoutes, { auth, webSecret });
  return app;
}
