"use client";

import type { IncidentPage } from "@relaymark/shared";
import { useState } from "react";
import { readData, type RequestFailure } from "@/lib/send-request";
import { LIVE_MS, useWhileVisible } from "@/lib/use-live";

const getPath = (beforeId?: string) => (beforeId ? (`/api/incidents?before=${beforeId}` as const) : "/api/incidents");

// Puts the newest first page in front of the older ones. An open incident that
// ends moves down the list, and may leave the first page. Then it starts again,
// because a list with a hole in it would hide one.
function mergeFirst(loaded: IncidentPage | undefined, page: IncidentPage): IncidentPage {
  const last = page.incidents.at(-1);
  const end = loaded?.incidents.findIndex(({ id }) => id === last?.id) ?? -1;
  if (!loaded || end === -1) return page;
  const isHere = ({ id }: { id: string }) => page.incidents.some((incident) => incident.id === id);
  if (!loaded.incidents.slice(0, end).every(isHere)) return page;
  return { ...page, incidents: [...page.incidents, ...loaded.incidents.slice(end + 1)], hasMore: loaded.hasMore };
}

// Every incident, the open ones first. The first page stays up to date.
export function useIncidents() {
  const [loaded, setLoaded] = useState<IncidentPage>();
  const [failure, setFailure] = useState<RequestFailure>();
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [tries, setTries] = useState(0);

  useWhileVisible(
    async (signal) => {
      const result = await readData<IncidentPage>(getPath(), signal);
      if (signal.aborted) return;
      setFailure(result.failure);
      if (!result.failure) setLoaded((current) => mergeFirst(current, result.data));
    },
    LIVE_MS,
    String(tries),
  );

  async function loadMore() {
    const last = loaded?.incidents.at(-1);
    if (!last || isLoadingMore) return;
    setIsLoadingMore(true);
    const result = await readData<IncidentPage>(getPath(last.id), new AbortController().signal);
    setIsLoadingMore(false);
    setFailure(result.failure);
    if (result.failure) return;
    const { incidents, hasMore } = result.data;
    // Only when it still continues where the list ends.
    setLoaded((current) =>
      current?.incidents.at(-1)?.id === last.id ? { ...current, incidents: [...current.incidents, ...incidents], hasMore } : current,
    );
  }

  return { page: loaded, failure, isLoadingMore, loadMore, retry: () => setTries(tries + 1) };
}
