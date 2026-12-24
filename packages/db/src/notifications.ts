// Reading notifications. They are recorded in outages.ts.
import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "./client.ts";
import { isOpenIncident } from "./overview.ts";
import { apps, deliveries, events, incidents, notifications, projects } from "./schema.ts";

const myProject = (ownerId: string) => sql`(select ${projects.id} from ${projects} where ${projects.ownerId} = ${ownerId})`;

const isMine = (ownerId: string) => eq(notifications.projectId, myProject(ownerId));

export async function readNotifications(db: Database, ownerId: string, limit: number) {
  const items = await db
    .select({
      id: notifications.id,
      kind: notifications.kind,
      createdAt: notifications.createdAt,
      readAt: notifications.readAt,
      incidentId: notifications.incidentId,
      destination: sql<string>`coalesce(${apps.name}, ${incidents.appName})`,
    })
    .from(notifications)
    .innerJoin(incidents, eq(incidents.id, notifications.incidentId))
    .leftJoin(apps, eq(apps.id, incidents.appId))
    .where(isMine(ownerId))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(limit);

  // Several can be about one incident, so its deliveries are counted once.
  const counts =
    items.length > 0
      ? await db
          .select({
            incidentId: deliveries.incidentId,
            affected: count(),
            arrived: sql<number>`(count(*) filter (where ${deliveries.state} = 'delivered'))::int`,
            needsYou: sql<number>`(count(*) filter (where ${deliveries.state} = 'failed' and ${deliveries.appId} is not null))::int`,
            isSimulated: sql<boolean>`bool_and(${events.isSimulated})`,
          })
          .from(deliveries)
          .innerJoin(events, eq(events.id, deliveries.eventId))
          .where(inArray(deliveries.incidentId, [...new Set(items.map(({ incidentId }) => incidentId))]))
          .groupBy(deliveries.incidentId)
      : [];
  return items.map((item) => ({ ...item, counts: counts.find(({ incidentId }) => incidentId === item.incidentId) }));
}

export async function countOpen(db: Database, ownerId: string) {
  const isMyApp = eq(apps.projectId, myProject(ownerId));
  const [[unread], [needsYou], [open]] = await Promise.all([
    db.select({ amount: count() }).from(notifications).where(and(isMine(ownerId), isNull(notifications.readAt))),
    db
      .select({ amount: count() })
      .from(deliveries)
      .innerJoin(apps, eq(apps.id, deliveries.appId))
      .where(and(isMyApp, sql`${deliveries.state} = 'failed'`)),
    db.select({ amount: count() }).from(incidents).innerJoin(apps, eq(apps.id, incidents.appId)).where(and(isMyApp, isOpenIncident)),
  ]);
  return { unread: unread?.amount ?? 0, needsYou: needsYou?.amount ?? 0, incidents: open?.amount ?? 0 };
}

// All of them without a list. The ids of someone else are left as they are.
export async function markRead(db: Database, ownerId: string, ids?: string[]): Promise<void> {
  await db
    .update(notifications)
    .set({ readAt: sql`now()` })
    .where(and(isMine(ownerId), isNull(notifications.readAt), ids && inArray(notifications.id, ids)));
}
