import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.ts";

export interface DatabaseOptions {
  url: string;
  // Called when an idle connection drops, for example when Postgres restarts.
  // Without a listener, that error would crash the process.
  onConnectionError: (error: Error) => void;
}

export function createDatabase({ url, onConnectionError }: DatabaseOptions) {
  const pool = new Pool({
    connectionString: url,
    max: 10,
    connectionTimeoutMillis: 5_000,
    query_timeout: 10_000,
  });
  pool.on("error", onConnectionError);

  return {
    db: drizzle(pool, { schema }),
    close: () => pool.end(),
  };
}

export type Database = ReturnType<typeof createDatabase>["db"];
