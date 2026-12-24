import { randomUUID } from "node:crypto";
import type { Refusal } from "@relaymark/shared";
import { and, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Database } from "./client.ts";
import type { SourceRow } from "./connections.ts";
import { newJobId, type Queue } from "./queue.ts";
import { apps, deliveries, events, routes, sources } from "./schema.ts";

export async function findSourceByToken(db: Database, token: string): Promise<SourceRow | undefined> {
  const [source] = await db.select().from(sources).where(eq(sources.token, token));
  return source;
}

export type NewEvent = Pick<
  typeof events.$inferInsert,
  "externalId" | "type" | "summary" | "customer" | "reference" | "headers" | "body"
>;

// Saves an event, one delivery for each app it goes to and the job that makes
// each delivery, all or nothing. When this returns, everything is committed. An
// event that is already here is left alone, even when both copies arrive at the
// same moment: the second waits for the first.
export async function saveEvent(
  db: Database,
  queue: Queue,
  source: SourceRow,
  event: NewEvent,
): Promise<{ id: string; isDuplicate: boolean }> {
  const { id: sourceId, projectId, kind, name, secret, isSimulated } = source;
  const addJobs = await queue.open();
  return db.transaction(async (tx) => {
    // The address and the secret work. Unless the secret was replaced since: then
    // this event says nothing about the new one.
    const markConnected = () =>
      tx
        .update(sources)
        .set({ connectedAt: sql`coalesce(${sources.connectedAt}, now())`, lastRefusal: null })
        .where(
          and(
            eq(sources.id, sourceId),
            sql`${sources.secret} is not distinct from ${secret}`,
            or(isNull(sources.connectedAt), isNotNull(sources.lastRefusal)),
          ),
        );

    const [saved] = await tx
      .insert(events)
      .values({ ...event, projectId, sourceId, sourceKind: kind, sourceName: name, isSimulated })
      .onConflictDoNothing({ target: [events.sourceId, events.externalId] })
      .returning({ id: events.id });

    if (!saved) {
      const [first] = await tx
        .select({ id: events.id })
        .from(events)
        .where(and(eq(events.sourceId, sourceId), eq(events.externalId, event.externalId ?? "")));
      if (!first) throw new Error("The event was not saved");
      await markConnected();
      return { id: first.id, isDuplicate: true };
    }

    // Locked, so an app that is deleted right now is either gone already or
    // still there until this is saved.
    const goesTo = await tx
      .select({ appId: apps.id, appName: apps.name })
      .from(routes)
      .innerJoin(apps, eq(apps.id, routes.appId))
      .where(and(eq(routes.sourceId, sourceId), eq(apps.isEnabled, true)))
      .for("key share", { of: apps });
    if (goesTo.length > 0) {
      const added = goesTo.map((app) => ({ ...app, id: randomUUID(), eventId: saved.id, jobId: newJobId() }));
      await tx.insert(deliveries).values(added);
      await addJobs(
        tx,
        added.map(({ id, jobId, appId }) => ({ id: jobId, deliveryId: id, appId, isRetry: false })),
      );
    }

    await markConnected();
    return { id: saved.id, isDuplicate: false };
  });
}

// Someone sending bad events quickly would otherwise write the same row over and over.
const NOTE_EVERY = sql`interval '10 seconds'`;

// Keeps why an event was refused, so the web app can say so. Not when the secret
// was replaced since: the reason may be fixed.
export async function noteRefusal(db: Database, { id, secret }: SourceRow, refusal: Refusal): Promise<void> {
  await db
    .update(sources)
    .set({ lastRefusal: refusal })
    .where(
      and(
        eq(sources.id, id),
        sql`${sources.secret} is not distinct from ${secret}`,
        sql`(${sources.lastRefusal} is null
          or ${sources.lastRefusal}->>'reason' <> ${refusal.reason}
          or (${sources.lastRefusal}->>'at')::timestamptz < now() - ${NOTE_EVERY})`,
      ),
    );
}
