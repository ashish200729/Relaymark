"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/format";
import { Painting } from "./painting";

const TOTAL = 214;
const STEP = 9;
const STEP_MS = 90;
const SHOW_DONE_MS = 2_200;

type Phase = "ready" | "sending" | "sent" | "finished";

export function Recovery() {
  const [phase, setPhase] = useState<Phase>("ready");
  const [resent, setResent] = useState(0);
  const left = TOTAL - resent;

  useEffect(() => {
    if (phase === "sending") {
      const timer = setTimeout(() => {
        const next = Math.min(resent + STEP, TOTAL);
        setResent(next);
        if (next === TOTAL) setPhase("sent");
      }, STEP_MS);
      return () => clearTimeout(timer);
    }
    if (phase === "sent") {
      const timer = setTimeout(() => setPhase("finished"), SHOW_DONE_MS);
      return () => clearTimeout(timer);
    }
  }, [phase, resent]);

  function start() {
    setResent(0);
    setPhase("sending");
  }

  return (
    <section className="mx-auto w-full max-w-6xl scroll-mt-5 px-3 sm:px-5" id="recover">
      {/* Dusk in both themes: the painting's sky is too mid-toned for dark text. */}
      <div className="relative isolate overflow-hidden rounded-3xl" data-theme="dark">
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          <Painting className="object-[80%_100%] lg:object-bottom" name="shore" sizes="(max-width: 1024px) 1400px, 1160px" />
        </div>
        <div className="reveal flex flex-col items-start gap-10 px-6 pt-14 pb-48 sm:px-12 sm:pt-20 sm:pb-60 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-md">
            <h2 className="text-3xl/[1.12] font-medium tracking-[-0.03em] sm:text-[2.75rem]/[1.1]">
              Get one event back. Or all of them.
            </h2>
            <p className="mt-4">If an app stays down too long, Relaymark tells you. When it’s fixed, resend everything it missed.</p>
          </div>
          <div className="w-full max-w-sm rounded-2xl bg-card p-5 shadow-float">
            <p className="text-ui text-muted-foreground">Shop app, sample outage</p>
            <p className="mt-1 text-xl font-medium tracking-[-0.015em] tabular-nums">
              {left === 0 ? "Nothing left to resend" : formatCount(left, "missed event")}
            </p>
            <div className="mt-4 h-1 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full origin-left rounded-full bg-foreground transition-[scale] duration-200 ease-out"
                style={{ scale: `${resent / TOTAL} 1` }}
              />
            </div>
            <Button
              busyLabel="Resending…"
              className="mt-5 min-w-36 justify-start"
              doneLabel="All delivered"
              icon="retry"
              onClick={start}
              state={phase === "sending" ? "busy" : phase === "sent" ? "done" : "idle"}
              variant="primary"
            >
              {phase === "finished" ? "Run it again" : `Resend all ${TOTAL}`}
            </Button>
            <p className="sr-only" role="status">
              {left === 0 && "Nothing left to resend"}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
