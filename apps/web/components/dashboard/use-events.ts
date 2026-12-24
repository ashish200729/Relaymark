"use client";

import type { EventPage, SavedEvent } from "@relaymark/shared";
import { useState } from "react";
import { readData, type RequestFailure } from "@/lib/send-request";
import { LIVE_MS, useWhileVisible } from "@/lib/use-live";

interface Loaded extends EventPage {
  query: string;
}

// Puts the newest page in front of the older ones that were loaded before it.
// When so much arrived that the two no longer touch, it starts again from the
// newest, because a list with a hole in it would hide events.
export function mergeNewest(loaded: Loaded | undefined, page: Loaded): Loaded {
  const last = page.events.at(-1);
  if (!loaded || loaded.query !== page.query || !page.hasMore || !last) return page;
  const end = loaded.events.findIndex(({ id }) => id === last.id);
  if (end === -1) return page;
  return { ...page, events: [...page.events, ...loaded.events.slice(end + 1)], hasMore: loaded.hasMore };
}

const getPath = (query: string, beforeId?: string) => {
  const params = new URLSearchParams(query);
  if (beforeId) params.set("before", beforeId);
  return `/api/events?${params}` as const;
};

// The events that fit a query, newest first. New ones appear by themselves.
export function useEvents(query: string, everyMs = LIVE_MS) {
  const [loaded, setLoaded] = useState<Loaded>();
  const [failure, setFailure] = useState<RequestFailure>();
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [tries, setTries] = useState(0);

  useWhileVisible(
    async (signal) => {
      const result = await readData<EventPage>(getPath(query), signal);
      if (signal.aborted) return;
      setFailure(result.failure);
      if (!result.failure) setLoaded((current) => mergeNewest(current, { ...result.data, query }));
    },
    everyMs,
    `${query} ${tries}`,
  );

  async function loadMore() {
    const last: SavedEvent | undefined = loaded?.events.at(-1);
    if (!last || !loaded?.hasMore || isLoadingMore) return;
    setIsLoadingMore(true);
    const result = await readData<EventPage>(getPath(loaded.query, last.id), new AbortController().signal);
    setIsLoadingMore(false);
    setFailure(result.failure);
    if (result.failure) return;
    const { events, hasMore } = result.data;
    // Only when it still continues where the list ends.
    setLoaded((current) =>
      current?.query === loaded.query && current.events.at(-1)?.id === last.id
        ? { ...current, events: [...current.events, ...events], hasMore }
        : current,
    );
  }

  return {
    page: loaded,
    // Someone changed the filters, and the answer is still on its way.
    isOld: loaded !== undefined && loaded.query !== query,
    failure,
    isLoadingMore,
    loadMore,
    retry: () => setTries(tries + 1),
  };
}
