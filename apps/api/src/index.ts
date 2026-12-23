import { createDatabase } from "@relaymark/db";
import { buildApp } from "./app.ts";
import { loadEnv } from "./lib/env.ts";

const env = loadEnv();
const database = createDatabase({
  url: env.DATABASE_URL,
  onConnectionError: (error) => app.log.error(error, "database connection dropped"),
});
const app = buildApp({ db: database.db, logger: { level: env.LOG_LEVEL } });

// Runs after in-flight requests finish, so none of them lose the database.
app.addHook("onClose", () => database.close());

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    app.log.info(`${signal} received, shutting down`);
    void app.close();
  });
}

await app.listen({ host: env.HOST, port: env.PORT });
