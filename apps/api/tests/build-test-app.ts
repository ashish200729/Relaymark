import type { Database } from "@relaymark/db";
import { buildApp } from "../src/app.ts";

export const WEB_URL = "http://localhost:3000";
export const WEB_SECRET = "only-the-tests-use-this-web-secret";
export const BREACHED_PASSWORD = "correct horse battery staple";

export const buildTestApp = (db: Database, webUrl = WEB_URL) =>
  buildApp({
    db,
    secret: "only-the-tests-use-this-auth-secret",
    webUrl,
    webSecret: WEB_SECRET,
    secretsKey: "only-the-tests-use-this-secrets-key",
    isBreachedPassword: (password) => Promise.resolve(password === BREACHED_PASSWORD),
  });
