import type { NotificationKind } from "@relaymark/shared";
import { and, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { apps } from "./schema.ts";
import { deliveries, incidents, notifications } from "./schema.ts";
import type { Transaction } from "./setup.ts";

// Groups failures into incidents while they happen, in the transaction that saves
// each answer. The rules are fixed, so the same failures always give the same
// incidents:
//
// 1. A failure joins the open incident of its app. Without one, it starts one.
// 2. An incident takes no new events once the app has accepted something and has
//    not failed for a while. What fails after that is another outage.
// 3. It is resolved when every delivery that failed in it has arrived.
// 4. When the app accepts something while others in it still have long to wait,
//    those are tried at once. That happens once, so an app that always refuses one
//    kind of event does not get it over and over.
const SAME_OUTAGE = sql`interval '30 minutes'`;

// Shorter waits are over soon anyway. An app that is about to fail often accepts a
// few events first, and those must not use up the one time it matters.
const LONG_WAIT = sql`interval '1 minute'`;

// One failure can be a hiccup. From here on, someone should hear about it.
const OUTAGE_DELIVERIES = 3;
const OUTAGE_ATTEMPTS = 3;

type App = typeof apps.$inferSelect;
type Delivery = typeof deliveries.$inferSelect;

// Several deliveries of one app end at the same moment. Each has to see what the
// others did, or two of them would start two incidents, and the last two to
// arrive would each think that the other one is still missing.
const takeTurns = (tx: Transaction, appId: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${appId}, 0))`);

// Says it once for each incident. "again" brings back one that was read, for
// when it became true a second time.
async function notify(tx: Transaction, { projectId }: App, incidentId: string, kind: NotificationKind, again = false) {
  const added = tx.insert(notifications).values({ projectId, incidentId, kind });
  const target = [notifications.incidentId, notifications.kind];
  if (!again) return added.onConflictDoNothing({ target });
  return added.onConflictDoUpdate({
    target,
    set: { createdAt: sql`now()`, readAt: null },
    setWhere: sql`${notifications.readAt} is not null`,
  });
}

async function findOrStartIncident(tx: Transaction, app: App, now: Date): Promise<string> {
  const [open] = await tx
    .select({ id: incidents.id })
    .from(incidents)
    .where(
      and(
        eq(incidents.appId, app.id),
        isNull(incidents.resolvedAt),
        or(isNull(incidents.acceptedAt), sql`${incidents.lastFailedAt} > ${now.toISOString()}::timestamptz - ${SAME_OUTAGE}`),
      ),
    )
    .orderBy(desc(incidents.startedAt))
    .limit(1);
  if (open) return open.id;
  const [started] = await tx
    .insert(incidents)
    .values({ projectId: app.projectId, appId: app.id, appName: app.name, startedAt: now, lastFailedAt: now })
    .returning({ id: incidents.id });
  if (!started) throw new Error("The incident was not saved");
  return started.id;
}

// Call it with the delivery as it was before this failure, and its row locked.
export async function recordFailure(tx: Transaction, delivery: Delivery, app: App, now: Date, hasGivenUp: boolean): Promise<void> {
  await takeTurns(tx, app.id);
  const incidentId = delivery.incidentId ?? (await findOrStartIncident(tx, app, now));
  // The app may have accepted another event while this answer waited to be saved.
  const at = sql`${now.toISOString()}::timestamptz`;
  await tx
    .update(incidents)
    .set({
      lastFailedAt: sql`greatest(${incidents.lastFailedAt}, ${at})`,
      acceptedAt: sql`case when ${incidents.acceptedAt} > ${at} then ${incidents.acceptedAt} end`,
    })
    .where(eq(incidents.id, incidentId));
  if (!delivery.incidentId) await tx.update(deliveries).set({ incidentId }).where(eq(deliveries.id, delivery.id));

  const failed = await tx
    .select({ id: deliveries.id })
    .from(deliveries)
    .where(eq(deliveries.incidentId, incidentId))
    .limit(OUTAGE_DELIVERIES);
  const isOutage = failed.length >= OUTAGE_DELIVERIES || delivery.attempts - delivery.earlierAttempts >= OUTAGE_ATTEMPTS;
  if (isOutage) await notify(tx, app, incidentId, "outage");
  if (hasGivenUp) await notify(tx, app, incidentId, "needs-you", true);
}

// Says of these incidents that everything in them is tried at once, if some of it
// has long to wait and that did not happen before. Returns which ones.
async function markHurried(tx: Transaction, ids: string[], now: Date): Promise<string[]> {
  if (ids.length === 0) return [];
  const hasLongToWait = sql`exists (select 1 from ${deliveries}
    where ${deliveries.incidentId} = ${incidents.id} and ${deliveries.state} = 'retrying'
      and ${deliveries.nextAttemptAt} > ${now.toISOString()}::timestamptz + ${LONG_WAIT})`;
  const marked = await tx
    .update(incidents)
    .set({ hurriedAt: now })
    .where(and(inArray(incidents.id, ids), isNull(incidents.hurriedAt), hasLongToWait))
    .returning({ id: incidents.id });
  return marked.map(({ id }) => id);
}

// Call it after the delivery was saved as delivered. Returns the incidents of
// which everything that waits should be tried now.
export async function recordArrival(tx: Transaction, { incidentId }: Delivery, app: App, now: Date): Promise<string[]> {
  // Any event that arrives says that the app works again, also one that never failed.
  const isFirst = and(eq(incidents.appId, app.id), isNull(incidents.resolvedAt), isNull(incidents.acceptedAt), lt(incidents.lastFailedAt, now));
  const [open] = await tx.select({ id: incidents.id }).from(incidents).where(isFirst).limit(1);
  if (!open && !incidentId) return [];

  await takeTurns(tx, app.id);
  const recovering = await tx.update(incidents).set({ acceptedAt: now }).where(isFirst).returning({ id: incidents.id });
  const hurried = await markHurried(
    tx,
    recovering.map(({ id }) => id),
    now,
  );
  if (!incidentId) return hurried;

  const [missing] = await tx
    .select({ id: deliveries.id })
    .from(deliveries)
    .where(and(eq(deliveries.incidentId, incidentId), sql`${deliveries.state} <> 'delivered'`))
    .limit(1);
  if (missing) return hurried;
  await tx.update(incidents).set({ resolvedAt: now }).where(eq(incidents.id, incidentId));
  const [told] = await tx.select({ id: notifications.id }).from(notifications).where(eq(notifications.incidentId, incidentId)).limit(1);
  if (told) await notify(tx, app, incidentId, "resolved");
  return hurried;
}
