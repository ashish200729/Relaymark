import type { FastifyInstance } from "fastify";
import { requireSignIn } from "../plugins/signed-in.ts";
import type { Auth } from "../services/auth.ts";
import type { PlaygroundService } from "../services/playground.ts";

interface PlaygroundRoutesOptions {
  auth: Auth;
  playground: PlaygroundService;
  webUrl: string;
}

export function playgroundRoutes(app: FastifyInstance, { auth, webUrl }: PlaygroundRoutesOptions, done: () => void): void {
  requireSignIn(app, { auth, webUrl });
  done();
}
