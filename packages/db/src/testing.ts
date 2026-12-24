import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { createDatabase } from "./client.ts";
import { runMigrations } from "./migrate.ts";

async function runAsAdmin(url: string, statement: string): Promise<void> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

// Gives each test file its own migrated database, so tests never touch
// development data or each other.
export async function createTestDatabase() {
  const adminUrl = process.env.DATABASE_URL;
  if (!adminUrl) throw new Error("DATABASE_URL is not set");

  const name = `relaymark_test_${randomUUID().replaceAll("-", "")}`;
  await runAsAdmin(adminUrl, `create database ${name}`);

  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const database = createDatabase({
    url: url.href,
    onConnectionError: (error) => console.error(error),
  });
  await runMigrations(database.db);

  return {
    db: database.db,
    url: url.href,
    async close() {
      await database.close();
      await runAsAdmin(adminUrl, `drop database ${name} with (force)`);
    },
  };
}
