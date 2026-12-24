import type { IncidentStatus } from "@relaymark/shared";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "./client.ts";
import { firstTries } from "./events.ts";
import { apps, deliveries, deliveryAttempts, events, incidents, OPEN_STATES, projects, replays } from "./schema.ts";
import type { Transaction } from "./setup.ts";

// Reading incidents. They are recorded in outages.ts. Every number is counted
// here from the deliveries and their attempts, so none can be out of date.

const isMine = (ownerId: string) =>
  sql`${incidents.projectId} = (select ${projects.id} from ${projects} where ${projects.ownerId} = ${ownerId})`;

// Something can still happen: its app is there, and not everything has arrived.
const isOpen = sql<boolean>`(${incidents.resolvedAt} is null and ${incidents.appId} is not null)`;

const listed = {
  id: incidents.id,
  status: sql<IncidentStatus>`case
    when ${incidents.resolvedAt} is not null then 'resolved'
    when ${incidents.appId} is null then 'closed'
    when ${incidents.acceptedAt} is null then 'active'
    else 'recovering'
  end`,
  destinationId: incidents.appId,
  // What the app is called now, or was called when it was deleted.
  destination: sql<string>`coalesce(${apps.name}, ${incidents.appName})`,
  startedAt: incidents.startedAt,
  lastFailedAt: incidents.lastFailedAt,
  acceptedAt: incidents.acceptedAt,
  resolvedAt: incidents.resolvedAt,
};

const amount = (where: ReturnType<typeof sql>) => sql<number>`(count(*) filter (where ${where}))::int`;
const isDelivered = sql`${deliveries.state} = 'delivered'`;
// A delivery whose app was deleted has nowhere to go, so nobody is waiting for it.
const hasApp = sql`${deliveries.appId} is not null`;

const countDeliveries = (tx: Transaction, incidentIds: string[]) =>
  tx
    .select({
      incidentId: deliveries.incidentId,
      affected: count(),
      recoveredAutomatically: amount(sql`${isDelivered} and ${deliveries.replayId} is null`),
      recoveredManually: amount(sql`${isDelivered} and ${deliveries.replayId} is not null`),
      waiting: amount(sql`${deliveries.state} in ${OPEN_STATES} and ${hasApp}`),
      needsYou: amount(sql`${deliveries.state} = 'failed' and ${hasApp}`),
      customers: sql<number>`count(distinct ${events.customer})::int`,
      isSimulated: sql<boolean>`bool_and(${events.isSimulated})`,
      ...firstTries,
    })
    .from(deliveries)
    .innerJoin(events, eq(events.id, deliveries.eventId))
    .leftJoin(apps, eq(apps.id, deliveries.appId))
    .where(inArray(deliveries.incidentId, incidentIds))
    .groupBy(deliveries.incidentId);

const hasFailed = sql`(${deliveryAttempts.error} is not null or ${deliveryAttempts.responseStatus} not between 200 and 299)`;
// One without a length was cut off when Relaymark stopped. That says nothing about the app.
const wasAnswered = sql`${deliveryAttempts.durationMs} is not null`;

// What the app answered, the most common first. Answers with the same status are
// one reason, whatever was in them.
export async function readReasons(tx: Pick<Database, "select">, incidentIds: string[]) {
  const reasons = tx
    .select({
      incidentId: deliveries.incidentId,
      deliveries: sql<number>`count(distinct ${deliveries.id})::int`.as("reason_deliveries"),
      latestId: sql<string>`(array_agg(${deliveryAttempts.id} order by ${deliveryAttempts.startedAt} desc))[1]`.as("latest_id"),
      since: sql`min(${deliveryAttempts.startedAt})`.as("since"),
    })
    .from(deliveryAttempts)
    .innerJoin(deliveries, eq(deliveries.id, deliveryAttempts.deliveryId))
    .where(and(inArray(deliveries.incidentId, incidentIds), hasFailed, wasAnswered))
    .groupBy(deliveries.incidentId, deliveryAttempts.responseStatus, deliveryAttempts.error)
    .as("reasons");
  return tx
    .select({
      incidentId: reasons.incidentId,
      deliveries: reasons.deliveries,
      status: deliveryAttempts.responseStatus,
      body: deliveryAttempts.responseBody,
      error: deliveryAttempts.error,
    })
    .from(reasons)
    .innerJoin(deliveryAttempts, eq(deliveryAttempts.id, reasons.latestId))
    .orderBy(desc(reasons.deliveries), asc(reasons.since));
}

const nothingCounted = {
  affected: 0,
  recoveredAutomatically: 0,
  recoveredManually: 0,
  waiting: 0,
  needsYou: 0,
  customers: 0,
  isSimulated: false,
  nextAttemptAt: null,
  triesUntil: null,
};

async function addNumbers<Row extends { id: string }>(tx: Transaction, rows: Row[]) {
  if (rows.length === 0) return [];
  const ids = rows.map(({ id }) => id);
  const counts = await countDeliveries(tx, ids);
  const reasons = await readReasons(tx, ids);
  return rows.map((row) => ({
    ...row,
    ...(counts.find(({ incidentId }) => incidentId === row.id) ?? nothingCounted),
    reasons: reasons.filter(({ incidentId }) => incidentId === row.id),
  }));
}

const readRows = (tx: Transaction, where: ReturnType<typeof and>, limit: number) =>
  tx
    .select(listed)
    .from(incidents)
    .leftJoin(apps, eq(apps.id, incidents.appId))
    .where(where)
    .orderBy(desc(isOpen), desc(incidents.startedAt), desc(incidents.id))
    .limit(limit);

// Everything in it is read at the same moment, so the numbers add up while events arrive.
const atOneMoment = <Result>(db: Database, read: (tx: Transaction) => Promise<Result>) =>
  db.transaction(read, { isolationLevel: "repeatable read", accessMode: "read only" });

export interface IncidentQuery {
  // The last incident of the page before.
  beforeId?: string;
  limit: number;
}

export const listIncidents = (db: Database, ownerId: string, { beforeId, limit }: IncidentQuery) =>
  atOneMoment(db, async (tx) => {
    const isBefore = sql`(${isOpen}, ${incidents.startedAt}, ${incidents.id}) < (
      select before.resolved_at is null and before.app_id is not null, before.started_at, before.id
      from ${incidents} before where before.id = ${beforeId} and before.project_id = ${incidents.projectId})`;
    // One more than asked for says whether there are others.
    const rows = await readRows(tx, and(isMine(ownerId), beforeId ? isBefore : undefined), limit + 1);
    const [counts] = await tx
      .select({ total: count(), open: amount(isOpen) })
      .from(incidents)
      .where(isMine(ownerId));
    const [waiting] = await tx
      .select({ needsYou: count() })
      .from(deliveries)
      .innerJoin(incidents, eq(incidents.id, deliveries.incidentId))
      .where(and(isMine(ownerId), isOpen, sql`${deliveries.state} = 'failed'`, hasApp));
    return {
      incidents: await addNumbers(tx, rows.slice(0, limit)),
      hasMore: rows.length > limit,
      total: counts?.total ?? 0,
      open: counts?.open ?? 0,
      needsYou: waiting?.needsYou ?? 0,
    };
  });

export type IncidentRow = Awaited<ReturnType<typeof listIncidents>>["incidents"][number];

// When each delivery failed for the first time.
const firstFailures = (tx: Transaction, incidentId: string) =>
  tx
    .select({
      eventId: deliveries.eventId,
      at: sql<Date>`min(${deliveryAttempts.startedAt} + make_interval(secs => coalesce(${deliveryAttempts.durationMs}, 0) / 1000.0))`.as("at"),
    })
    .from(deliveries)
    .innerJoin(deliveryAttempts, eq(deliveryAttempts.deliveryId, deliveries.id))
    .where(and(eq(deliveries.incidentId, incidentId), hasFailed))
    .groupBy(deliveries.id)
    .as("first_failures");

async function readFirstEvent(tx: Transaction, incidentId: string) {
  const failures = firstFailures(tx, incidentId);
  const [first] = await tx
    .select({ summary: events.summary, type: events.type })
    .from(failures)
    .innerJoin(events, eq(events.id, failures.eventId))
    .orderBy(asc(failures.at), asc(events.receivedAt), asc(events.id))
    .limit(1);
  return first;
}

async function readGivenUp(tx: Transaction, incidentId: string) {
  const [row] = await tx
    .select({
      deliveries: count(),
      from: sql<Date | null>`min(${deliveries.finishedAt})`.mapWith(deliveries.finishedAt),
      until: sql<Date | null>`max(${deliveries.finishedAt})`.mapWith(deliveries.finishedAt),
    })
    .from(deliveries)
    .where(and(eq(deliveries.incidentId, incidentId), sql`${deliveries.state} = 'failed'`, hasApp));
  return row;
}

// Each minute in which someone sent some of them again.
function readReplays(tx: Transaction, incidentId: string) {
  const ofIncident = eq(deliveries.incidentId, incidentId);
  const sentAgain = tx
    .select({ deliveryId: deliveries.id, replayId: deliveries.replayId })
    .from(deliveries)
    .where(ofIncident)
    .union(
      tx
        .select({ deliveryId: deliveries.id, replayId: deliveryAttempts.replayId })
        .from(deliveries)
        .innerJoin(deliveryAttempts, eq(deliveryAttempts.deliveryId, deliveries.id))
        .where(ofIncident),
    )
    .as("sent_again");
  return tx
    .select({
      at: sql<Date>`min(${replays.createdAt})`.mapWith(replays.createdAt),
      deliveries: sql<number>`count(distinct ${sentAgain.deliveryId})::int`,
    })
    .from(sentAgain)
    .innerJoin(replays, eq(replays.id, sentAgain.replayId))
    .groupBy(sql`date_trunc('minute', ${replays.createdAt})`)
    .orderBy(asc(sql`min(${replays.createdAt})`));
}

// The time of the incident is cut into this many equal parts.
const PARTS = 59;

// How many had failed and how many had arrived by the end of each part. It starts
// with a failure, because that is what started the incident. While it is open, it
// ends a while after the last change: a few events that wait for a day would
// otherwise leave the outage itself too small to see.
async function readProgress(tx: Transaction, incidentId: string) {
  const failures = firstFailures(tx, incidentId);
  const { rows } = await tx.execute<{ at: number; affected: number; recovered: number }>(sql`
    with changes as (
      select ${failures.at} as at, 1 as failed, 0 as arrived from ${failures}
      union all
      select ${deliveries.finishedAt}, 0, 1 from ${deliveries} where ${deliveries.incidentId} = ${incidentId} and ${isDelivered}
    ),
    bounds as (
      select ${incidents.startedAt} as starts_at,
        coalesce(${incidents.resolvedAt}, least(now(), last_at + greatest((last_at - ${incidents.startedAt}) / 4, interval '30 minutes'))) as ends_at
      from ${incidents} cross join (select max(at) as last_at from changes) as latest
      where ${incidents.id} = ${incidentId}
    ),
    parts as (
      select starts_at, greatest(extract(epoch from ends_at - starts_at) / ${PARTS}::numeric, 0.001) as seconds from bounds
    ),
    moments as (
      select * from changes union all select unnest(array[starts_at, ends_at]), 0, 0 from bounds
    ),
    counted as (
      select least(${PARTS}::int, greatest(0, ceil(extract(epoch from at - starts_at) / seconds)))::int as part,
        sum(failed) as failed, sum(arrived) as arrived
      from moments cross join parts
      group by 1
    )
    select ((extract(epoch from starts_at) + part * seconds) * 1000)::float8 as at,
      greatest(1, sum(failed) over (order by part))::int as affected,
      (sum(arrived) over (order by part))::int as recovered
    from counted cross join parts
    order by part`);
  return rows.map(({ at, ...row }) => ({ ...row, at: new Date(at) }));
}

// When the app accepted events again. It may have failed since. That it worked for
// a while still happened.
async function readAcceptedAt(tx: Transaction, incidentId: string) {
  const [row] = await tx
    .select({ acceptedAt: incidents.acceptedAt, hurriedAt: incidents.hurriedAt })
    .from(incidents)
    .where(eq(incidents.id, incidentId));
  return row?.acceptedAt ?? row?.hurriedAt ?? null;
}

// One incident with everything about it, or nothing when it is not theirs.
export const readIncident = (db: Database, ownerId: string, incidentId: string) =>
  atOneMoment(db, async (tx) => {
    const [incident] = await addNumbers(tx, await readRows(tx, and(isMine(ownerId), eq(incidents.id, incidentId)), 1));
    if (!incident) return undefined;
    return {
      incident,
      acceptedAgainAt: await readAcceptedAt(tx, incidentId),
      firstEvent: await readFirstEvent(tx, incidentId),
      givenUp: await readGivenUp(tx, incidentId),
      replays: await readReplays(tx, incidentId),
      progress: await readProgress(tx, incidentId),
    };
  });
