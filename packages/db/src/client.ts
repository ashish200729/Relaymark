import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.ts";

export interface DatabaseOptions {
  url: string;
  // Called when an idle connection drops, for example when Postgres restarts.
  // Without a listener, that error would crash the process.
  onConnectionError: (error: Error) => void;
  // How many connections it may open. Hosted databases allow few.
  connections?: number;
  // For migrations, which take as long as they take.
  isPatient?: boolean;
}

// Postgres gives up on a query itself, and on a transaction whose owner went
// silent: a worker that froze or lost its machine would otherwise keep its locks,
// and hold up an app for good. That comes first, so whoever waits for the lock
// still gets it.
const LIMITS = { statement_timeout: 10_000, idle_in_transaction_session_timeout: 5_000 };
// Longer than Postgres takes to give up, so it is only for when no answer comes at all.
export const SILENT_AFTER_MS = 12_000;

export function createDatabase({ url, onConnectionError, connections = 10, isPatient = false }: DatabaseOptions) {
  const pool = new Pool({
    connectionString: url,
    max: connections,
    connectionTimeoutMillis: 5_000,
    ...(!isPatient && { ...LIMITS, query_timeout: SILENT_AFTER_MS }),
  });
  pool.on("error", onConnectionError);
  // The pool listens only to connections that nobody uses. One that drops in the
  // middle of a transaction would crash the process, although the next query on it
  // fails with the same error and that is handled.
  pool.on("connect", (client) => client.on("error", () => {}));

  const db = drizzle(pool, { schema });
  // Drizzle never gives back a connection on which "begin" failed, and gives back
  // one that stopped answering as if it were fine. A restart of Postgres would use
  // up the pool that way, for good. So we do it, and one that failed is closed.
  db.transaction = async (work, config) => {
    const client = await pool.connect();
    let hasFailed = true;
    try {
      const result = await drizzle(client, { schema }).transaction(work, config);
      hasFailed = false;
      return result;
    } finally {
      client.release(hasFailed);
    }
  };

  return {
    db,
    close: () => pool.end(),
  };
}

export type Database = ReturnType<typeof createDatabase>["db"];
