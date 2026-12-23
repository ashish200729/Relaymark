"use client";

import { useEffect, useRef, useState } from "react";
import { StatusBadge } from "@/components/events/status-badge";
import type { DeliveryStatus } from "@/components/events/types";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/checkbox";
import { cx } from "@/lib/cx";
import { formatCount } from "@/lib/format";
import { calm, countWaiting, isMoving, setOnline, STEP_MS, takeStep, type Outage } from "./outage";
import { Painting } from "./painting";

function describe(outage: Outage): { title: string; detail: string } {
  const waiting = countWaiting(outage);
  if (!outage.online) {
    return {
      title: "Shop app is offline",
      detail: waiting > 0 ? `${formatCount(waiting, "event")} saved, waiting` : "New events will be saved",
    };
  }
  if (waiting > 0) return { title: "Shop app is back", detail: `${formatCount(waiting, "event")} left to deliver` };
  if (outage.hasHappened) {
    return { title: "Nothing was lost", detail: `All ${formatCount(outage.events.length, "event")} delivered` };
  }
  return { title: "Both apps are up", detail: `${formatCount(outage.events.length, "event")} delivered` };
}

function LiveStatus({ status }: { status: DeliveryStatus }) {
  return (
    <span
      className="inline-flex transition-[opacity,scale] duration-300 ease-out starting:scale-95 starting:opacity-0"
      key={status}
    >
      <StatusBadge status={status} />
    </span>
  );
}

const columns = "grid grid-cols-[minmax(0,1fr)_5.5rem_5.25rem] items-center gap-x-2 px-4 sm:grid-cols-[minmax(0,1fr)_8rem_7rem] sm:px-5";

function OutageCard({ outage, onChange }: { outage: Outage; onChange: (online: boolean) => void }) {
  const { title, detail } = describe(outage);

  return (
    <div className="overflow-hidden rounded-2xl bg-card shadow-float">
      <div className="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <p className="font-medium" role="status">
            {title}
          </p>
          <p className="text-ui text-muted-foreground tabular-nums">{detail}</p>
        </div>
        <div className="shrink-0">
          <Switch checked={outage.online} label="Shop app" onChange={onChange} />
        </div>
      </div>
      <div aria-label="Sample events" role="table">
        <div className="border-y bg-background" role="rowgroup">
          <div className={cx(columns, "h-9 text-ui text-muted-foreground")} role="row">
            <span role="columnheader">Event</span>
            <span role="columnheader">Shop app</span>
            <span role="columnheader">Warehouse</span>
          </div>
        </div>
        {/* A fixed height: new events push older ones out of sight, never the page. */}
        <div className="h-78 overflow-hidden mask-b-from-75%" role="rowgroup">
          {outage.events.slice(0, 7).map((event) => (
            <div
              className="grid grid-rows-[1fr] transition-[grid-template-rows,opacity] duration-500 ease-out starting:grid-rows-[0fr] starting:opacity-0"
              key={event.id}
              role="presentation"
            >
              <div className="min-h-0 overflow-hidden" role="presentation">
                <div className={cx(columns, "h-13 border-b")} role="row">
                  <span className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-3" role="cell">
                    <span className="truncate font-mono text-ui">{event.type}</span>
                    <span className="truncate text-xs text-muted-foreground sm:text-ui">{event.source}</span>
                  </span>
                  <span role="cell">
                    <LiveStatus status={event.shop} />
                  </span>
                  <span role="cell">
                    <LiveStatus status={event.warehouse} />
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Hero() {
  const [outage, setOutage] = useState(calm);
  const card = useRef<HTMLDivElement>(null);
  const moving = isMoving(outage);

  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(() => setOutage(takeStep), STEP_MS);
    return () => clearInterval(timer);
  }, [moving]);

  function change(online: boolean) {
    setOutage((current) => setOnline(current, online));
  }

  function changeAndShow() {
    change(!outage.online);
    // On a phone the list starts below the button.
    const calmly = matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.current?.scrollIntoView({ block: "nearest", behavior: calmly ? "auto" : "smooth" });
  }

  return (
    <section className="relative">
      <div className="relative z-10 mx-auto flex max-w-3xl flex-col items-center px-5 pt-16 text-center sm:pt-24">
        <h1 className="enter text-[2.5rem]/[1.05] font-medium tracking-[-0.04em] sm:text-6xl/[1.04] lg:text-[4.25rem]/[1.04]">
          <span className="block text-muted-foreground">Your server went down.</span>
          <span className="block">Nothing went missing.</span>
        </h1>
        <p className="enter mt-5 max-w-[34rem] text-lg/7 text-pretty text-soft-foreground [--enter-delay:80ms]">
          Relaymark saves every webhook the moment it arrives, then delivers it when your app is ready.
        </p>
        <div className="enter mt-8 flex flex-col items-center gap-3 [--enter-delay:150ms]">
          <Button className="min-w-60" onClick={changeAndShow} size="lg" variant="primary">
            {outage.online ? "Take the shop app offline" : "Bring it back online"}
          </Button>
          <p className="text-ui text-soft-foreground">Try it here. The events are samples.</p>
        </div>
      </div>

      <div className="relative -mt-24 px-4 pt-36 pb-52 sm:pb-64 lg:min-h-[52vw]">
        <div aria-hidden="true" className="absolute inset-0 overflow-hidden mask-t-from-72% mask-b-from-88%">
          <Painting
            className="object-[33%_100%] lg:object-bottom"
            name="storm"
            preload
            sizes="(max-width: 1024px) 1500px, 110vw"
          />
          {/* The weather follows the outage. */}
          <span
            className={cx(
              "absolute inset-0 bg-art-storm transition-opacity duration-[1600ms] ease-color",
              outage.online ? "opacity-0" : "opacity-100",
            )}
          />
        </div>
        <div className="enter-far relative mx-auto max-w-3xl scroll-my-6 [--enter-delay:220ms]" ref={card}>
          <OutageCard onChange={change} outage={outage} />
        </div>
      </div>
    </section>
  );
}
