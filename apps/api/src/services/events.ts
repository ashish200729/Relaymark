import {
  countEvents,
  listEvents,
  readDay,
  readDestinationHealth,
  readEvent,
  readLatest,
  readOpenIncidents,
  readWorkerStatus,
  type Database,
  type DestinationHealthRow,
  type EventQuery,
  type EventRow,
  type IncidentRow,
} from "@relaymark/db";
import {
  COLUMN_MS,
  DAY_COLUMNS,
  EVENTS_PER_PAGE,
  OUTCOMES,
  type Attempt,
  type AttemptResult,
  type DestinationHealth,
  type EventDetails,
  type EventPage,
  type IncidentReason,
  type NextTries,
  type OutcomeCounts,
  type Overview,
  type SavedEvent,
} from "@relaymark/shared";
import { RequestError } from "../lib/request-error.ts";
import { getHeadersToShow } from "./event-headers.ts";

// More than anyone reads on a page. The whole event stays saved.
const MAX_SHOWN_BYTES = 512 * 1024;
const LATEST = 6;
const OPEN_INCIDENTS = 5;

export const kindNames = { stripe: "Stripe", shopify: "Shopify", github: "GitHub", custom: "Custom" };

const describeEvent = ({ sourceName, receivedAt, deliveries, ...event }: EventRow): SavedEvent => ({
  ...event,
  source: sourceName ?? kindNames[event.kind],
  receivedAt: receivedAt.toISOString(),
  deliveries: deliveries.map(({ id, destinationId, app, status }) => ({ id, destinationId, app, status })),
});

export function describeResult(status: number | null, body: string | null, error: string | null): AttemptResult | null {
  if (status !== null) return { kind: "response", status, body: body ?? "" };
  return error === null ? null : { kind: "no-response", reason: error };
}

type AttemptRow = NonNullable<Awaited<ReturnType<typeof readEvent>>>["deliveries"][number]["attempts"][number];

const describeAttempt = (
  { number, startedAt, durationMs, responseStatus, responseBody, error, replayId }: AttemptRow,
  previous: AttemptRow | undefined,
): Attempt => ({
  number,
  startedAt: startedAt.toISOString(),
  durationMs,
  result: describeResult(responseStatus, responseBody, error),
  // The ones after it are tried by Relaymark again.
  isManual: replayId !== null && replayId !== previous?.replayId,
});

const describeHealth = ({ answers, last, ...counts }: DestinationHealthRow): DestinationHealth => {
  const result = last && describeResult(last.responseStatus, last.responseBody, last.error);
  return {
    ...counts,
    tries: answers?.tries ?? 0,
    accepted: answers?.accepted ?? 0,
    typicalMs: answers?.typicalMs ?? null,
    lastAnswer: result ? { at: last.startedAt.toISOString(), durationMs: last.durationMs, result } : null,
  };
};

export const describeReason = ({ status, body, error, deliveries }: IncidentRow["reasons"][number]): IncidentReason => ({
  result: status === null ? { kind: "no-response", reason: error ?? "" } : { kind: "response", status, body: body ?? "" },
  deliveries,
});

export const describeTries = ({ nextAttemptAt, triesUntil }: { nextAttemptAt: Date | null; triesUntil: Date | null }): NextTries => ({
  nextAttemptAt: nextAttemptAt?.toISOString() ?? null,
  triesUntil: triesUntil?.toISOString() ?? null,
});

// The day ends on the next half hour, so its columns stay where they are.
const getDayStart = () => new Date((Math.ceil(Date.now() / COLUMN_MS) - DAY_COLUMNS) * COLUMN_MS);

const noOutcomes = () => Object.fromEntries(OUTCOMES.map((outcome) => [outcome, 0])) as OutcomeCounts;

// Reading what was received. Everything here belongs to the person who asks.
export function createEventsService({ db }: { db: Database }) {
  return {
    async list(ownerId: string, query: Omit<EventQuery, "limit">): Promise<EventPage> {
      const [page, counts] = await Promise.all([
        listEvents(db, ownerId, { ...query, limit: EVENTS_PER_PAGE }),
        countEvents(db, ownerId, { ...query, limit: EVENTS_PER_PAGE }),
      ]);
      return { events: page.events.map(describeEvent), hasMore: page.hasMore, counts };
    },

    async read(ownerId: string, eventId: string): Promise<EventDetails> {
      const event = await readEvent(db, ownerId, eventId, MAX_SHOWN_BYTES);
      if (!event) throw new RequestError("not-found", "This event does not exist.");
      const { body, bodyBytes, headers, externalId, related, deliveries, ...row } = event;
      const sent = describeEvent({ ...row, deliveries });
      return {
        ...sent,
        externalId,
        headers: getHeadersToShow(headers),
        payload: body.toString("utf8"),
        payloadBytes: bodyBytes,
        deliveries: deliveries.map(({ id, destinationId, app, status, attempts, nextAttemptAt, triesUntil }) => ({
          id,
          destinationId,
          app,
          status,
          attempts: attempts.map((attempt, index) => describeAttempt(attempt, attempts[index - 1])),
          ...describeTries({ nextAttemptAt, triesUntil }),
        })),
        related: related.map(describeEvent),
      };
    },

    async readDestinationHealth(ownerId: string): Promise<DestinationHealth[]> {
      return (await readDestinationHealth(db, ownerId, getDayStart())).map(describeHealth);
    },

    async readOverview(ownerId: string): Promise<Overview> {
      const startsAt = getDayStart();
      const [counts, destinations, incidents, latest, worker] = await Promise.all([
        readDay(db, ownerId, startsAt),
        readDestinationHealth(db, ownerId, startsAt),
        readOpenIncidents(db, ownerId, OPEN_INCIDENTS),
        readLatest(db, ownerId, LATEST),
        readWorkerStatus(db),
      ]);
      const columns = Array.from({ length: DAY_COLUMNS }, noOutcomes);
      const bySource = new Map<string, number>();
      for (const { sourceId, column, outcome, amount } of counts) {
        // The clock of the database may be a moment ahead of ours.
        const at = columns[Math.min(column, DAY_COLUMNS - 1)];
        if (at) at[outcome] += amount;
        if (sourceId) bySource.set(sourceId, (bySource.get(sourceId) ?? 0) + amount);
      }
      return {
        day: {
          endsAt: new Date(startsAt.getTime() + DAY_COLUMNS * COLUMN_MS).toISOString(),
          columns,
          sources: [...bySource].map(([id, events]) => ({ id, events })),
        },
        destinations: destinations.map(describeHealth),
        incidents: {
          items: incidents.rows.map(({ id, destination, startedAt, acceptedAt, affected, waiting, needsYou, isSimulated, reason, nextAttemptAt, triesUntil }) => ({
            id,
            status: acceptedAt ? "recovering" : "active",
            destination,
            startedAt: startedAt.toISOString(),
            affected,
            waiting,
            needsYou,
            isSimulated,
            reason: reason ? describeReason(reason) : null,
            ...describeTries({ nextAttemptAt, triesUntil }),
          })),
          total: incidents.total,
        },
        isDelivering: worker === "running",
        latest: latest.map(describeEvent),
      };
    },
  };
}

export type EventsService = ReturnType<typeof createEventsService>;
