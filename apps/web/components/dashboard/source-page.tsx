"use client";

import { checkName, checkSecret, needsSecret } from "@relaymark/shared";
import { use, useRef, useState, type SubmitEvent } from "react";
import { getSecretHint, SecretInput } from "@/components/events/secret-input";
import { SimulatedTag } from "@/components/events/simulated-tag";
import { sourceGuides } from "@/components/events/source-guides";
import { SourceSignal } from "@/components/events/source-signal";
import { SourceMark, sourceNames } from "@/components/events/source-kinds";
import { Button, ButtonLink } from "@/components/ui/button";
import { Switch } from "@/components/ui/checkbox";
import { CopyButton } from "@/components/ui/copy-button";
import { FailureAlert } from "@/components/ui/failure-alert";
import { Field } from "@/components/ui/field";
import { formatNames } from "@/lib/format";
import { State } from "./connection-row";
import { ConnectionSwitches } from "./connection-switches";
import { Intro } from "./intro";
import { NotHere } from "./not-here";
import { DashboardPage } from "./page";
import { getDestinationsFor } from "./find-routes";
import { SavedField } from "./saved-field";
import { Section } from "./section";
import { DeleteSource, getSourceState, lacksSecret } from "./sources";
import { useInstantSave, useSubmit } from "./use-save";
import type { DashboardSource } from "./workspace/types";
import { useWorkspace } from "./workspace/workspace";

// Lets someone see an event arrive before anything is connected.
const makeExample = (address: string) =>
  `curl ${address} -H "content-type: application/json" -H "webhook-id: example-1" -d '{"type":"stock.changed","summary":"Olive wood board: 3 left"}'`;

function Address({ source }: { source: DashboardSource }) {
  const { address, kind, isEnabled } = source;
  const isLocal = new URL(address).hostname === "localhost";
  return (
    <>
      <div className="flex items-center gap-2 rounded-control border border-border-strong bg-background p-1 pl-3">
        <code className="min-w-0 flex-1 truncate font-mono text-xs/5" title={address}>
          {address}
        </code>
        <CopyButton text={address} variant="secondary" />
      </div>
      <div className="mt-2.5 flex flex-col gap-2">
        {isEnabled && <SourceSignal source={source} />}
        {isLocal && (
          <p className="text-ui text-pretty text-muted-foreground">
            This address only works on this computer. Services on the internet reach it once Relaymark is online.
          </p>
        )}
        {kind === "custom" && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-ui text-muted-foreground">
            <p className="min-w-0 flex-1 basis-72 text-pretty">
              Send JSON with POST. Give each event an ID in a <code className="font-mono text-xs">webhook-id</code> header, so one that is
              sent twice counts once.
            </p>
            <CopyButton label="Copy an example" text={makeExample(address)} />
          </div>
        )}
      </div>
    </>
  );
}

function SecretForm({ source: { id, kind, hasSecret } }: { source: DashboardSource }) {
  const { change } = useWorkspace();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();
  const { state, failure, submit, reset } = useSubmit();
  const input = useRef<HTMLInputElement>(null);
  const typed = value.trim();

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const problem = checkSecret(kind, typed);
    setError(problem);
    if (problem) return input.current?.focus();
    const isSaved = await submit(async () => (await change("PATCH", `/api/sources/${id}`, { secret: typed })).failure);
    // Something else may have been pasted in the meantime.
    if (isSaved) setValue((current) => (current.trim() === typed ? "" : current));
  }

  return (
    <form noValidate onSubmit={handleSubmit}>
      <Field error={error} hint={getSecretHint(kind, typed)} hidesLabel label={hasSecret ? "New signing secret" : "Signing secret"}>
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <SecretInput
              hasSaved={hasSecret}
              kind={kind}
              onChange={(next) => {
                setValue(next);
                reset();
                if (error) setError(checkSecret(kind, next.trim()));
              }}
              ref={input}
              value={value}
            />
          </div>
          <Button busyLabel="Saving…" doneLabel="Saved" size="field" state={state} type="submit">
            Save
          </Button>
        </div>
      </Field>
      <FailureAlert failure={failure} />
    </form>
  );
}

// The rest of the sentence that starts with its name, and what to do next.
function describe(source: DashboardSource, goesTo: string[]): { rest: string; advice: string } {
  const advice = source.isSimulated
    ? "The playground sends made-up events from it. They only go to test apps."
    : "Each destination gets its own copy of every event.";
  if (!source.isEnabled) return { rest: "is disabled.", advice: "Its address refuses events until you enable it again." };
  if (lacksSecret(source)) {
    return {
      rest: "needs its signing secret.",
      advice:
        source.kind === "github"
          ? "Make a secret below, then give GitHub that secret and the address."
          : `Give ${sourceNames[source.kind]} the address below, then paste the secret it gives you.`,
    };
  }
  if (goesTo.length > 0) {
    return { rest: `goes to ${formatNames(goesTo, "destination")}.`, advice };
  }
  return source.destinationIds.length > 0
    ? { rest: "goes nowhere right now.", advice: "Every destination it goes to is disabled. Its events are kept for them." }
    : { rest: "goes nowhere yet.", advice: "Choose at least one destination below, or its events have no place to go." };
}

function SourceDetails({ source }: { source: DashboardSource }) {
  const { destinations, change } = useWorkspace();
  const [isDeleting, setIsDeleting] = useState(false);
  const { id, kind, name, address, destinationIds, isSimulated } = source;
  // Anyone may send it JSON. The others only take what the playground signed.
  const hasAddress = !isSimulated || !needsSecret(kind);
  const possible = destinations.filter(({ url }) => url === null || !isSimulated);
  const save = async (changes: object) => (await change("PATCH", `/api/sources/${id}`, changes)).failure;
  const [isEnabled, setIsEnabled] = useInstantSave(source.isEnabled, (next) => save({ isEnabled: next }));
  const goesTo = getDestinationsFor(source, destinations).map((destination) => destination.name);

  const { rest, advice } = describe({ ...source, isEnabled }, goesTo);

  return (
    <DashboardPage parent={{ href: "/dashboard/sources", label: "Sources" }} title={name}>
      <div className="mb-4 flex items-center gap-3">
        <SourceMark kind={kind} />
        <State {...getSourceState({ ...source, isEnabled })} />
        {isSimulated && <SimulatedTag />}
      </div>
      <div className="mb-9">
        <Intro
          actions={
            <>
              <ButtonLink href={`/dashboard/events?source=${id}`}>See its events</ButtonLink>
              {hasAddress && <CopyButton label="Copy URL" size="md" text={address} variant="primary" />}
            </>
          }
          rest={rest}
          title={name}
        >
          {advice}
        </Intro>
      </div>
      {hasAddress && (
        <Section note={sourceGuides[kind].address} title="Webhook URL">
          <Address source={{ ...source, isEnabled }} />
        </Section>
      )}
      {needsSecret(kind) && !isSimulated && (
        <Section
          note={`Proves that an event really came from ${sourceNames[kind]}. It is encrypted, and never shown again.`}
          title="Signing secret"
        >
          <SecretForm source={source} />
        </Section>
      )}
      <Section note="One that is slow or down never holds up the others." title="Destinations">
        {possible.length > 0 ? (
          <ConnectionSwitches
            connections={possible.map((destination) => ({
              sourceId: id,
              destinationId: destination.id,
              isConnected: destinationIds.includes(destination.id),
              name: destination.name,
              detail: destination.isEnabled ? (destination.url ?? "Our test app") : "Disabled",
            }))}
            label="Destinations"
          />
        ) : (
          <ButtonLink href="/dashboard/destinations">Go to destinations</ButtonLink>
        )}
      </Section>
      <Section note="Shown next to its events." title="Name">
        <SavedField check={checkName} hidesLabel label="Name" save={(next) => save({ name: next })} saved={name} />
      </Section>
      <Section note="Disable it to stop events for a while. Its address stays the same." title="Status">
        <Switch checked={isEnabled} label="Enabled" onChange={setIsEnabled} />
      </Section>
      <Section note="Its address stops working at once, and cannot be brought back." title="Delete">
        <Button icon="trash" onClick={() => setIsDeleting(true)}>
          Delete source
        </Button>
      </Section>
      <DeleteSource leaveTo="/dashboard/sources" onClose={() => setIsDeleting(false)} source={isDeleting ? source : undefined} />
    </DashboardPage>
  );
}

export function SourcePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const source = useWorkspace().sources.find((each) => each.id === id);
  if (!source) return <NotHere href="/dashboard/sources" label="All sources" title="This source is not here" />;
  return <SourceDetails key={id} source={source} />;
}
