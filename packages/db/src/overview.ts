import { and, asc, desc, eq, gte, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import type { Database } from "./client.ts";
import { firstTries } from "./events.ts";
import { readReasons } from "./incidents.ts";
import { apps, deliveries, deliveryAttempts, events, incidents, projects } from "./schema.ts";

// A delivery has no project of its own. It is reached through its app, so what
// was meant for a deleted one is left out: nobody can do anything about that.
const isMyApp = (ownerId: string) =>
  sql`${apps.projectId} = (select ${projects.id} from ${projects} where ${projects.ownerId} = ${ownerId})`;

const count = (when: ReturnType<typeof sql>) => sql<number>`(count(*) filter (where ${when}))::int`;

// How each app is doing: its deliveries, and what it answered since a moment.
export async function readDestinationHealth(db: Database, ownerId: string, since: Date) {
  // A try since then belongs to a delivery that is open, or ended after it.
  const isRecent = and(isMyApp(ownerId), or(ne(deliveries.state, "delivered"), gte(deliveries.finishedAt, since)));
  // Without a length, a worker stopped in the middle. That says nothing about the app.
  const isAnswered = and(isRecent, gte(deliveryAttempts.startedAt, since), isNotNull(deliveryAttempts.durationMs));

  // An app that is disabled gets nothing, so nothing is being retried there.
  const isRetrying = sql`${deliveries.state} = 'retrying' and ${apps.isEnabled}`;
  const [counts, answers, last] = await Promise.all([
    db
      .select({
        id: apps.id,
        needsYou: count(sql`${deliveries.state} = 'failed'`),
        retrying: count(isRetrying),
        waiting: count(sql`${deliveries.state} not in ('failed', 'delivered') and not (${isRetrying})`),
        delivered: count(sql`${deliveries.state} = 'delivered'`),
      })
      .from(deliveries)
      .innerJoin(apps, eq(apps.id, deliveries.appId))
      .where(isRecent)
      .groupBy(apps.id),
    db
      .select({
        id: apps.id,
        tries: sql<number>`count(*)::int`,
        accepted: count(sql`${deliveryAttempts.responseStatus} between 200 and 299`),
        typicalMs: sql<number | null>`percentile_cont(0.5) within group (order by ${deliveryAttempts.durationMs}) filter (where ${deliveryAttempts.responseStatus} is not null)`,
      })
      .from(deliveryAttempts)
      .innerJoin(deliveries, eq(deliveries.id, deliveryAttempts.deliveryId))
      .innerJoin(apps, eq(apps.id, deliveries.appId))
      .where(isAnswered)
      .groupBy(apps.id),
    db
      .selectDistinctOn([apps.id], {
        id: apps.id,
        startedAt: deliveryAttempts.startedAt,
        durationMs: sql<number>`${deliveryAttempts.durationMs}`,
        responseStatus: deliveryAttempts.responseStatus,
        responseBody: deliveryAttempts.responseBody,
        error: deliveryAttempts.error,
      })
      .from(deliveryAttempts)
      .innerJoin(deliveries, eq(deliveries.id, deliveryAttempts.deliveryId))
      .innerJoin(apps, eq(apps.id, deliveries.appId))
      .where(isAnswered)
      .orderBy(asc(apps.id), desc(deliveryAttempts.startedAt)),
  ]);
  return counts.map((each) => ({
    ...each,
    answers: answers.find(({ id }) => id === each.id),
    last: last.find(({ id }) => id === each.id),
  }));
}

export type DestinationHealthRow = Awaited<ReturnType<typeof readDestinationHealth>>[number];

// One that is not over. When its app was deleted, it can never end.
export const isOpenIncident = and(isNull(incidents.resolvedAt), isNotNull(incidents.appId));

export async function readOpenIncidents(db: Database, ownerId: string, limit: number) {
  const needsYou = count(sql`${deliveries.state} = 'failed'`);
  const rows = await db
    .select({
      id: incidents.id,
      destination: apps.name,
      startedAt: incidents.startedAt,
      acceptedAt: incidents.acceptedAt,
      affected: sql<number>`count(*)::int`,
      waiting: count(sql`${deliveries.state} not in ('failed', 'delivered')`),
      needsYou,
      isSimulated: sql<boolean>`bool_and(${events.isSimulated})`,
      total: sql<number>`(count(*) over ())::int`,
      ...firstTries,
    })
    .from(incidents)
    .innerJoin(apps, eq(apps.id, incidents.appId))
    .innerJoin(deliveries, eq(deliveries.incidentId, incidents.id))
    .innerJoin(events, eq(events.id, deliveries.eventId))
    .where(and(isMyApp(ownerId), isOpenIncident))
    .groupBy(incidents.id, apps.id)
    .orderBy(sql`${needsYou} > 0 desc`, desc(incidents.startedAt), asc(incidents.id))
    .limit(limit);
  // The most common reason of each comes first.
  const reasons = rows.length > 0 ? await readReasons(db, rows.map(({ id }) => id)) : [];
  return { rows: rows.map((row) => ({ ...row, reason: reasons.find(({ incidentId }) => incidentId === row.id) })), total: rows[0]?.total ?? 0 };
}
