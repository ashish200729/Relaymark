"use client";

import { checkName } from "@relaymark/shared";
import { useRef, useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { FailureAlert } from "@/components/ui/failure-alert";
import { Field, Input } from "@/components/ui/field";
import { useSave, useSetup } from "./setup-provider";
import { StepFooter, StepHeading } from "./step";

export function ProjectStep() {
  const { draft, updateDraft } = useSetup();
  const { state, failure, run, save, goTo } = useSave();
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const name = draft.projectName.trim();
    const problem = checkName(name);
    setError(problem);
    if (problem) return input.current?.focus();
    if (await run(() => save("PUT", "project", { name }))) goTo("/setup/sources");
  }

  return (
    <form className="enter" noValidate onSubmit={handleSubmit}>
      <StepHeading title="Name your project">
        A project holds the services that send you webhooks and the app that needs them.
      </StepHeading>
      <Field error={error} hint="Use a name your team will recognise." label="Project name">
        <Input
          autoComplete="off"
          name="project"
          onChange={({ target }) => {
            updateDraft({ projectName: target.value });
            if (error) setError(checkName(target.value.trim()));
          }}
          placeholder="Juniper Goods"
          ref={input}
          required
          value={draft.projectName}
        />
      </Field>
      <FailureAlert failure={failure} />
      <StepFooter>
        <Button busyLabel="Saving…" className="w-full" size="field" state={state} type="submit" variant="primary">
          Continue
        </Button>
      </StepFooter>
    </form>
  );
}
