import { checkAppUrl, checkName, SOURCE_KINDS } from "@relaymark/shared";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { RequestError } from "../lib/request-error.ts";
import { readUser, type Auth } from "../services/auth.ts";
import type { SetupService } from "../services/setup.ts";

const MAX_BODY_BYTES = 8 * 1024;

const text = (check: (value: string) => string | undefined) =>
  z
    .string()
    .trim()
    .superRefine((value, context) => {
      const message = check(value);
      if (message) context.addIssue({ code: "custom", message });
    });

const nameSchema = z.object({ name: text(checkName) });
const kindsSchema = z.array(z.enum(SOURCE_KINDS)).max(SOURCE_KINDS.length).transform((kinds) => [...new Set(kinds)]);
const sourcesSchema = z.object({ add: kindsSchema, remove: kindsSchema });
const secretSchema = z.object({ secret: z.string().trim() });
// Saved the way it was checked, not the way it was typed.
const urlSchema = text(checkAppUrl).transform((url) => new URL(url).href);
const appSchema = z.object({ name: text(checkName), url: urlSchema.nullable() });
const paramsSchema = z.object({ id: z.uuid() });

function parse<Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema> {
  const result = schema.safeParse(value);
  if (!result.success) throw new RequestError("invalid-request", z.prettifyError(result.error));
  return result.data;
}

interface SetupRoutesOptions {
  auth: Auth;
  setup: SetupService;
  webUrl: string;
}

export function setupRoutes(app: FastifyInstance, { auth, setup, webUrl }: SetupRoutesOptions, done: () => void): void {
  const webOrigin = new URL(webUrl).origin;

  app.addHook("onRequest", (request, reply, next) => {
    // Another website cannot make changes for someone who is signed in here.
    if (request.method !== "GET" && request.headers.origin !== webOrigin) {
      throw new RequestError("forbidden", "This request came from another website.");
    }
    reply.header("cache-control", "no-store");
    next();
  });

  async function requireUserId(request: FastifyRequest): Promise<string> {
    const user = await readUser(auth, fromNodeHeaders(request.headers));
    if (!user) throw new RequestError("not-signed-in", "You are not signed in.");
    return user.id;
  }

  const options = { bodyLimit: MAX_BODY_BYTES };

  app.get("/api/setup", async (request) => setup.read(await requireUserId(request)));

  app.put("/api/setup/project", options, async (request) => {
    const userId = await requireUserId(request);
    return setup.nameProject(userId, parse(nameSchema, request.body).name);
  });

  app.patch("/api/setup/sources", options, async (request) => {
    const userId = await requireUserId(request);
    return setup.changeSources(userId, parse(sourcesSchema, request.body));
  });

  app.put("/api/setup/sources/:id/name", options, async (request) => {
    const userId = await requireUserId(request);
    return setup.nameSource(userId, parse(paramsSchema, request.params).id, parse(nameSchema, request.body).name);
  });

  app.put("/api/setup/sources/:id/secret", options, async (request) => {
    const userId = await requireUserId(request);
    return setup.setSecret(userId, parse(paramsSchema, request.params).id, parse(secretSchema, request.body).secret);
  });

  app.post("/api/setup/sources/:id/check", options, async (request) => {
    const userId = await requireUserId(request);
    return setup.checkSource(userId, parse(paramsSchema, request.params).id);
  });

  app.put("/api/setup/app", options, async (request) => {
    const userId = await requireUserId(request);
    return setup.setApp(userId, parse(appSchema, request.body));
  });

  done();
}
