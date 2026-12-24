import { createSendEvent, createSendToTestApp } from "@relaymark/sending";
import { describeError } from "@relaymark/shared";
import { pino } from "pino";
import { loadEnv } from "./lib/env.ts";
import { runWorker } from "./worker.ts";

const env = loadEnv();
const log = pino({ level: env.LOG_LEVEL, serializers: { err: describeError } });

const shutdown = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    log.info(`${signal} received, finishing current work`);
    shutdown.abort();
  });
}

// Nothing should get here. If it does, the process cannot be trusted any more:
// say why, stop, and let the host start a new one.
process.once("uncaughtException", (error) => {
  log.fatal({ err: error }, "crashed");
  process.exit(1);
});

log.info("worker started");
await runWorker({
  databaseUrl: env.DATABASE_URL,
  connections: env.DATABASE_CONNECTIONS,
  secretsKey: env.SECRETS_KEY,
  sendEvent: createSendEvent(),
  sendToTestApp: createSendToTestApp(() => env.API_URL),
  log,
  signal: shutdown.signal,
});
log.info("worker stopped");
