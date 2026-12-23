"use client";

import { useSyncExternalStore } from "react";

const time = { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" } as const;
const dateAndTime = { day: "numeric", month: "short", ...time } as const;

const subscribeToNothing = () => () => {};

interface TimeProps {
  iso: string;
  withDate?: boolean;
}

// The server does not know the reader's time zone, so it renders UTC and the
// browser switches to local time.
export function Time({ iso, withDate = false }: TimeProps) {
  const options = withDate ? dateAndTime : time;
  const text = useSyncExternalStore(
    subscribeToNothing,
    () => new Date(iso).toLocaleString("en-GB", options),
    () => new Date(iso).toLocaleString("en-GB", { ...options, timeZone: "UTC" }),
  );
  return (
    <time className="whitespace-nowrap tabular-nums" dateTime={iso} title={iso}>
      {text}
    </time>
  );
}
