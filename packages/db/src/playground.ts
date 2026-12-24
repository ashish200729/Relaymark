import { DELIVERY_STATUSES, type DeliveryStatus, type SourceKind, type TestAppBehaviour } from "@relaymark/shared";
import { and, count, eq, isNotNull, isNull, min, sql } from "drizzle-orm";
import type { Database } from "./client.ts";
import type { SourceRow } from "./connections.ts";
import { deliveryStatus, isMine } from "./events.ts";
import { apps, deliveries, events, routes, sources } from "./schema.ts";
import { changeProject, newToken } from "./setup.ts";

// The playground has a source of each kind and two test apps, so an event goes to
// two places. Its apps are the ones its sources go to: nothing else marks them.
export const PLAYGROUND_APPS = ["Test shop", "Test emails"];

// A part of its own, because Drizzle leaves out the table names in a column that is
// written in one piece.
const getsSimulated = sql`exists (
  select 1 from ${routes} inner join ${sources} on ${sources.id} = ${routes.sourceId}
  where ${routes.appId} = ${apps.id} and ${sources.isSimulated}
)`;
export const isOfPlayground = sql<boolean>`(${getsSimulated})`;

export interface PlaygroundSource {
  id: string;
  kind: SourceKind;
  name: string;
  // Encrypted, like any other.
  secret: string | null;
}

// Makes what the playground needs and does not have yet, and returns its sources.
// What is new is connected to everything. A pair that someone disconnected stays
// that way. Nothing when setup is not finished.
export function preparePlayground(db: Database, ownerId: string, wanted: PlaygroundSource[]): Promise<SourceRow[] | undefined> {
  return changeProject(db, ownerId, async (tx, { id: projectId, setupFinishedAt }) => {
    if (!setupFinishedAt) return undefined;

    const existing = await tx
      .select()
      .from(sources)
      .where(and(eq(sources.projectId, projectId), eq(sources.isSimulated, true)));
    const missing = wanted.filter(({ kind }) => !existing.some((source) => source.kind === kind));
    const added =
      missing.length > 0
        ? await tx
            .insert(sources)
            .values(missing.map((source) => ({ ...source, projectId, token: newToken(), isSimulated: true })))
            .returning()
        : [];

    const testApps = await tx
      .select({ id: apps.id, name: apps.name, isOfPlayground })
      .from(apps)
      .where(and(eq(apps.projectId, projectId), isNull(apps.url)));
    const connected = testApps.filter((app) => app.isOfPlayground);
    const names = PLAYGROUND_APPS.filter((name) => !connected.some((app) => app.name === name)).slice(
      0,
      Math.max(0, PLAYGROUND_APPS.length - connected.length),
    );
    // One that was disconnected from everything is taken back instead of made again.
    const found = names.flatMap((name) => testApps.find((app) => app.name === name) ?? []);
    const unknown = names.filter((name) => !found.some((app) => app.name === name));
    const made =
      unknown.length > 0
        ? await tx
            .insert(apps)
            // A moment apart, because they are listed by age.
            .values(unknown.map((name, index) => ({ projectId, name, createdAt: sql`now() + ${index} * interval '1 millisecond'` })))
            .returning({ id: apps.id })
        : [];

    const pairs = [
      ...added.flatMap((source) => connected.map((app) => ({ sourceId: source.id, appId: app.id }))),
      ...[...existing, ...added].flatMap((source) => [...found, ...made].map((app) => ({ sourceId: source.id, appId: app.id }))),
    ];
    if (pairs.length > 0) await tx.insert(routes).values(pairs).onConflictDoNothing();
    return [...existing, ...added];
  });
}

const noDeliveries = () => Object.fromEntries(DELIVERY_STATUSES.map((status) => [status, 0])) as Record<DeliveryStatus, number>;

// How many deliveries of simulated events there are of each status, for each app.
export async function countSimulated(db: Database, ownerId: string) {
  const simulated = and(isMine(ownerId), eq(events.isSimulated, true));
  const [[total], rows] = await Promise.all([
    db.select({ events: count() }).from(events).where(simulated),
    db
      .select({ appId: deliveries.appId, status: deliveryStatus, amount: count(), nextAttemptAt: min(deliveries.nextAttemptAt) })
      .from(deliveries)
      .innerJoin(events, eq(events.id, deliveries.eventId))
      .where(and(simulated, isNotNull(deliveries.appId)))
      .groupBy(deliveries.appId, deliveryStatus),
  ]);
  const byApp = new Map<string, { deliveries: Record<DeliveryStatus, number>; nextAttemptAt: Date | null }>();
  for (const { appId, status, amount, nextAttemptAt } of rows) {
    if (!appId) continue;
    const app = byApp.get(appId) ?? { deliveries: noDeliveries(), nextAttemptAt: null };
    app.deliveries[status] = amount;
    app.nextAttemptAt ??= nextAttemptAt;
    byApp.set(appId, app);
  }
  return { events: total?.events ?? 0, apps: [...byApp].map(([id, app]) => ({ id, ...app })) };
}

// How a test app answers right now. Nothing for one that is gone, or that has an
// address of its own.
export async function readBehaviour(db: Database, appId: string): Promise<TestAppBehaviour | undefined> {
  const [app] = await db
    .select({ behaviour: apps.behaviour })
    .from(apps)
    .where(and(eq(apps.id, appId), isNull(apps.url)));
  return app?.behaviour;
}
