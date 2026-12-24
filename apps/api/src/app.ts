import { describeError } from "@relaymark/shared";
import Fastify from "fastify";
import { handleErrors } from "./plugins/errors.ts";
import { authRoutes } from "./routes/auth.ts";
import { connectionRoutes } from "./routes/connections.ts";
import { healthRoutes } from "./routes/health.ts";
import { setupRoutes } from "./routes/setup.ts";
import { createAuth, type AuthOptions } from "./services/auth.ts";
import { createConnectionsService } from "./services/connections.ts";
import { createSecretBox } from "./services/secret-box.ts";
import type { SendEvent } from "./services/send-event.ts";
import { createSetupService } from "./services/setup.ts";

export interface AppOptions extends Omit<AuthOptions, "log"> {
  webSecret: string;
  secretsKey: string;
  sendEvent: SendEvent;
  // Nothing is logged without one.
  logLevel?: string;
}

export function buildApp({ webSecret, secretsKey, sendEvent, logLevel, ...authOptions }: AppOptions) {
  const app = Fastify({
    logger: logLevel ? { level: logLevel, serializers: { err: describeError } } : false,
  });
  const { db, webUrl } = authOptions;
  const auth = createAuth({ ...authOptions, log: app.log });
  const secretBox = createSecretBox(secretsKey);
  const setup = createSetupService({ db, webUrl, secretBox });
  const connections = createConnectionsService({ db, webUrl, secretBox, sendEvent });

  handleErrors(app);
  app.register(healthRoutes, { db });
  app.register(authRoutes, { auth, setup, webSecret });
  app.register(setupRoutes, { auth, setup, webUrl });
  app.register(connectionRoutes, { auth, connections, webUrl });
  return app;
}
