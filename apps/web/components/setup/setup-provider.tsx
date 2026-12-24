"use client";

import type { Setup, SetupPage, SourceKind } from "@relaymark/shared";
import { useRouter } from "next/navigation";
import { createContext, use, useRef, useState, useTransition, type ReactNode } from "react";
import type { ButtonState } from "@/components/ui/button";
import { readData, sendRequest, type RequestFailure } from "@/lib/send-request";
import { LIVE_MS, useWhileVisible } from "@/lib/use-live";

// What someone has typed or picked but may not have saved. It lives above the
// pages, so moving between them loses nothing, and the map can draw it at once.
interface Draft {
  projectName: string;
  kinds: SourceKind[];
  usesTestApp: boolean;
  appName: string;
  appUrl: string;
}

type SaveMethod = "POST" | "PUT" | "PATCH";

interface SetupContextValue {
  // What the server has saved. Only an answer from the server changes it.
  setup: Setup;
  save: (method: SaveMethod, path: string, body?: object) => Promise<RequestFailure | undefined>;
  refresh: (signal: AbortSignal) => Promise<void>;
  draft: Draft;
  updateDraft: (changes: Partial<Draft>) => void;
}

const SetupContext = createContext<SetupContextValue | null>(null);

export function useSetup(): SetupContextValue {
  const value = use(SetupContext);
  if (!value) throw new Error("useSetup needs a SetupProvider above it");
  return value;
}

export function SetupProvider({ saved, children }: { saved: Setup; children: ReactNode }) {
  const [setup, setSetup] = useState(saved);
  // Goes up when a change starts and when it is saved.
  const changes = useRef(0);

  async function save(method: SaveMethod, path: string, body?: object): Promise<RequestFailure | undefined> {
    changes.current += 1;
    const result = await sendRequest<Setup>(method, `/api/setup/${path}`, body);
    changes.current += 1;
    if (result.failure) return result.failure;
    setSetup(result.data);
  }

  async function refresh(signal: AbortSignal): Promise<void> {
    const before = changes.current;
    const result = await readData<Setup>("/api/setup", signal);
    // An answer from before or during a change would undo it.
    if (!signal.aborted && !result.failure && changes.current === before) setSetup(result.data);
  }

  const [draft, setDraft] = useState<Draft>({
    projectName: saved.project?.name ?? "",
    kinds: saved.sources.map(({ kind }) => kind),
    usesTestApp: saved.app !== null && saved.app.url === null,
    appName: saved.app?.url ? saved.app.name : "",
    appUrl: saved.app?.url ?? "",
  });
  const updateDraft = (changes: Partial<Draft>) => setDraft((current) => ({ ...current, ...changes }));

  return <SetupContext value={{ setup, save, refresh, draft, updateDraft }}>{children}</SetupContext>;
}

// Shows the first event of a source as soon as it arrives.
export const useFreshSetup = () => useWhileVisible(useSetup().refresh, LIVE_MS);

// Saving a part of the setup, and what to show while that happens. The button
// stays busy until the next page is ready, so there is no gap in between.
export function useSave() {
  const { save } = useSetup();
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [isLeaving, startLeaving] = useTransition();
  // Numbered, so screen readers hear the same failure again when it repeats.
  const [failure, setFailure] = useState<RequestFailure & { number: number }>();
  const state: ButtonState = isSaving || isLeaving ? "busy" : "idle";

  // Runs one or more requests. Returns false, and shows why, when one fails.
  async function run(work: () => Promise<RequestFailure | undefined>): Promise<boolean> {
    if (state === "busy") return false;
    setIsSaving(true);
    const problem = await work();
    setFailure((last) => problem && { ...problem, number: (last?.number ?? 0) + 1 });
    setIsSaving(false);
    return !problem;
  }

  const goTo = (path: `/setup/${SetupPage}`) => startLeaving(() => router.push(path));

  // A full page load, because the router may remember an answer from before
  // setup was finished.
  function finish() {
    setIsSaving(true);
    window.location.replace("/dashboard");
  }

  return { state, failure, run, save, goTo, finish };
}
