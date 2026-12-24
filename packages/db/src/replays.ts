import { and, asc, count, countDistinct, desc, eq, gt, inArray, sql, type SQL } from "drizzle-orm";
import type { Database } from "./client.ts";
import { canSendAgain, restartDeliveries } from "./deliveries.ts";
import { firstTries, isMine, matches, sourceName, type EventQuery } from "./events.ts";
import type { Queue } from "./queue.ts";
import { apps, deliveries, deliveryAttempts, events, projects, replays, sources } from "./schema.ts";

export interface DeliveryFilter extends Pick<EventQuery, "sourceId" | "destinationId" | "incidentId" | "search" | "from" | "to"> {
  status?: "needs-you" | "retrying";
}

export type DeliverySelection =
  | { deliveryIds: string[] }
  | { eventIds: string[]; destinationId?: string }
  | { filter: DeliveryFilter };

const statesOf = { "needs-you": "failed", retrying: "retrying" } as const;

// The deliveries someone means, and only theirs. The id of someone else finds
// nothing, like one that does not exist.
function isChosen(db: Database, ownerId: string, selection: DeliverySelection): SQL | undefined {
  const isOfEvent = (query: Partial<EventQuery>) =>
    inArray(
      deliveries.eventId,
      db
        .select({ id: events.id })
        .from(events)
        .leftJoin(sources, eq(sources.id, events.sourceId))
        .where(and(isMine(ownerId), ...matches(query))),
    );
  const goesTo = (destinationId: string | undefined) => (destinationId ? eq(deliveries.appId, destinationId) : undefined);

  if ("deliveryIds" in selection) return and(isOfEvent({}), inArray(deliveries.id, selection.deliveryIds));
  if ("eventIds" in selection) {
    return and(isOfEvent({}), inArray(deliveries.eventId, selection.eventIds), goesTo(selection.destinationId));
  }
  // An event can have several deliveries, so these two are about the delivery.
  const { destinationId, incidentId, status, ...query } = selection.filter;
  return and(
    isOfEvent(query),
    goesTo(destinationId),
    incidentId ? eq(deliveries.incidentId, incidentId) : undefined,
    status ? eq(deliveries.state, statesOf[status]) : undefined,
  );
}

// What a replay of this selection would send, without changing anything.
export async function previewReplay(db: Database, ownerId: string, selection: DeliverySelection) {
  const where = and(canSendAgain, isChosen(db, ownerId, selection));
  const [destinations, [total]] = await Promise.all([
    db
      .select({ id: apps.id, name: apps.name, isEnabled: apps.isEnabled, deliveries: count() })
      .from(deliveries)
      .innerJoin(apps, eq(apps.id, deliveries.appId))
      .where(where)
      .groupBy(apps.id)
      .orderBy(desc(count()), asc(apps.name)),
    db
      .select({ events: countDistinct(deliveries.eventId) })
      .from(deliveries)
      .innerJoin(apps, eq(apps.id, deliveries.appId))
      .where(and(eq(apps.isEnabled, true), where)),
  ]);
  return { destinations, events: total?.events ?? 0 };
}

// Saves the replay, starts its deliveries from the beginning and queues it, all
// or nothing. Returns nothing when there was nothing left to send.
export async function startReplay(db: Database, queue: Queue, ownerId: string, selection: DeliverySelection): Promise<string | undefined> {
  const addBatch = await queue.openBatches();
  return db.transaction(async (tx) => {
    // One at a time for each project. Two that want the same deliveries, but find
    // them in another order, would otherwise wait for each other forever.
    const [project] = await tx.select({ id: projects.id }).from(projects).where(eq(projects.ownerId, ownerId)).for("no key update");
    if (!project) return undefined;
    const [replay] = await tx.insert(replays).values({ projectId: project.id, total: 0 }).returning({ id: replays.id });
    if (!replay) throw new Error("The replay was not saved");

    const isThis = eq(replays.id, replay.id);
    const total = await restartDeliveries(tx, replay.id, isChosen(db, ownerId, selection));
    if (total === 0) {
      await tx.delete(replays).where(isThis);
      return undefined;
    }
    await tx.update(replays).set({ total }).where(isThis);
    await addBatch(tx, { replayId: replay.id });
    return replay.id;
  });
}

const amountOf = (condition: SQL) => sql<number>`(count(*) filter (where ${condition}))::int`;
const isFirstTry = sql`${deliveries.attempts} - ${deliveries.earlierAttempts} <= 1`;

// How far a replay is. Without an id, the last one that sent more than one.
export async function readReplay(db: Database, ownerId: string, replayId?: string) {
  const [found] = await db
    .select({ id: replays.id, total: replays.total, at: replays.createdAt })
    .from(replays)
    .innerJoin(projects, eq(projects.id, replays.projectId))
    .where(and(eq(projects.ownerId, ownerId), replayId ? eq(replays.id, replayId) : gt(replays.total, 1)))
    .orderBy(desc(replays.createdAt))
    .limit(1);
  if (!found) return undefined;
  const [progress] = await db
    .select({
      waiting: amountOf(sql`${deliveries.state} in ('pending', 'delivering') and ${isFirstTry} and ${deliveries.appId} is not null`),
      delivered: amountOf(sql`${deliveries.state} = 'delivered'`),
      retrying: amountOf(
        sql`(${deliveries.state} = 'retrying' or (${deliveries.state} = 'delivering' and not ${isFirstTry})) and ${deliveries.appId} is not null`,
      ),
      needsYou: amountOf(sql`${deliveries.state} = 'failed' and ${deliveries.appId} is not null`),
      ...firstTries,
    })
    .from(deliveries)
    .leftJoin(apps, eq(apps.id, deliveries.appId))
    .where(eq(deliveries.replayId, found.id));
  return progress && { ...found, ...progress };
}

export type ReplayRow = NonNullable<Awaited<ReturnType<typeof readReplay>>>;

// The deliveries that Relaymark gave up on, the last one first, and what stopped
// them at each destination.
export async function listAttention(db: Database, ownerId: string, filter: Omit<DeliveryFilter, "status">, limit: number) {
  const where = isChosen(db, ownerId, { filter: { ...filter, status: "needs-you" } });
  const isLastAttempt = and(eq(deliveryAttempts.deliveryId, deliveries.id), eq(deliveryAttempts.number, deliveries.attempts));
  const answer = { responseStatus: deliveryAttempts.responseStatus, error: deliveryAttempts.error };
  const [items, reasons] = await Promise.all([
    db
      .select({
        deliveryId: deliveries.id,
        eventId: events.id,
        summary: events.summary,
        type: events.type,
        kind: events.sourceKind,
        sourceName,
        isSimulated: events.isSimulated,
        receivedAt: events.receivedAt,
        destinationId: apps.id,
        destination: apps.name,
        isDestinationEnabled: apps.isEnabled,
        incidentId: deliveries.incidentId,
        attempts: deliveries.attempts,
        finishedAt: deliveries.finishedAt,
        lastAttemptAt: deliveryAttempts.startedAt,
        responseBody: deliveryAttempts.responseBody,
        ...answer,
      })
      .from(deliveries)
      .innerJoin(apps, eq(apps.id, deliveries.appId))
      .innerJoin(events, eq(events.id, deliveries.eventId))
      .leftJoin(sources, eq(sources.id, events.sourceId))
      .leftJoin(deliveryAttempts, isLastAttempt)
      .where(where)
      .orderBy(sql`${deliveries.finishedAt} desc nulls last`, desc(deliveries.id))
      .limit(limit),
    db
      .select({
        destinationId: apps.id,
        destination: apps.name,
        isDestinationEnabled: apps.isEnabled,
        deliveries: count(),
        incidentIds: sql<string[]>`array_remove(array_agg(distinct ${deliveries.incidentId}), null)`,
        ...answer,
      })
      .from(deliveries)
      .innerJoin(apps, eq(apps.id, deliveries.appId))
      .leftJoin(deliveryAttempts, isLastAttempt)
      .where(where)
      .groupBy(apps.id, deliveryAttempts.responseStatus, deliveryAttempts.error)
      .orderBy(desc(count()), asc(apps.name)),
  ]);
  return { items, reasons };
}

export type AttentionRow = Awaited<ReturnType<typeof listAttention>>["items"][number];
