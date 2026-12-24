"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { readData, type ApiPath, type RequestFailure } from "./send-request";

export const LIVE_MS = 5_000;

// Does something now, and again a while after it finished. It rests while the tab
// is hidden, and starts at once when someone comes back. A different key starts
// it again.
export function useWhileVisible(work: (signal: AbortSignal) => Promise<void>, everyMs: number | undefined, key = "") {
  const run = useEffectEvent(work);
  useEffect(() => {
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isRunning = false;

    async function start() {
      if (isRunning || document.visibilityState === "hidden") return;
      clearTimeout(timer);
      isRunning = true;
      await run(stop.signal);
      isRunning = false;
      if (everyMs !== undefined && !stop.signal.aborted) timer = setTimeout(() => void start(), everyMs);
    }

    void start();
    document.addEventListener("visibilitychange", start);
    return () => {
      stop.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", start);
    };
  }, [everyMs, key]);
}

export interface Live<Data> {
  // The last answer. After a failure it stays, because old data beats none.
  data?: Data;
  // The answer belongs to the path before this one.
  isOld: boolean;
  failure?: RequestFailure;
  retry: () => void;
}

// Reads something and keeps it fresh. Without a path it reads nothing. Leave out
// the time for something that does not change.
export function useLive<Data>(path: ApiPath | undefined, everyMs?: number): Live<Data> {
  const [answer, setAnswer] = useState<{ path: ApiPath; data: Data }>();
  const [problem, setProblem] = useState<{ path: ApiPath; failure: RequestFailure }>();
  const [tries, setTries] = useState(0);

  useWhileVisible(
    async (signal) => {
      if (!path) return;
      const result = await readData<Data>(path, signal);
      if (signal.aborted) return;
      setProblem(result.failure && { path, failure: result.failure });
      if (!result.failure) setAnswer({ path, data: result.data });
    },
    everyMs,
    `${path} ${tries}`,
  );

  return {
    data: answer?.data,
    isOld: answer !== undefined && answer.path !== path,
    failure: problem?.path === path ? problem?.failure : undefined,
    retry: () => setTries(tries + 1),
  };
}
