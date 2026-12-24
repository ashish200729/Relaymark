import type { Database } from "@relaymark/db";
import type { SecretBox } from "@relaymark/sending";

export function createPlaygroundService(options: { db: Database; secretBox: SecretBox }) {
  return options;
}

export type PlaygroundService = ReturnType<typeof createPlaygroundService>;
