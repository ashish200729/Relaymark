import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { parse } from "../lib/parse.ts";
import { requireSignIn } from "../plugins/signed-in.ts";
import type { Auth } from "../services/auth.ts";
import type { NotificationsService } from "../services/notifications.ts";

const MAX_BODY_BYTES = 8 * 1024;

// Without ids, all of them. Strict, so a misspelled name does not mean "all".
const toRead = z.strictObject({ ids: z.array(z.uuid()).min(1).max(100).optional() });

interface NotificationsRoutesOptions {
  auth: Auth;
  notifications: NotificationsService;
  webUrl: string;
}

export function notificationRoutes(app: FastifyInstance, { auth, notifications, webUrl }: NotificationsRoutesOptions, done: () => void): void {
  const requireUserId = requireSignIn(app, { auth, webUrl });

  app.get("/api/notifications", async (request) => notifications.read(await requireUserId(request)));

  app.post("/api/notifications/read", { bodyLimit: MAX_BODY_BYTES }, async (request) => {
    const userId = await requireUserId(request);
    return notifications.markRead(userId, parse(toRead, request.body).ids);
  });

  done();
}
