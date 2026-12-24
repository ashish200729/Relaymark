import type { AddressInfo } from "node:net";
import { createQueue, type Database } from "@relaymark/db";
import { createSecretBox, createSendToTestApp, type SendEvent } from "@relaymark/sending";
import { describeError, type Received } from "@relaymark/shared";
import Fastify from "fastify";
import { handleErrors } from "./plugins/errors.ts";
import { authRoutes } from "./routes/auth.ts";
import { connectionRoutes } from "./routes/connections.ts";
import { eventRoutes } from "./routes/events.ts";
import { healthRoutes } from "./routes/health.ts";
import { incidentRoutes } from "./routes/incidents.ts";
import { notificationRoutes } from "./routes/notifications.ts";
import { playgroundRoutes } from "./routes/playground.ts";
import { receivingRoutes } from "./routes/receiving.ts";
import { replayRoutes } from "./routes/replays.ts";
import { setupRoutes } from "./routes/setup.ts";
import { testAppRoutes } from "./routes/test-app.ts";
import { createAuth, type AuthOptions } from "./services/auth.ts";
import { createConnectionsService } from "./services/connections.ts";
import { createEventsService } from "./services/events.ts";
import { createIncidentsService } from "./services/incidents.ts";
import { createNotificationsService } from "./services/notifications.ts";
import { createPlaygroundService, type SendToSource } from "./services/playground.ts";
import { createReceivingService } from "./services/receiving.ts";
import { createReplaysService } from "./services/replays.ts";
import { createSetupService } from "./services/setup.ts";

export interface AppOptions extends Omit<AuthOptions, "log"> {
  // Connections that only events use. Without them, someone who opens many slow
  // pages at once would keep everybody's events waiting.
  receivingDb: Database;
  webSecret: string;
  secretsKey: string;
  sendEvent: SendEvent;
  // Nothing is logged without one.
  logLevel?: string;
}

// The address of a source is a secret, so it stays out of the log.
const describeRequest = ({ method, url, ip }: { method: string; url: string; ip: string }) => ({
  method,
  url: url.replace(/^\/in\/[^/?]+/, "/in/[private]"),
  remoteAddress: ip,
});

export function buildApp({ receivingDb, webSecret, secretsKey, sendEvent, logLevel, ...authOptions }: AppOptions) {
  const app = Fastify({
    // Someone who stops in the middle of a request, or whose network is gone, does
    // not keep a connection forever. The second is for one that sends a little now
    // and then. Both are longer than any answer of ours takes.
    connectionTimeout: 30_000,
    requestTimeout: 60_000,
    logger: logLevel ? { level: logLevel, serializers: { err: describeError, req: describeRequest } } : false,
  });
  const { db, webUrl } = authOptions;
  const auth = createAuth({ ...authOptions, log: app.log });
  const secretBox = createSecretBox(secretsKey);
  const queue = createQueue(receivingDb, (error) => app.log.error(error, "queue failed"));
  const setup = createSetupService({ db, webUrl, secretBox });
  // The test app is one of our own routes, so a test goes out and comes back in.
  const sendToTestApp = createSendToTestApp(() => `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`);
  const connections = createConnectionsService({ db, webUrl, secretBox, sendEvent, sendToTestApp });

  // Straight to the route that every service uses, without leaving the API.
  const sendToSource: SendToSource = async (token, { headers, body }) => {
    const answer = await app.inject({ method: "POST", url: `/in/${token}`, headers, body });
    return answer.statusCode === 200 ? answer.json<Received>() : undefined;
  };

  handleErrors(app);
  app.register(healthRoutes, { db });
  app.register(authRoutes, { auth, setup, webSecret });
  app.register(setupRoutes, { auth, setup, webUrl });
  app.register(connectionRoutes, { auth, connections, webUrl });
  app.register(eventRoutes, { auth, events: createEventsService({ db }), webUrl });
  app.register(replayRoutes, { auth, replays: createReplaysService({ db, queue }), webUrl });
  app.register(incidentRoutes, { auth, incidents: createIncidentsService({ db }), webUrl });
  app.register(notificationRoutes, { auth, notifications: createNotificationsService({ db }), webUrl });
  app.register(playgroundRoutes, { auth, playground: createPlaygroundService({ db, secretBox, sendToSource }), connections, webUrl });
  app.register(receivingRoutes, { receiving: createReceivingService({ db: receivingDb, queue, secretBox, log: app.log }) });
  app.register(testAppRoutes, { db });
  // Opened early, so the first event does not have to wait for it. When it fails,
  // that event tries again.
  app.addHook("onReady", () => void queue.open().catch((error: unknown) => app.log.error(error, "queue not opened")));
  app.addHook("onClose", () => queue.close());
  return app;
}
