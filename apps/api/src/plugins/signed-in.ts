import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { RequestError } from "../lib/request-error.ts";
import { readUser, type Auth } from "../services/auth.ts";

// For routes that belong to someone. Returns the way to find out who is asking.
export function requireSignIn(app: FastifyInstance, { auth, webUrl }: { auth: Auth; webUrl: string }) {
  const webOrigin = new URL(webUrl).origin;

  app.addHook("onRequest", (request, reply, next) => {
    // Another website cannot make changes for someone who is signed in here.
    if (request.method !== "GET" && request.headers.origin !== webOrigin) {
      throw new RequestError("forbidden", "This request came from another website.");
    }
    reply.header("cache-control", "no-store");
    next();
  });

  return async function requireUserId(request: FastifyRequest): Promise<string> {
    const user = await readUser(auth, fromNodeHeaders(request.headers));
    if (!user) throw new RequestError("not-signed-in", "You are not signed in.");
    return user.id;
  };
}
