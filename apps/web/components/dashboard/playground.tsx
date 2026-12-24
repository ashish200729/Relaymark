"use client";

import { PLAYGROUND_EVENTS, type PlaygroundProgress, type PlaygroundSent } from "@relaymark/shared";
import { useRef, useState } from "react";
import { Composer } from "@/components/playground/composer";
import { Scenarios, type Run } from "@/components/playground/scenarios";
import { TestApp } from "@/components/playground/test-app";
import { ButtonLink } from "@/components/ui/button";
import { FailureAlert } from "@/components/ui/failure-alert";
import { Alert, EmptyState, RowsSkeleton } from "@/components/ui/feedback";
import { formatCount } from "@/lib/format";
import { sendRequest, type RequestFailure } from "@/lib/send-request";
import { LIVE_MS, useLive, useWhileVisible } from "@/lib/use-live";
import { getPlaygroundApps } from "./find-routes";
import { Intro } from "./intro";
import { LiveEvents } from "./live-events";
import { LoadFailure } from "./load-failure";
import type { DashboardSource } from "./workspace/types";
import { useWorkspace } from "./workspace/workspace";

// Someone is watching for exactly this, so it looks more often than other pages.
const WATCH_MS = 1_500;

// Makes the test apps and the simulated sources when they are not there yet, and
// keeps trying until they are.
function usePlaygroundApps() {
  const { sources, destinations, change } = useWorkspace();
  const [failure, setFailure] = useState<RequestFailure>();
  const [tries, setTries] = useState(0);
  useWhileVisible(
    async () => {
      const result = await change("PUT", "/api/playground", {});
      setFailure(result.failure);
      if (!result.failure) return "done";
    },
    LIVE_MS,
    String(tries),
  );
  return { apps: getPlaygroundApps(sources, destinations), failure, retry: () => setTries(tries + 1) };
}

interface Outcome {
  // Different each time, so a message that repeats is announced again.
  number: number;
  explanation?: string;
  failure?: RequestFailure;
  refused?: { amount: number; source: DashboardSource | undefined };
}

// Sets how the apps answer, then sends. It stops at the first thing that fails.
function useRun(onDone: () => void) {
  const { sources, change } = useWorkspace();
  const [runningId, setRunningId] = useState<string>();
  const [outcome, setOutcome] = useState<Outcome>({ number: 0 });

  async function perform({ behaviours = [], request, explain }: Run): Promise<Omit<Outcome, "number">> {
    for (const { app, behaviour } of behaviours) {
      const { failure } = await change("PATCH", `/api/destinations/${app.id}`, { behaviour });
      if (failure) return { failure };
    }
    if (!request) return { explanation: explain(0) };
    const result = await sendRequest<PlaygroundSent>("POST", "/api/playground", request);
    if (result.failure) return { failure: result.failure };
    const { eventIds, refused } = result.data;
    const source = sources.find(({ kind, isSimulated }) => isSimulated && kind === PLAYGROUND_EVENTS[request.event].kind);
    return {
      explanation: eventIds.length > 0 ? explain(eventIds.length) : undefined,
      refused: refused > 0 ? { amount: refused, source } : undefined,
    };
  }

  async function run(wanted: Run) {
    setRunningId(wanted.id);
    const next = await perform(wanted);
    setOutcome((last) => ({ ...next, number: last.number + 1 }));
    setRunningId(undefined);
    onDone();
  }

  return { runningId, outcome, run };
}

function Refused({ amount, source }: NonNullable<Outcome["refused"]>) {
  const isDisabled = source && !source.isEnabled;
  return (
    <Alert
      action={
        isDisabled && (
          <ButtonLink href={`/dashboard/sources/${source.id}`} size="sm">
            Open {source.name}
          </ButtonLink>
        )
      }
      title={`${formatCount(amount, "event")} ${amount === 1 ? "was" : "were"} refused`}
      tone="waiting"
    >
      {isDisabled ? `${source.name} is disabled, so its address takes no events.` : "They were not saved, so nothing is delivered. Send them again."}
    </Alert>
  );
}

export function Playground() {
  const { sources } = useWorkspace();
  const { apps, failure: notReady, retry: prepareAgain } = usePlaygroundApps();
  const progress = useLive<PlaygroundProgress>("/api/playground", WATCH_MS);
  const results = useRef<HTMLElement>(null);
  const { runningId, outcome, run } = useRun(() => {
    progress.retry();
    // On a phone, what happens is below what was pressed.
    results.current?.scrollIntoView({ block: "nearest" });
  });
  const { explanation, refused, failure, number } = outcome;
  const { data } = progress;

  return (
    <>
      <Intro rest="Then bring it back." title="Break something on purpose.">
        Send made-up events to two test apps, choose how each app answers, and watch what Relaymark does. Everything in between
        is real: the addresses, the signatures, the queue and the retries. Nothing goes to your own apps.
      </Intro>
      {apps.length === 0 ? (
        <div className="mt-9">
          {notReady ? <LoadFailure failure={notReady} onRetry={prepareAgain} /> : <RowsSkeleton label="Making two test apps" />}
        </div>
      ) : (
        <>
          <div className="mt-8">
            <Scenarios
              apps={apps}
              hasGivenUp={data?.destinations.some(({ deliveries }) => deliveries["needs-you"] > 0) ?? false}
              onRun={(wanted) => void run(wanted)}
              runningId={runningId}
            />
            <p className="mt-3 min-h-5 text-ui text-pretty text-soft-foreground" role="status">
              {explanation ?? (number === 0 && "Press one, and watch the apps below.")}
            </p>
            {refused && (
              <div className="mt-3">
                <Refused {...refused} />
              </div>
            )}
            <FailureAlert failure={failure && { ...failure, number }} />
          </div>
          <div className="mt-8 grid gap-x-12 gap-y-10 lg:grid-cols-[21rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
            <div className="min-w-0 lg:row-span-2">
              <Composer
                isBusy={runningId !== undefined}
                isRunning={runningId === "own"}
                onRun={(wanted) => void run(wanted)}
                source={sources.find(({ kind, isSimulated }) => isSimulated && kind === "custom")}
              />
            </div>
            <section aria-label="How the apps answer" className="@container min-w-0 max-lg:order-first" ref={results}>
              <h3 className="mb-3 text-sm font-medium">How the apps answer</h3>
              <ul className="grid gap-3 @2xl:grid-cols-2">
                {apps.map((app) => (
                  <TestApp app={app} counts={data?.destinations.find(({ id }) => id === app.id)} key={app.id} />
                ))}
              </ul>
            </section>
            <section aria-label="What was sent" className="min-w-0">
              <h3 className="mb-3 text-sm font-medium">What was sent</h3>
              {!data ? (
                progress.failure ? <LoadFailure failure={progress.failure} onRetry={progress.retry} /> : <RowsSkeleton label="Loading events" />
              ) : data.events === 0 ? (
                <div className="grid min-h-72 place-items-center rounded-2xl border border-dashed border-border-strong">
                  <EmptyState title="Nothing sent yet">
                    Start with “One app goes down”. {apps[0]?.name} misses 10 payments{apps[1] && `, and ${apps[1].name} gets every one of them`}.
                  </EmptyState>
                </div>
              ) : (
                <LiveEvents everyMs={WATCH_MS} nothing="Nothing sent yet." query="simulated=1" />
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}
