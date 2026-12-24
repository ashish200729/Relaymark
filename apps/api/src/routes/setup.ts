import { checkAppUrl, checkName, SOURCE_KINDS } from "@relaymark/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { parse, text } from "../lib/parse.ts";
import { requireSignIn } from "../plugins/signed-in.ts";
import type { Auth } from "../services/auth.ts";
import type { SetupService } from "../services/setup.ts";

const MAX_BODY_BYTES = 8 * 1024;

const nameSchema = z.object({ name: text(checkName) });
const kindsSchema = z.array(z.enum(SOURCE_KINDS)).max(SOURCE_KINDS.length).transform((kinds) => [...new Set(kinds)]);
const sourcesSchema = z.object({ add: kindsSchema, remove: kindsSchema });
const secretSchema = z.object({ secret: z.string().trim() });
// Saved the way it was checked, not the way it was typed.
const urlSchema = text(checkAppUrl).transform((url) => new URL(url).href);
const appSchema = z.object({ name: text(checkName), url: urlSchema.nullable() });
const paramsSchema = z.object({ id: z.uuid() });

interface SetupRoutesOptions {
  auth: Auth;
  setup: SetupService;
  webUrl: string;
}

export function setupRoutes(app: FastifyInstance, { auth, setup, webUrl }: SetupRoutesOptions, done: () => void): void {
  const requireUserId = requireSignIn(app, { auth, webUrl });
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
