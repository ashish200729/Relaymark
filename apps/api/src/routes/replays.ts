import type { FastifyInstance } from "fastify";
import { requireSignIn } from "../plugins/signed-in.ts";
import type { Auth } from "../services/auth.ts";
import type { ReplaysService } from "../services/replays.ts";

interface ReplaysRoutesOptions {
  auth: Auth;
  replays: ReplaysService;
  webUrl: string;
}

export function replayRoutes(app: FastifyInstance, { auth, webUrl }: ReplaysRoutesOptions, done: () => void): void {
  requireSignIn(app, { auth, webUrl });
  done();
}
