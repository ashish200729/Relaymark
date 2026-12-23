import { readWorkerStatus, type Database, type WorkerStatus } from "@relaymark/db";
import type { FastifyBaseLogger } from "fastify";

export interface SystemStatus {
  database: "connected" | "unreachable";
  worker: WorkerStatus | "unknown";
}

export async function getStatus(db: Database, log: FastifyBaseLogger): Promise<SystemStatus> {
  try {
    return { database: "connected", worker: await readWorkerStatus(db) };
  } catch (error) {
    log.error(error, "could not read status from the database");
    return { database: "unreachable", worker: "unknown" };
  }
}
