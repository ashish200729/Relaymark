"use client";

import type { Connections, Destination, TestResult } from "@relaymark/shared";
import { useRouter } from "next/navigation";
import { createContext, startTransition, use, useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { getSourceName } from "@/components/events/source-kinds";
import { readData, sendRequest, type RequestFailure, type RequestResult } from "@/lib/send-request";
import { saveSourceOrder, sortByOrder } from "@/lib/source-order";
import { LIVE_MS, useWhileVisible } from "@/lib/use-live";
import type { DashboardSource } from "./types";

type ChangeMethod = "POST" | "PUT" | "PATCH";
type ConnectionPath = `/api/${"sources" | "destinations"}${string}` | "/api/playground";

interface Workspace {
  projectName: string;
  email: string;
  sources: DashboardSource[];
  destinations: Destination[];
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

interface WorkspaceProviderProps {
  projectName: string;
  email: string;
  connections: Connections;
  sourceOrder: string[];
  // On /components there is no real project to keep up with.
  isSample?: boolean;
  children: ReactNode;
}

const nameSources = ({ sources }: Connections): DashboardSource[] => sources.map((source) => ({ ...source, name: getSourceName(source) }));

// The sources and destinations as they are saved, and the ways to change them.
function useConnections(saved: Connections, isSample: boolean) {
  const router = useRouter();
  const [connections, setConnections] = useState(saved);
  const [testing, setTesting] = useState<ReadonlySet<string>>(new Set());
  const last = useRef<Promise<unknown>>(Promise.resolve());
  // Goes up when a change starts and when it is saved.
  const changes = useRef(0);

  // One at a time. Each answer holds everything, so an earlier one that arrives
  // late would undo what came after it.
  const queue = useCallback(<Answer,>(work: () => Promise<Answer>): Promise<Answer> => {
    changes.current += 1;
    const turn = last.current.then(work).finally(() => (changes.current += 1));
    last.current = turn;
    return turn;
  }, []);

  // A source connects, or refuses an event, while nobody touches anything.
  useWhileVisible(async (signal) => {
    if (isSample) return;
    const before = changes.current;
    const result = await readData<Connections>("/api/connections", signal);
    // An answer from before or during a change would undo it.
    if (signal.aborted || result.failure || changes.current !== before) return;
    setConnections((current) => (JSON.stringify(current) === JSON.stringify(result.data) ? current : result.data));
  }, LIVE_MS);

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
    changes.current += 1;
    const result = await sendRequest<TestResult>("POST", `/api/destinations/${id}/test`);
    changes.current += 1;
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

// The project, its sources and its destinations, for every page of the dashboard.
// What arrived is read by the pages that show it.
export function WorkspaceProvider({ projectName, email, connections: saved, sourceOrder, isSample = false, children }: WorkspaceProviderProps) {
  const [order, setOrder] = useState(sourceOrder);
  const { connections, change, remove, testing, test } = useConnections(saved, isSample);
  const { destinations } = connections;
  const sources = useMemo(() => sortByOrder(nameSources(connections), order), [connections, order]);
  const workspace = useMemo<Workspace>(
    () => ({
      projectName,
      email,
      sources,
      destinations,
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
    [projectName, email, sources, destinations, change, remove, testing, test],
  );

  return <WorkspaceContext value={workspace}>{children}</WorkspaceContext>;
}
