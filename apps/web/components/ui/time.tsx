"use client";

import { useSyncExternalStore } from "react";

const clock = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;
const exact = { ...clock, second: "2-digit" } as const;
const day = { day: "numeric", month: "short" } as const;

const subscribeToNothing = () => () => {};

interface TimeProps {
  iso: string;
  // Adds the day, or adds it only when that is not today.
  withDate?: boolean | "if-not-today";
  // A time shown nearby. The day is added when this one is on another.
  near?: string;
  // Leaves out the seconds.
  isShort?: boolean;
}

function format({ iso, withDate = false, near, isShort = false }: TimeProps, timeZone?: string): string {
  const date = new Date(iso);
  const getDay = (of: Date) => of.toLocaleDateString("en-GB", { ...day, timeZone });
  const isOtherDay = (than: Date) => getDay(date) !== getDay(than);
  const needsDay = near ? isOtherDay(new Date(near)) : withDate === "if-not-today" ? isOtherDay(new Date()) : withDate;
  const time = date.toLocaleTimeString("en-GB", { ...(isShort || (needsDay && withDate !== true) ? clock : exact), timeZone });
  // Joined here: browsers disagree on what goes between a day and a time.
  return needsDay ? `${getDay(date)}, ${time}` : time;
}

// The server does not know the reader's time zone, so it renders UTC and the
// browser switches to local time.
export function Time(props: TimeProps) {
  const text = useSyncExternalStore(
    subscribeToNothing,
    () => format(props),
    () => format(props, "UTC"),
  );
  return (
    <time className="whitespace-nowrap tabular-nums" dateTime={props.iso} title={props.iso}>
      {text}
    </time>
  );
}
