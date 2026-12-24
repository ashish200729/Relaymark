import type { Database } from "@relaymark/db";
import { buildApp } from "../src/app.ts";
import type { SendEvent } from "@relaymark/sending";

export const WEB_URL = "http://localhost:3000";
export const WEB_SECRET = "only-the-tests-use-this-web-secret";
export const BREACHED_PASSWORD = "correct horse battery staple";

const refuseToSend: SendEvent = () => Promise.reject(new Error("This test did not expect to send anything"));

export const buildTestApp = (db: Database, webUrl = WEB_URL, sendEvent = refuseToSend, receivingDb = db) =>
  buildApp({
    db,
    receivingDb,
    secret: "only-the-tests-use-this-auth-secret",
    webUrl,
    webSecret: WEB_SECRET,
    secretsKey: "only-the-tests-use-this-secrets-key",
    sendEvent,
    isBreachedPassword: (password) => Promise.resolve(password === BREACHED_PASSWORD),
  });
