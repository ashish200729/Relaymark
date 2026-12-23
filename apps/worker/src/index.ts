import { createDatabase, HEARTBEAT_INTERVAL_MS, recordHeartbeat } from "@relaymark/db";
import { describeError } from "@relaymark/shared";
import { pino } from "pino";
import { loadEnv } from "./lib/env.ts";
import { repeat } from "./lib/repeat.ts";

const env = loadEnv();
const log = pino({ level: env.LOG_LEVEL, serializers: { err: describeError } });
const database = createDatabase({
  url: env.DATABASE_URL,
  onConnectionError: (error) => log.error(error, "database connection dropped"),
});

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
await repeat(() => recordHeartbeat(database.db), {
  intervalMs: HEARTBEAT_INTERVAL_MS,
  signal: shutdown.signal,
  onError: (error) => log.error(error, "heartbeat failed"),
});
await database.close();
log.info("worker stopped");
