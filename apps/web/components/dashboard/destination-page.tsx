"use client";

import { checkAppUrl, checkName, RETRY_HOURS, type Destination, type RetryHours } from "@relaymark/shared";
import { use, useState } from "react";
import { HealthSummary, useDestinationHealth } from "@/components/overview/destination-health";
import { Button, ButtonLink } from "@/components/ui/button";
import { Switch } from "@/components/ui/checkbox";
import { FailureAlert } from "@/components/ui/failure-alert";
import { RowsSkeleton } from "@/components/ui/feedback";
import { Segmented } from "@/components/ui/segmented";
import { formatHours, formatNames } from "@/lib/format";
import type { RequestFailure } from "@/lib/send-request";
import { SimulatedTag } from "@/components/events/simulated-tag";
import { BehaviourChoice } from "./behaviour-choice";
import { State } from "./connection-row";
import { ConnectionSwitches } from "./connection-switches";
import { DeleteDestination, DestinationMark, getDestinationState } from "./destinations";
import { getPlaygroundApps } from "./find-routes";
import { Intro } from "./intro";
import { NotHere } from "./not-here";
import { DashboardPage } from "./page";
import { SavedField } from "./saved-field";
import { Section } from "./section";
import { getSourceState } from "./sources";
import { TestAnswer } from "./test-answer";
import { useInstantSave } from "./use-save";
import type { DashboardSource } from "./workspace/types";
import { useWorkspace } from "./workspace/workspace";

const retryOptions = RETRY_HOURS.map((hours) => ({ value: String(hours), label: formatHours(hours) }));
// How many tries fit in each. Longer waits are a little random, so it is about this many.
const tries: Record<string, number> = { 1: 8, 24: 20, 72: 44 } satisfies Record<RetryHours, number>;

// The rest of the sentence that starts with its name, and what to do next.
function describe({ id, url, isEnabled }: Destination, sources: DashboardSource[]): { rest: string; advice: string } {
  if (!isEnabled) {
    return { rest: "is disabled.", advice: "Its events are kept, and sent once you enable it again. You can still send it a test." };
  }
  const connected = sources.filter(({ destinationIds }) => destinationIds.includes(id));
  if (connected.length === 0) return { rest: "gets nothing yet.", advice: "Choose at least one source below." };
  const comesFrom = connected.filter((source) => source.isEnabled).map(({ name }) => name);
  if (comesFrom.length === 0) return { rest: "gets nothing right now.", advice: "Every source that goes to it is disabled." };
  return {
    rest: `gets events from ${formatNames(comesFrom, "source")}.`,
    advice: url ?? "This is our test app. You choose how it answers.",
  };
}

function DestinationDetails({ destination }: { destination: Destination }) {
  const { sources, change, test, testing } = useWorkspace();
  const health = useDestinationHealth();
  const observed = health.find(destination.id);
  const [isDeleting, setIsDeleting] = useState(false);
  const [failure, setFailure] = useState<RequestFailure & { number: number }>();
  const { id, name, url, lastTest } = destination;
  const save = async (changes: object) => (await change("PATCH", `/api/destinations/${id}`, changes)).failure;
  const [isEnabled, setIsEnabled] = useInstantSave(destination.isEnabled, (next) => save({ isEnabled: next }));
  const [retryHours, setRetryHours] = useInstantSave(String(destination.retryHours), (next) => save({ retryHours: Number(next) }));
  const { rest, advice } = describe({ ...destination, isEnabled }, sources);
  // What the playground sends is only for its test apps. One that was connected when
  // the page opened stays, so a switch does not go away under someone's hand.
  const [isOfPlayground] = useState(() => getPlaygroundApps(sources, [destination]).length > 0);
  const possible = sources.filter(({ isSimulated }) => isOfPlayground || !isSimulated);

  async function runTest() {
    const { failure: problem } = await test(destination);
    setFailure((last) => problem && { ...problem, number: (last?.number ?? 0) + 1 });
  }

  return (
    <DashboardPage parent={{ href: "/dashboard/destinations", label: "Destinations" }} title={name}>
      <div className="mb-4 flex items-center gap-3">
        <DestinationMark destination={destination} />
        {!health.isLoading && <State {...getDestinationState({ ...destination, isEnabled }, observed)} />}
        {getPlaygroundApps(sources, [destination]).length > 0 && <SimulatedTag />}
      </div>
      <div className="mb-9">
        <Intro
          actions={
            <Button busyLabel="Testing…" icon="send" onClick={runTest} state={testing.has(id) ? "busy" : "idle"} variant="primary">
              Send test
            </Button>
          }
          rest={rest}
          title={name}
        >
          <span className="wrap-anywhere">{advice}</span>
        </Intro>
        <FailureAlert failure={failure} />
      </div>
      <Section note="What it really answered to your events, and the last answer in full." title="Last 24 hours">
        {health.isLoading ? <RowsSkeleton label="Loading its answers" rows={2} /> : <HealthSummary health={observed} />}
      </Section>
      <Section
        note={
          url === null
            ? "What came back the last time you sent it a test."
            : "A test really sends a small JSON event, relaymark.test, to the address below. We wait 10 seconds for an answer."
        }
        title="Last test"
      >
        <div role="status">
          {lastTest ? (
            <TestAnswer isTestApp={url === null} test={lastTest} />
          ) : (
            <p className="rounded-2xl border border-dashed border-border-strong px-4 py-5 text-center text-ui text-muted-foreground">
              Not tested yet. Send a test to see what it answers.
            </p>
          )}
        </div>
      </Section>
      {url === null ? (
        <Section note="Break it on purpose, to see how Relaymark handles that. Every event sent to it is answered this way." title="How it answers">
          <BehaviourChoice destination={destination} />
        </Section>
      ) : (
        <Section note="Where your app handles webhooks. It has to start with https." title="Address">
          <SavedField check={checkAppUrl} hidesLabel isUrl label="URL" save={(next) => save({ url: next })} saved={url} />
        </Section>
      )}
      <Section note="Only events from the sources you turn on here are sent to it." title="Sources">
        {possible.length > 0 ? (
          <ConnectionSwitches
            connections={possible.map((source) => ({
              sourceId: source.id,
              destinationId: id,
              isConnected: source.destinationIds.includes(id),
              name: source.name,
              detail: source.isSimulated ? "Simulated, from the playground" : getSourceState(source).label,
            }))}
            label="Sources"
          />
        ) : (
          <ButtonLink href="/dashboard/sources">Go to sources</ButtonLink>
        )}
      </Section>
      <Section
        note="When it does not accept an event, keep trying for this long. After that, the event is marked as needing you."
        title="Recovery"
      >
        <Segmented isWide label="Keep trying for" onChange={setRetryHours} options={retryOptions} value={retryHours} />
        <p className="mt-2 text-ui text-pretty text-muted-foreground">
          About {tries[retryHours]} tries: again after 10 seconds, 30 seconds, 1 minute and 5 minutes, then less and less often, down to every 2 hours. Resending an event starts this again.
        </p>
      </Section>
      <Section note="Shown wherever its events are." title="Name">
        <SavedField check={checkName} hidesLabel label="Name" save={(next) => save({ name: next })} saved={name} />
      </Section>
      <Section note="Disable it to stop sending for a while. Its events are kept until you enable it, and your other destinations carry on." title="Status">
        <Switch checked={isEnabled} label="Enabled" onChange={setIsEnabled} />
      </Section>
      <Section note="Your sources and other destinations stay as they are." title="Delete">
        <Button icon="trash" onClick={() => setIsDeleting(true)}>
          Delete destination
        </Button>
      </Section>
      <DeleteDestination
        destination={isDeleting ? destination : undefined}
        leaveTo="/dashboard/destinations"
        onClose={() => setIsDeleting(false)}
      />
    </DashboardPage>
  );
}

export function DestinationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const destination = useWorkspace().destinations.find((each) => each.id === id);
  if (!destination) return <NotHere href="/dashboard/destinations" label="All destinations" title="This destination is not here" />;
  return <DestinationDetails destination={destination} key={id} />;
}
