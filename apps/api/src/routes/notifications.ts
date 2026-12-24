import type { FastifyInstance } from "fastify";
import { requireSignIn } from "../plugins/signed-in.ts";
import type { Auth } from "../services/auth.ts";
import type { NotificationsService } from "../services/notifications.ts";

interface NotificationsRoutesOptions {
  auth: Auth;
  notifications: NotificationsService;
  webUrl: string;
}

export function notificationRoutes(app: FastifyInstance, { auth, webUrl }: NotificationsRoutesOptions, done: () => void): void {
  requireSignIn(app, { auth, webUrl });
  done();
}
