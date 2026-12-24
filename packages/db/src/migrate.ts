import { join } from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDatabase, type Database } from "./client.ts";
import { migrateQueue } from "./queue.ts";

export async function runMigrations(db: Database): Promise<void> {
  await migrate(db, { migrationsFolder: join(import.meta.dirname, "..", "migrations") });
  await migrateQueue(db);
}

if (import.meta.main) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  const database = createDatabase({ url, onConnectionError: console.error, isPatient: true });
  try {
    await runMigrations(database.db);
    console.log("Database is up to date.");
  } finally {
    await database.close();
  }
}
