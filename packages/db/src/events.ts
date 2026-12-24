import {
  COLUMN_MS,
  DAY_COLUMNS,
  DELIVERY_STATUSES,
  type DeliveryStatus,
  type EventFilter,
  type Outcome,
} from "@relaymark/shared";
import { and, asc, count, desc, eq, gte, inArray, lt, ne, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "./client.ts";
import { apps, deliveries, deliveryAttempts, events, projects, sources } from "./schema.ts";

// Every read starts here, so nobody can reach the events of someone else.
export const isMine = (ownerId: string) =>
  sql`${events.projectId} = (select ${projects.id} from ${projects} where ${projects.ownerId} = ${ownerId})`;

// A delivery whose app was deleted before it arrived has nowhere to go.
export const deliveryStatus = sql<DeliveryStatus>`case
  when ${deliveries.state} = 'delivered' then 'delivered'
  when ${deliveries.appId} is null then 'not-sent'
  when ${deliveries.state} = 'failed' then 'needs-you'
  when ${deliveries.state} = 'pending' then 'waiting'
  else ${deliveries.state}
end`;

const byUrgency = sql.raw(`array[${DELIVERY_STATUSES.map((status) => `'${status}'`).join(", ")}]`);
const mostUrgent = sql<DeliveryStatus>`coalesce((${byUrgency})[min(array_position(${byUrgency}, ${deliveryStatus}))], 'not-sent')`;

// The most urgent of an event's deliveries stands for the event. In an incident,
// only the one that failed in it counts.
const getEventStatus = (incidentId?: string) => {
  const ofIncident = incidentId ? sql` and ${deliveries.incidentId} = ${incidentId}` : sql``;
  return sql<DeliveryStatus>`(select ${mostUrgent} from ${deliveries} where ${deliveries.eventId} = ${events.id}${ofIncident})`;
};
const eventStatus = getEventStatus();

const statusesOf: Record<EventFilter, DeliveryStatus[]> = {
  "needs-you": ["needs-you"],
  waiting: ["waiting", "delivering", "retrying"],
  delivered: ["delivered"],
  "not-sent": ["not-sent"],
};

// What the source is called now, or was called when it was deleted.
export const sourceName = sql<string | null>`coalesce(${sources.name}, ${events.sourceName})`;

// Everything but the payload, which can be large.
const listed = {
  id: events.id,
  sourceId: events.sourceId,
  sourceName,
  kind: events.sourceKind,
  type: events.type,
  summary: events.summary,
  customer: events.customer,
  reference: events.reference,
  receivedAt: events.receivedAt,
  isSimulated: events.isSimulated,
};

const listedDelivery = {
  id: deliveries.id,
  eventId: deliveries.eventId,
  destinationId: deliveries.appId,
  app: sql<string>`coalesce(${apps.name}, ${deliveries.appName})`,
  status: deliveryStatus,
  // Nothing is sent to an app that is disabled or gone, whatever was planned.
  nextAttemptAt: sql<Date | null>`case when ${apps.isEnabled} then ${deliveries.nextAttemptAt} end`.mapWith(deliveries.nextAttemptAt),
  triesUntil: sql<Date | null>`${deliveries.firstAttemptAt} + make_interval(hours => ${apps.retryHours})`.mapWith(deliveries.firstAttemptAt),
};

const readDeliveries = (db: Database, eventIds: string[]) =>
  db
    .select(listedDelivery)
    .from(deliveries)
    .leftJoin(apps, eq(apps.id, deliveries.appId))
    .where(inArray(deliveries.eventId, eventIds))
    .orderBy(asc(deliveries.createdAt), asc(apps.createdAt), asc(deliveries.id));

async function listWhere(db: Database, where: SQL | undefined, limit: number) {
  const rows = await db
    .select(listed)
    .from(events)
    .leftJoin(sources, eq(sources.id, events.sourceId))
    .where(where)
    .orderBy(desc(events.receivedAt), desc(events.id))
    .limit(limit);
  if (rows.length === 0) return [];
  const sent = await readDeliveries(
    db,
    rows.map(({ id }) => id),
  );
  return rows.map((row) => ({ ...row, deliveries: sent.filter(({ eventId }) => eventId === row.id) }));
}

export type EventRow = Awaited<ReturnType<typeof listWhere>>[number];

export interface EventQuery {
  sourceId?: string;
  destinationId?: string;
  incidentId?: string;
  search?: string;
  // When it arrived.
  from?: Date;
  to?: Date;
  // Only what the playground made.
  isSimulated?: boolean;
  status?: EventFilter;
  // The last event of the page before.
  beforeId?: string;
  limit: number;
}

// The kind too: a source nobody named is called after it on the page.
const searched = [
  events.summary,
  events.type,
  events.customer,
  events.reference,
  events.externalId,
  events.sourceName,
  events.sourceKind,
  sources.name,
];

export const matches = ({ sourceId, destinationId, incidentId, search, from, to, isSimulated }: Partial<EventQuery>) => [
  sourceId ? eq(events.sourceId, sourceId) : undefined,
  destinationId
    ? sql`exists (select 1 from ${deliveries} where ${deliveries.eventId} = ${events.id} and ${deliveries.appId} = ${destinationId})`
    : undefined,
  incidentId
    ? sql`exists (select 1 from ${deliveries} where ${deliveries.eventId} = ${events.id} and ${deliveries.incidentId} = ${incidentId})`
    : undefined,
  from ? gte(events.receivedAt, from) : undefined,
  to ? lt(events.receivedAt, to) : undefined,
  isSimulated ? eq(events.isSimulated, true) : undefined,
  // Plain text: someone may be looking for a percent sign.
  search
    ? or(
        ...searched.map((column) => sql`strpos(lower(${column}), lower(${search})) > 0`),
        sql`${events.id}::text = lower(${search})`,
      )
    : undefined,
];

export async function listEvents(db: Database, ownerId: string, query: EventQuery) {
  const { status, beforeId, limit } = query;
  // One more than asked for says whether there are others.
  const rows = await listWhere(
    db,
    and(
      isMine(ownerId),
      ...matches(query),
      status ? inArray(getEventStatus(query.incidentId), statusesOf[status]) : undefined,
      beforeId
        ? sql`(${events.receivedAt}, ${events.id}) < (select before.received_at, before.id from ${events} before where before.id = ${beforeId})`
        : undefined,
    ),
    limit + 1,
  );
  return { events: rows.slice(0, limit), hasMore: rows.length > limit };
}

// How many events there are of each status, whichever one is chosen.
export async function countEvents(db: Database, ownerId: string, query: EventQuery): Promise<Record<EventFilter, number>> {
  const status = getEventStatus(query.incidentId).as("status");
  const each = db
    .select({ status })
    .from(events)
    .leftJoin(sources, eq(sources.id, events.sourceId))
    .where(and(isMine(ownerId), ...matches(query)))
    .as("each");
  const rows = await db.select({ status: each.status, amount: count() }).from(each).groupBy(each.status);
  const total = (filter: EventFilter) =>
    rows.filter((row) => statusesOf[filter].includes(row.status)).reduce((sum, { amount }) => sum + amount, 0);
  return {
    "needs-you": total("needs-you"),
    waiting: total("waiting"),
    delivered: total("delivered"),
    "not-sent": total("not-sent"),
  };
}

const RELATED = 5;

// One event with everything about it. Only the start of a very large payload.
export async function readEvent(db: Database, ownerId: string, eventId: string, maxBytes: number) {
  const [event] = await db
    .select({
      ...listed,
      externalId: events.externalId,
      headers: events.headers,
      body: sql<Buffer>`substring(${events.body} from 1 for ${maxBytes})`,
      bodyBytes: sql<number>`octet_length(${events.body})`,
    })
    .from(events)
    .leftJoin(sources, eq(sources.id, events.sourceId))
    .where(and(isMine(ownerId), eq(events.id, eventId)));
  if (!event) return undefined;

  const [sent, related] = await Promise.all([
    readDeliveries(db, [eventId]),
    event.reference
      ? listWhere(db, and(isMine(ownerId), eq(events.reference, event.reference), ne(events.id, eventId)), RELATED)
      : [],
  ]);
  const attempts =
    sent.length > 0
      ? await db
          .select()
          .from(deliveryAttempts)
          .where(
            inArray(
              deliveryAttempts.deliveryId,
              sent.map(({ id }) => id),
            ),
          )
          .orderBy(asc(deliveryAttempts.number))
      : [];
  return {
    ...event,
    deliveries: sent.map((delivery) => ({
      ...delivery,
      attempts: attempts.filter(({ deliveryId }) => deliveryId === delivery.id),
    })),
    related,
  };
}

// A part of its own: Drizzle leaves out the table names in a column that is
// written in one piece, and then "id" could be either of the two.
const neededAnotherTry = sql`exists (select 1 from ${deliveries} where ${deliveries.eventId} = ${events.id} and ${deliveries.attempts} > 1)`;

const outcome = sql<Outcome>`case ${eventStatus}
  when 'needs-you' then 'needs-you'
  when 'not-sent' then 'not-sent'
  when 'delivered' then case when ${neededAnotherTry} then 'later' else 'first' end
  else 'trying'
end`;

// The last 24 hours in half hours, counted by the database so that a busy day
// costs no more to show than a quiet one.
export async function readDay(db: Database, ownerId: string, now: Date) {
  const endsAt = Math.ceil(now.getTime() / COLUMN_MS) * COLUMN_MS;
  const startsAt = new Date(endsAt - DAY_COLUMNS * COLUMN_MS);
  const isToday = and(isMine(ownerId), sql`${events.receivedAt} >= ${startsAt.toISOString()}::timestamptz`);

  const each = db
    .select({
      sourceId: events.sourceId,
      column: sql<number>`floor(extract(epoch from ${events.receivedAt} - ${startsAt.toISOString()}::timestamptz) / ${COLUMN_MS / 1_000})::int`.as("column"),
      outcome: outcome.as("outcome"),
    })
    .from(events)
    .where(isToday)
    .as("each");
  const [counts, destinations] = await Promise.all([
    db
      .select({ sourceId: each.sourceId, column: each.column, outcome: each.outcome, amount: count() })
      .from(each)
      .groupBy(each.sourceId, each.column, each.outcome),
    db
      .select({
        id: sql<string>`${deliveries.appId}`,
        status: mostUrgent,
        missing: sql<number>`count(*) filter (where ${deliveries.state} <> 'delivered')::int`,
      })
      .from(deliveries)
      .innerJoin(events, eq(events.id, deliveries.eventId))
      .where(and(isToday, sql`${deliveries.appId} is not null`))
      .groupBy(deliveries.appId),
  ]);
  return { endsAt: new Date(endsAt), counts, destinations };
}

export const readLatest = (db: Database, ownerId: string, limit: number) => listWhere(db, isMine(ownerId), limit);
