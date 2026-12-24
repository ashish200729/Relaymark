import { createDatabase } from "@relaymark/db";
import { createSendEvent } from "@relaymark/sending";
import { buildApp } from "./app.ts";
import { loadEnv } from "./lib/env.ts";
import { isBreachedPassword } from "./services/breached-passwords.ts";

const env = loadEnv();
// Events get connections of their own, so a page that asks a lot of the database
// never keeps one waiting.
const ofReceiving = Math.ceil(env.DATABASE_CONNECTIONS / 2);
const connect = (connections: number) =>
  createDatabase({
    url: env.DATABASE_URL,
    connections,
    onConnectionError: (error) => app.log.error(error, "database connection dropped"),
  });
const database = connect(env.DATABASE_CONNECTIONS - ofReceiving);
const receivingDatabase = connect(ofReceiving);
const app = buildApp({
  db: database.db,
  receivingDb: receivingDatabase.db,
  secret: env.AUTH_SECRET,
  webUrl: env.WEB_URL,
  webSecret: env.WEB_SECRET,
  secretsKey: env.SECRETS_KEY,
  isBreachedPassword,
  sendEvent: createSendEvent(),
  logLevel: env.LOG_LEVEL,
});

// Runs after in-flight requests finish, so none of them lose the database.
app.addHook("onClose", () => Promise.all([database.close(), receivingDatabase.close()]));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    app.log.info(`${signal} received, shutting down`);
    void app.close();
  });
}

// Nothing should get here. If it does, the process cannot be trusted any more:
// say why, stop, and let the host start a new one.
process.once("uncaughtException", (error) => {
  app.log.fatal({ err: error }, "crashed");
  process.exit(1);
});

await app.listen({ host: env.HOST, port: env.PORT });
