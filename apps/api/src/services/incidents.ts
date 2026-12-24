import { listIncidents, readIncident, type Database, type IncidentRow } from "@relaymark/db";
import { INCIDENTS_PER_PAGE, type Incident, type IncidentDetails, type IncidentPage, type IncidentReason, type IncidentStep } from "@relaymark/shared";
import { RequestError } from "../lib/request-error.ts";
import { describeTries } from "./events.ts";

const describeReason = ({ status, body, error, deliveries }: IncidentRow["reasons"][number]): IncidentReason => ({
  result: status === null ? { kind: "no-response", reason: error ?? "" } : { kind: "response", status, body: body ?? "" },
  deliveries,
});

const describeIncident = ({ reasons: [reason], startedAt, lastFailedAt, acceptedAt, resolvedAt, nextAttemptAt, triesUntil, ...row }: IncidentRow): Incident => ({
  ...row,
  ...describeTries({ nextAttemptAt, triesUntil }),
  startedAt: startedAt.toISOString(),
  lastFailedAt: lastFailedAt.toISOString(),
  acceptedAt: acceptedAt?.toISOString() ?? null,
  resolvedAt: resolvedAt?.toISOString() ?? null,
  reason: reason ? describeReason(reason) : null,
});

type FoundIncident = NonNullable<Awaited<ReturnType<typeof readIncident>>>;

// Only what is stored, in the order in which it happened.
function getSteps({ incident, firstEvent, givenUp, replays }: FoundIncident): IncidentStep[] {
  const { status, startedAt, acceptedAt, resolvedAt } = incident;
  const steps: { at: Date; step: IncidentStep }[] = [];
  const add = (at: Date, step: IncidentStep) => steps.push({ at, step });

  // The last event to arrive says both that the app works and that this is over.
  if (acceptedAt && acceptedAt.getTime() !== resolvedAt?.getTime()) add(acceptedAt, { kind: "accepted", at: acceptedAt.toISOString() });
  if (givenUp?.from && givenUp.until) {
    const { from, until, deliveries } = givenUp;
    add(from, { kind: "gave-up", at: from.toISOString(), until: until.toISOString(), deliveries });
  }
  for (const { at, deliveries } of replays) add(at, { kind: "replayed", at: at.toISOString(), deliveries });
  steps.sort((a, b) => a.at.getTime() - b.at.getTime());

  return [
    { kind: "started", at: startedAt.toISOString(), event: firstEvent?.summary ?? firstEvent?.type ?? "" },
    ...steps.map(({ step }) => step),
    ...(resolvedAt ? [{ kind: "resolved" as const, at: resolvedAt.toISOString() }] : []),
    ...(status === "closed" ? [{ kind: "closed" as const, at: null }] : []),
  ];
}

// Reading outages. Everything here belongs to the person who asks.
export function createIncidentsService({ db }: { db: Database }) {
  return {
    async list(ownerId: string, beforeId?: string): Promise<IncidentPage> {
      const { incidents, ...page } = await listIncidents(db, ownerId, { beforeId, limit: INCIDENTS_PER_PAGE });
      return { ...page, incidents: incidents.map(describeIncident) };
    },

    async read(ownerId: string, incidentId: string): Promise<IncidentDetails> {
      const found = await readIncident(db, ownerId, incidentId);
      if (!found) throw new RequestError("not-found", "This incident does not exist.");
      return {
        ...describeIncident(found.incident),
        reasons: found.incident.reasons.map(describeReason),
        steps: getSteps(found),
        progress: found.progress.map((point) => ({ ...point, at: point.at.toISOString() })),
      };
    },
  };
}

export type IncidentsService = ReturnType<typeof createIncidentsService>;
