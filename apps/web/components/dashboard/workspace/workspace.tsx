"use client";

import type { App, Source } from "@relaymark/shared";
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";
import type { DeliveryStatus } from "@/components/events/types";
import { useToast } from "@/components/ui/toast";
import { formatCount } from "@/lib/format";
import { saveSourceOrder, sortByOrder } from "@/lib/source-order";
import { getDestinations, getSources, makeHistory } from "../sample-events";
import { getNextAnswer, giveAnswers, resend, send, type Preset, type Simulation } from "./simulation";
import type { Behaviour, DashboardEvent, DashboardSource, Destination, Incident } from "./types";

// Answers come in small groups, so a hundred of them is not a hundred redraws.
const GROUP_MS = 140;
// Long enough to see the last one arrive.
const SHOW_DONE_MS = 450;

export interface IncidentView extends Incident {
  // Its most urgent delivery. Once all have arrived, it is over.
  status: DeliveryStatus;
  destination: Destination;
  events: DashboardEvent[];
  unresolved: DashboardEvent[];
  customers: number;
  endedAt?: string;
}

interface Workspace {
  projectName: string;
  email: string;
  sources: DashboardSource[];
  destinations: Destination[];
  events: DashboardEvent[];
  incidents: IncidentView[];
  behaviours: Record<string, Behaviour>;
  resending?: { done: number; total: number };
  resend: (events: DashboardEvent[], destinationId?: string) => void;
  send: (what: { preset: Preset; count: number }) => void;
  setBehaviour: (destinationId: string, behaviour: Behaviour) => void;
  reorderSources: (sources: DashboardSource[]) => void;
}

const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const workspace = use(WorkspaceContext);
  if (!workspace) throw new Error("useWorkspace needs a WorkspaceProvider above it");
  return workspace;
}

function describeIncident(incident: Incident, all: DashboardEvent[], destinations: Destination[]): IncidentView | undefined {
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

interface WorkspaceProviderProps {
  projectName: string;
  email: string;
  sources: Source[];
  app: App | null;
  sourceOrder: string[];
  // Set by the server, so its first drawing and the browser's agree.
  now: number;
  children: ReactNode;
}

// Everything the dashboard shows. The project, its sources and its app are
// real. The events are samples that live in this tab only.
export function WorkspaceProvider({ projectName, email, sources: saved, app, sourceOrder, now, children }: WorkspaceProviderProps) {
  const showToast = useToast();
  const [order, setOrder] = useState(sourceOrder);
  const sources = useMemo(() => sortByOrder(getSources(saved), order), [saved, order]);
  const destinations = useMemo(() => getDestinations(app), [app]);
  const [simulation, setSimulation] = useState<Simulation>(() => ({
    ...makeHistory(now, getSources(saved), destinations),
    behaviours: {},
  }));

  useEffect(() => {
    const next = getNextAnswer(simulation);
    if (next === Infinity) return;
    const timer = setTimeout(
      () => setSimulation((current) => giveAnswers(current, Date.now())),
      Math.max(GROUP_MS, next - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [simulation]);

  const { events, incidents, behaviours, resending } = simulation;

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

  const workspace = useMemo<Workspace>(
    () => ({
      projectName,
      email,
      sources,
      destinations,
      events,
      behaviours,
      incidents: incidents
        .map((incident) => describeIncident(incident, events, destinations))
        .filter((incident) => incident !== undefined),
      resending: progress && { done: progress.done, total: progress.total },
      resend: (chosen, destinationId) =>
        setSimulation((current) => resend(current, new Set(chosen.map(({ id }) => id)), Date.now(), destinationId)),
      send: (what) => setSimulation((current) => send(current, what, Date.now(), sources, destinations)),
      setBehaviour: (destinationId, behaviour) =>
        setSimulation((current) => ({ ...current, behaviours: { ...current.behaviours, [destinationId]: behaviour } })),
      reorderSources(next) {
        const ids = next.map(({ id }) => id);
        setOrder(ids);
        saveSourceOrder(ids);
      },
    }),
    [projectName, email, sources, destinations, events, incidents, behaviours, progress],
  );

  return <WorkspaceContext value={workspace}>{children}</WorkspaceContext>;
}
