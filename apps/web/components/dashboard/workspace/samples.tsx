"use client";

import type { DeliveryStatus, Destination, TestAppBehaviour } from "@relaymark/shared";
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";
import { useToast } from "@/components/ui/toast";
import { formatCount } from "@/lib/format";
import { makeHistory } from "../sample-events";
import { getNextAnswer, giveAnswers, resend, send, type Preset, type Simulation } from "./simulation";
import type { Behaviours, Incident, SampleEvent } from "./types";
import { useWorkspace } from "./workspace";

// Answers come in small groups, so a hundred of them is not a hundred redraws.
const GROUP_MS = 140;
// Long enough to see the last one arrive.
const SHOW_DONE_MS = 450;

export interface IncidentView extends Incident {
  // Its most urgent delivery. Once all have arrived, it is over.
  status: Exclude<DeliveryStatus, "not-sent">;
  destination: Destination;
  events: SampleEvent[];
  unresolved: SampleEvent[];
  customers: number;
  endedAt?: string;
}

interface Samples {
  events: SampleEvent[];
  incidents: IncidentView[];
  // How each destination answers sample events.
  behaviours: Behaviours;
  resending?: { done: number; total: number };
  resend: (events: SampleEvent[], destinationId?: string) => void;
  send: (what: { preset: Preset; count: number }) => void;
  setBehaviour: (destinationId: string, behaviour: TestAppBehaviour) => void;
}

const SamplesContext = createContext<Samples | null>(null);

export function useSamples(): Samples {
  const samples = use(SamplesContext);
  if (!samples) throw new Error("useSamples needs a SamplesProvider above it");
  return samples;
}

function describeIncident(incident: Incident, all: SampleEvent[], destinations: Destination[]): IncidentView | undefined {
  const destination = destinations.find(({ id }) => id === incident.destinationId);
  const events = all.filter(({ deliveries }) => deliveries.some(({ incidentId }) => incidentId === incident.id));
  if (!destination || events.length === 0) return undefined;

  const deliveries = events.flatMap((event) => event.deliveries.filter(({ incidentId }) => incidentId === incident.id));
  const has = (status: DeliveryStatus) => deliveries.some((delivery) => delivery.status === status);
  const status = has("needs-you") ? "needs-you" : has("retrying") || has("waiting") ? "retrying" : "delivered";
  const answered = deliveries.map(({ attempts }) => Date.parse(attempts.at(-1)?.startedAt ?? incident.startedAt));
  return {
    ...incident,
    destination,
    events,
    status,
    unresolved: events.filter((event) =>
      event.deliveries.some((delivery) => delivery.incidentId === incident.id && delivery.status !== "delivered"),
    ),
    customers: new Set(events.map(({ customer }) => customer).filter(Boolean)).size,
    endedAt: status === "delivered" ? new Date(Math.max(...answered)).toISOString() : undefined,
  };
}

// Made-up events for the pages that show what is not built yet: incidents and the
// playground. They follow the real sources and destinations, live in this tab
// only, and never mix with the events that really arrived.
export function SamplesProvider({ now, children }: { now: number; children: ReactNode }) {
  const showToast = useToast();
  const { sources, destinations } = useWorkspace();
  const [simulation, setSimulation] = useState<Simulation>(() => makeHistory(now, sources, destinations));
  const [chosen, setChosen] = useState<Behaviours>({});
  // The test app answers the way that is saved. The others only pretend to, here.
  const behaviours = useMemo<Behaviours>(
    () => ({ ...Object.fromEntries(destinations.map(({ id, behaviour }) => [id, behaviour])), ...chosen }),
    [destinations, chosen],
  );

  useEffect(() => {
    const next = getNextAnswer(simulation);
    if (next === Infinity) return;
    const timer = setTimeout(
      () => setSimulation((current) => giveAnswers(current, Date.now(), behaviours)),
      Math.max(GROUP_MS, next - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [simulation, behaviours]);

  const { events, incidents, resending } = simulation;

  const progress = useMemo(() => {
    if (!resending) return undefined;
    const deliveries = events.flatMap((event) => event.deliveries.filter(({ id }) => resending.deliveryIds.has(id)));
    const count = (status: DeliveryStatus) => deliveries.filter((delivery) => delivery.status === status).length;
    return { total: deliveries.length, done: deliveries.length - count("waiting"), delivered: count("delivered") };
  }, [events, resending]);

  useEffect(() => {
    if (!progress || progress.done < progress.total) return;
    const { delivered, total } = progress;
    const timer = setTimeout(() => {
      setSimulation((current) => ({ ...current, resending: undefined }));
      showToast(
        delivered === total
          ? { title: `${formatCount(total, "sample event")} delivered` }
          : {
              title: `${delivered} of ${formatCount(total, "sample event")} delivered`,
              description: "The rest did not go through this time.",
            },
      );
    }, SHOW_DONE_MS);
    return () => clearTimeout(timer);
  }, [progress, showToast]);

  const samples = useMemo<Samples>(
    () => ({
      events,
      behaviours,
      incidents: incidents
        .map((incident) => describeIncident(incident, events, destinations))
        .filter((incident) => incident !== undefined),
      resending: progress && { done: progress.done, total: progress.total },
      resend: (wanted, destinationId) =>
        setSimulation((current) => resend(current, new Set(wanted.map(({ id }) => id)), Date.now(), behaviours, destinationId)),
      send: (what) => setSimulation((current) => send(current, what, Date.now(), behaviours, sources, destinations)),
      setBehaviour: (destinationId, behaviour) => setChosen((current) => ({ ...current, [destinationId]: behaviour })),
    }),
    [events, incidents, behaviours, progress, sources, destinations],
  );

  return <SamplesContext value={samples}>{children}</SamplesContext>;
}
