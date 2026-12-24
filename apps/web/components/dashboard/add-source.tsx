"use client";

import { checkName, SOURCE_KINDS, type Added, type SourceKind } from "@relaymark/shared";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type SubmitEvent } from "react";
import { SourceGlyph, sourceNames } from "@/components/events/source-kinds";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FailureAlert } from "@/components/ui/failure-alert";
import { Field, Input } from "@/components/ui/field";
import { cx } from "@/lib/cx";
import { Checklist } from "./checklist";
import { getPlaygroundApps } from "./find-routes";
import { useSubmit } from "./use-save";
import type { DashboardSource } from "./workspace/types";
import { useWorkspace } from "./workspace/workspace";

// "Stripe", or "Stripe 2" when there is one already. A custom source is named by hand.
function suggestName(kind: SourceKind, sources: DashboardSource[]): string {
  if (kind === "custom") return "";
  const names = sources.map(({ name }) => name);
  let name = sourceNames[kind];
  for (let number = 2; names.includes(name); number += 1) name = `${sourceNames[kind]} ${number}`;
  return name;
}

function KindChoice({ value, onChange }: { value: SourceKind; onChange: (kind: SourceKind) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Service</legend>
      <div className="grid grid-cols-2 gap-2">
        {SOURCE_KINDS.map((kind) => (
          <label
            className={cx(
              "flex h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3 text-ui font-medium transition duration-300 ease-spring active:scale-[0.98] active:duration-75",
              "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground",
              kind === value ? "border-foreground" : "text-soft-foreground hover:border-control",
            )}
            key={kind}
          >
            <input checked={kind === value} className="sr-only" name="kind" onChange={() => onChange(kind)} type="radio" />
            <SourceGlyph className="size-3.5 shrink-0" kind={kind} />
            {sourceNames[kind]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// Asks only what is needed to make an address. The rest is on the source's own
// page, because a service gives out its secret only after it has the address.
export function AddSource({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const formId = useId();
  const { sources, destinations, change } = useWorkspace();
  const [kind, setKind] = useState<SourceKind>("stripe");
  const [typed, setTyped] = useState<string>();
  const [error, setError] = useState<string>();
  const [destinationIds, setDestinationIds] = useState(() => {
    // Real events go to the playground only when someone asks for it.
    const testApps = getPlaygroundApps(sources, destinations);
    return destinations.filter((destination) => !testApps.includes(destination)).map(({ id }) => id);
  });
  const { state, failure, submit } = useSubmit();
  const input = useRef<HTMLInputElement>(null);
  const name = typed ?? suggestName(kind, sources);

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const problem = checkName(name.trim());
    setError(problem);
    if (problem) return input.current?.focus();
    await submit(async () => {
      const added = await change<Added>("POST", "/api/sources", { kind, name: name.trim(), destinationIds });
      if (added.failure) return added.failure;
      onClose();
      router.push(`/dashboard/sources/${added.data.id}`);
    });
  }

  return (
    <Dialog
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button busyLabel="Adding…" form={formId} state={state === "done" ? "busy" : state} type="submit" variant="primary">
            Add source
          </Button>
        </>
      }
      onClose={onClose}
      open={open}
      title="Add a source"
    >
      <form className="flex flex-col gap-5" id={formId} noValidate onSubmit={handleSubmit}>
        <KindChoice
          onChange={(next) => {
            setKind(next);
            setError(undefined);
          }}
          value={kind}
        />
        <Field error={error} hint="Shown next to its events." label="Name">
          <Input
            autoComplete="off"
            onChange={({ target }) => {
              setTyped(target.value);
              if (error) setError(checkName(target.value.trim()));
            }}
            placeholder="Warehouse scanner"
            ref={input}
            value={name}
          />
        </Field>
        <Checklist chosen={destinationIds} items={destinations} legend="Send its events to" onChange={setDestinationIds} />
      </form>
      <FailureAlert failure={failure} />
    </Dialog>
  );
}
