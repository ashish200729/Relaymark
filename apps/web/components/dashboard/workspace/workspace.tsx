"use client";

import type { Connections, Destination, TestAppBehaviour, TestResult } from "@relaymark/shared";
import { useRouter } from "next/navigation";
import { createContext, startTransition, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getSourceName } from "@/components/events/source-kinds";
import type { DeliveryStatus } from "@/components/events/types";
import { useToast } from "@/components/ui/toast";
import { formatCount } from "@/lib/format";
import { sendRequest, type RequestFailure, type RequestResult } from "@/lib/send-request";
import { saveSourceOrder, sortByOrder } from "@/lib/source-order";
import { makeHistory } from "../sample-events";
import { getNextAnswer, giveAnswers, resend, send, type Preset, type Simulation } from "./simulation";
import type { Behaviours, DashboardEvent, DashboardSource, Incident } from "./types";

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

type ChangeMethod = "POST" | "PUT" | "PATCH";
type ConnectionPath = `/api/${"sources" | "destinations"}${string}`;

interface Workspace {
  projectName: string;
  email: string;
  sources: DashboardSource[];
  destinations: Destination[];
  events: DashboardEvent[];
  incidents: IncidentView[];
  // How each destination answers sample events.
  behaviours: Behaviours;
  resending?: { done: number; total: number };
  resend: (events: DashboardEvent[], destinationId?: string) => void;
  send: (what: { preset: Preset; count: number }) => void;
  setBehaviour: (destinationId: string, behaviour: TestAppBehaviour) => void;
  reorderSources: (sources: DashboardSource[]) => void;
  // Changes a source or a destination on the server, then shows what was saved.
  change: <Answer extends Connections>(method: ChangeMethod, path: ConnectionPath, body: object) => Promise<RequestResult<Answer>>;
  // Leaves for another page at the same moment, when it was deleted from its own.
  remove: (path: ConnectionPath, leaveTo?: string) => Promise<RequestFailure | undefined>;
  testing: ReadonlySet<string>;
  test: (destination: Destination) => Promise<RequestResult<TestResult>>;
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
  connections: Connections;
  sourceOrder: string[];
  // Set by the server, so its first drawing and the browser's agree.
  now: number;
  children: ReactNode;
}

const nameSources = ({ sources }: Connections): DashboardSource[] => sources.map((source) => ({ ...source, name: getSourceName(source) }));

// The sources and destinations as they are saved, and the ways to change them.
function useConnections(saved: Connections) {
  const router = useRouter();
  const [connections, setConnections] = useState(saved);
  const [testing, setTesting] = useState<ReadonlySet<string>>(new Set());
  const last = useRef<Promise<unknown>>(Promise.resolve());

  // One at a time. Each answer holds everything, so an earlier one that arrives
  // late would undo what came after it.
  const queue = useCallback(<Answer,>(work: () => Promise<Answer>): Promise<Answer> => {
    const turn = last.current.then(work);
    last.current = turn;
    return turn;
  }, []);

  const change = useCallback(
    async <Answer extends Connections>(method: ChangeMethod, path: ConnectionPath, body: object) => {
      const result = await queue(() => sendRequest<Answer>(method, path, body));
      if (!result.failure) setConnections(result.data);
      return result;
    },
    [queue],
  );

  const remove = useCallback(
    async (path: ConnectionPath, leaveTo?: string) => {
      const result = await queue(() => sendRequest<Connections>("DELETE", path));
      if (result.failure) return result.failure;
      startTransition(() => {
        if (leaveTo) router.replace(leaveTo);
        setConnections(result.data);
      });
    },
    [queue, router],
  );

  const test = useCallback(async ({ id, url, behaviour }: Destination) => {
    setTesting((current) => new Set(current).add(id));
    const result = await sendRequest<TestResult>("POST", `/api/destinations/${id}/test`);
    setTesting((current) => new Set([...current].filter((each) => each !== id)));
    if (!result.failure) {
      setConnections((current) => ({
        ...current,
        destinations: current.destinations.map((each) =>
          // It says nothing about an address that was changed in the meantime.
          each.id === id && each.url === url && each.behaviour === behaviour ? { ...each, lastTest: result.data } : each,
        ),
      }));
    }
    return result;
  }, []);

  return { connections, change, remove, testing, test };
}

// Everything the dashboard shows. The project, its sources and its destinations
// are real. The events are samples that live in this tab only.
export function WorkspaceProvider({ projectName, email, connections: saved, sourceOrder, now, children }: WorkspaceProviderProps) {
  const showToast = useToast();
  const [order, setOrder] = useState(sourceOrder);
  const { connections, change, remove, testing, test } = useConnections(saved);
  const { destinations } = connections;
  const sources = useMemo(() => sortByOrder(nameSources(connections), order), [connections, order]);
  const [simulation, setSimulation] = useState<Simulation>(() => makeHistory(now, nameSources(saved), saved.destinations));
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
      resend: (wanted, destinationId) =>
        setSimulation((current) => resend(current, new Set(wanted.map(({ id }) => id)), Date.now(), behaviours, destinationId)),
      send: (what) => setSimulation((current) => send(current, what, Date.now(), behaviours, sources, destinations)),
      setBehaviour: (destinationId, behaviour) => setChosen((current) => ({ ...current, [destinationId]: behaviour })),
      reorderSources(next) {
        const ids = next.map(({ id }) => id);
        setOrder(ids);
        saveSourceOrder(ids);
      },
      change,
      remove,
      testing,
      test,
    }),
    [projectName, email, sources, destinations, events, incidents, behaviours, progress, change, remove, testing, test],
  );

  return <WorkspaceContext value={workspace}>{children}</WorkspaceContext>;
}
