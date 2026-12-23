"use client";

import { checkAppUrl, checkName } from "@relaymark/shared";
import { useState, type SubmitEvent } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Reveal } from "@/components/ui/reveal";
import { Segmented } from "@/components/ui/segmented";
import { useSave, useSetup } from "./setup-provider";
import { StepFailure, StepFooter, StepHeading } from "./step";

const choices = [
  { value: "own", label: "My app" },
  { value: "test", label: "Test app" },
] as const;

export function AppStep() {
  const { setup, draft, updateDraft } = useSetup();
  const { state, failure, run, save, finish } = useSave();
  const [errors, setErrors] = useState<{ name?: string; url?: string }>({});
  const [isDone, setIsDone] = useState(false);
  const { usesTestApp, appName, appUrl } = draft;
  const app = usesTestApp ? { name: "Test app", url: null } : { name: appName.trim(), url: appUrl.trim() };
  // Someone who already has an app came from the dashboard to correct it.
  const isEditing = setup.app !== null;

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();

    const problems = usesTestApp ? {} : { name: checkName(app.name), url: checkAppUrl(app.url ?? "") };
    setErrors(problems);
    if (problems.name || problems.url) {
      return event.currentTarget.querySelector<HTMLInputElement>(`[name=${problems.name ? "name" : "url"}]`)?.focus();
    }

    if (!(await run(() => save("PUT", "app", app)))) return;
    setIsDone(true);
    finish();
  }

  return (
    <form className="enter" noValidate onSubmit={handleSubmit}>
      <StepHeading title="Where should events go?">
        Your own address, or our test app if you have no server.
      </StepHeading>
      <Segmented
        label="Which app"
        onChange={(value) => updateDraft({ usesTestApp: value === "test" })}
        options={choices}
        value={usesTestApp ? "test" : "own"}
      />
      <Reveal>
        {usesTestApp ? (
          <p className="pt-5 pb-1 text-sm text-pretty text-soft-foreground">
            It accepts every event, so you can see how everything works.
          </p>
        ) : (
          <div className="grid gap-x-3 gap-y-5 pt-5 sm:grid-cols-[9rem_minmax(0,1fr)]">
            <Field error={errors.name} label="App name">
              <Input
                autoComplete="off"
                name="name"
                onChange={({ target }) => {
                  updateDraft({ appName: target.value });
                  if (errors.name) setErrors({ ...errors, name: checkName(target.value.trim()) });
                }}
                placeholder="Shop app"
                value={appName}
              />
            </Field>
            <Field error={errors.url} hint="Where your app handles webhooks today." label="Address">
              <Input
                autoCapitalize="none"
                autoComplete="off"
                inputMode="url"
                name="url"
                onBlur={({ target }) => target.value && setErrors({ ...errors, url: checkAppUrl(target.value.trim()) })}
                onChange={({ target }) => {
                  updateDraft({ appUrl: target.value });
                  if (errors.url) setErrors({ ...errors, url: checkAppUrl(target.value.trim()) });
                }}
                placeholder="https://shop.example.com/webhooks"
                spellCheck={false}
                value={appUrl}
              />
            </Field>
          </div>
        )}
      </Reveal>
      <StepFailure failure={failure} />
      <StepFooter>
        <ButtonLink
          className="-ml-4"
          fullLoad={isEditing}
          href={isEditing ? "/dashboard" : "/setup/connect"}
          size="field"
          variant="ghost"
        >
          Back
        </ButtonLink>
        <Button
          busyLabel="Saving…"
          doneLabel="Saved"
          size="field"
          state={isDone ? "done" : state}
          type="submit"
          variant="primary"
        >
          Save and finish
        </Button>
      </StepFooter>
    </form>
  );
}
