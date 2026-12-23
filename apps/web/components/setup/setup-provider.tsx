"use client";

import type { Setup, SetupPage, SourceKind } from "@relaymark/shared";
import { useRouter } from "next/navigation";
import { createContext, use, useState, useTransition, type ReactNode } from "react";
import type { ButtonState } from "@/components/ui/button";
import { sendRequest, type RequestFailure } from "@/lib/send-request";

// What someone has typed or picked but may not have saved. It lives above the
// pages, so moving between them loses nothing, and the map can draw it at once.
interface Draft {
  projectName: string;
  kinds: SourceKind[];
  usesTestApp: boolean;
  appName: string;
  appUrl: string;
}

interface SetupContextValue {
  // What the server has saved. Only an answer from the server changes it.
  setup: Setup;
  setSetup: (setup: Setup) => void;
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
  const [draft, setDraft] = useState<Draft>({
    projectName: saved.project?.name ?? "",
    kinds: saved.sources.map(({ kind }) => kind),
    usesTestApp: saved.app !== null && saved.app.url === null,
    appName: saved.app?.url ? saved.app.name : "",
    appUrl: saved.app?.url ?? "",
  });
  const updateDraft = (changes: Partial<Draft>) => setDraft((current) => ({ ...current, ...changes }));

  return <SetupContext value={{ setup, setSetup, draft, updateDraft }}>{children}</SetupContext>;
}

// Saving a part of the setup, and what to show while that happens. The button
// stays busy until the next page is ready, so there is no gap in between.
export function useSave() {
  const { setSetup } = useSetup();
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

  async function save(method: "POST" | "PUT" | "PATCH", path: string, body?: object): Promise<RequestFailure | undefined> {
    const result = await sendRequest<Setup>(method, `/api/setup/${path}`, body);
    if (result.failure) return result.failure;
    setSetup(result.data);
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
