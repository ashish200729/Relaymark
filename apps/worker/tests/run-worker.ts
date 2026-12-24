// A worker as a process of its own, so a test can kill it. It may also send to
// this computer, which the real one refuses.
import { createSendEvent, createSendToTestApp } from "@relaymark/sending";
import { pino } from "pino";
import { runWorker } from "../src/worker.ts";
import { SECRETS_KEY } from "./shop.ts";

const shutdown = new AbortController();
process.once("SIGTERM", () => shutdown.abort());
await runWorker({
  databaseUrl: process.env.DATABASE_URL ?? "",
  secretsKey: SECRETS_KEY,
  sendEvent: createSendEvent({ isAllowed: () => true }),
  sendToTestApp: createSendToTestApp(() => process.env.API_URL ?? ""),
  log: pino({ level: "silent" }),
  signal: shutdown.signal,
});
