import type { TestAppBehaviour } from "@relaymark/shared";
import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "./client.ts";
import { apps } from "./schema.ts";

// How a test app answers right now. Nothing for one that is gone, or that has an
// address of its own.
export async function readBehaviour(db: Database, appId: string): Promise<TestAppBehaviour | undefined> {
  const [app] = await db
    .select({ behaviour: apps.behaviour })
    .from(apps)
    .where(and(eq(apps.id, appId), isNull(apps.url)));
  return app?.behaviour;
}
