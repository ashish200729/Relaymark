"use client";

import { SOURCE_KINDS, type SourceKind } from "@relaymark/shared";
import { useState, type SubmitEvent } from "react";
import { SourceMark, sourceNames } from "@/components/events/source-kinds";
import { Button, ButtonLink } from "@/components/ui/button";
import { FailureAlert } from "@/components/ui/failure-alert";
import { DrawnCheck, Icon } from "@/components/ui/icon";
import { Reveal } from "@/components/ui/reveal";
import { cx } from "@/lib/cx";
import { useSave, useSetup } from "./setup-provider";
import { StepFooter, StepHeading } from "./step";

const examples: Record<SourceKind, string> = {
  stripe: "Payments, refunds and disputes",
  shopify: "Orders, customers and stock",
  github: "Pushes, releases and deployments",
  custom: "Any service that can send a webhook",
};

interface ChoiceProps {
  kind: SourceKind;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function Choice({ kind, checked, onChange }: ChoiceProps) {
  return (
    <label
      className={cx(
        "flex cursor-pointer items-center gap-3.5 rounded-2xl border bg-card p-2.5 pr-4 transition duration-300 ease-spring active:scale-[0.985] active:duration-75",
        "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground",
        checked ? "border-foreground" : "hover:border-control",
      )}
    >
      <SourceMark kind={kind} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{sourceNames[kind]}</span>
        <span className="block text-ui text-muted-foreground">{examples[kind]}</span>
      </span>
      <input checked={checked} className="sr-only" onChange={({ target }) => onChange(target.checked)} type="checkbox" />
      <span
        aria-hidden="true"
        className={cx(
          "grid size-5 shrink-0 place-items-center rounded-full border transition-colors duration-200",
          checked ? "border-primary bg-primary text-primary-foreground" : "border-control",
        )}
      >
        <DrawnCheck drawn={checked} size={13} />
      </span>
    </label>
  );
}

export function SourcesStep() {
  const { setup, draft, updateDraft } = useSetup();
  const { state, failure, run, save, goTo } = useSave();
  const [wasEmpty, setWasEmpty] = useState(false);
  const { kinds } = draft;

  function choose(kind: SourceKind, checked: boolean) {
    setWasEmpty(false);
    updateDraft({ kinds: checked ? [...kinds, kind] : kinds.filter((each) => each !== kind) });
  }

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (kinds.length === 0) return setWasEmpty(true);
    const saved = setup.sources.map((source) => source.kind);
    const changes = {
      add: kinds.filter((kind) => !saved.includes(kind)),
      remove: saved.filter((kind) => !kinds.includes(kind)),
    };
    if (await run(() => save("PATCH", "sources", changes))) goTo("/setup/connect");
  }

  return (
    <form className="enter" noValidate onSubmit={handleSubmit}>
      <StepHeading title="Choose your sources">Pick every service that sends you webhooks.</StepHeading>
      <fieldset aria-describedby={wasEmpty ? "sources-error" : undefined} className="flex flex-col gap-2">
        <legend className="sr-only">Sources</legend>
        {SOURCE_KINDS.map((kind) => (
          <Choice checked={kinds.includes(kind)} key={kind} kind={kind} onChange={(checked) => choose(kind, checked)} />
        ))}
      </fieldset>
      <Reveal>
        {wasEmpty && (
          <p className="flex gap-1 pt-3 text-ui text-attention" id="sources-error" role="alert">
            <Icon className="mt-0.5 shrink-0" name="alert" />
            Choose at least one.
          </p>
        )}
      </Reveal>
      <FailureAlert failure={failure} />
      <StepFooter>
        <ButtonLink className="-ml-4" href="/setup/project" size="field" variant="ghost">
          Back
        </ButtonLink>
        <Button busyLabel="Saving…" size="field" state={state} type="submit" variant="primary">
          Continue
        </Button>
      </StepFooter>
    </form>
  );
}
