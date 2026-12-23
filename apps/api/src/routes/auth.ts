import { CLIENT_IP_HEADER, getSetupStep, type User } from "@relaymark/shared";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { readClientIp } from "../lib/client-ip.ts";
import { RequestError } from "../lib/request-error.ts";
import { readAuthError } from "../services/auth-errors.ts";
import { readUser, type Auth } from "../services/auth.ts";
import type { SetupService } from "../services/setup.ts";

const MAX_BODY_BYTES = 4 * 1024;

const credentialsSchema = z.object({ email: z.email().max(254), password: z.string() });

interface AuthRoutesOptions {
  auth: Auth;
  setup: SetupService;
  webSecret: string;
}

export function authRoutes(app: FastifyInstance, { auth, setup, webSecret }: AuthRoutesOptions, done: () => void): void {
  async function forward(request: FastifyRequest, reply: FastifyReply, body?: object) {
    const headers = fromNodeHeaders(request.headers);
    headers.set(CLIENT_IP_HEADER, readClientIp(request, webSecret));
    headers.set("content-type", "application/json");
    headers.delete("content-length");

    const response = await auth.handler(
      new Request(new URL(request.url, auth.options.baseURL), {
        method: "POST",
        headers,
        body: JSON.stringify(body ?? {}),
      }),
    );
    if (!response.ok) throw await readAuthError(response);
    // Fastify keeps every Set-Cookie header when they are added one at a time.
    for (const [name, value] of response.headers) reply.header(name, value);
    return reply.code(response.status).send(await response.text());
  }

  // Better Auth has many more endpoints. Only the ones listed here can be reached.
  for (const path of ["/api/auth/sign-up/email", "/api/auth/sign-in/email"]) {
    app.post(path, { bodyLimit: MAX_BODY_BYTES }, (request, reply) => {
      const credentials = credentialsSchema.safeParse(request.body);
      if (!credentials.success) throw new RequestError("invalid-request", "Send a valid email and a password.");
      // Better Auth requires a name, and we do not ask for one.
      return forward(request, reply, { name: "", ...credentials.data });
    });
  }

  app.post("/api/auth/sign-out", { bodyLimit: MAX_BODY_BYTES }, (request, reply) => forward(request, reply));

  app.get("/api/me", async (request, reply): Promise<User> => {
    const user = await readUser(auth, fromNodeHeaders(request.headers));
    if (!user) throw new RequestError("not-signed-in", "You are not signed in.");
    reply.header("cache-control", "no-store");
    return { email: user.email, setupStep: getSetupStep(await setup.read(user.id)) };
  });

  done();
}
