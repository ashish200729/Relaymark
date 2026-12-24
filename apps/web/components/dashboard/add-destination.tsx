"use client";

import { checkAppUrl, checkName, type Added } from "@relaymark/shared";
import { useRouter } from "next/navigation";
import { useId, useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FailureAlert } from "@/components/ui/failure-alert";
import { Field, Input } from "@/components/ui/field";
import { Reveal } from "@/components/ui/reveal";
import { Segmented } from "@/components/ui/segmented";
import { Checklist } from "./checklist";
import { useSubmit } from "./use-save";
import { useWorkspace } from "./workspace/workspace";

const choices = [
  { value: "own", label: "My app" },
  { value: "test", label: "Test app" },
] as const;

export function AddDestination({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const formId = useId();
  const { sources: all, change } = useWorkspace();
  // What the playground sends is only for test apps, and it has two of its own.
  const sources = all.filter(({ isSimulated }) => !isSimulated);
  const [choice, setChoice] = useState<(typeof choices)[number]["value"]>("own");
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [errors, setErrors] = useState<{ name?: string; url?: string }>({});
  const [sourceIds, setSourceIds] = useState(sources.map(({ id }) => id));
  const { state, failure, submit } = useSubmit();
  const isTest = choice === "test";

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    // The test app has a name already, unless someone gives it another.
    const chosenName = name.trim() || (isTest ? "Test app" : "");
    const problems = { name: checkName(chosenName), url: isTest ? undefined : checkAppUrl(url.trim()) };
    setErrors(problems);
    if (problems.name || problems.url) {
      return event.currentTarget.querySelector<HTMLInputElement>(`[name=${problems.name ? "name" : "url"}]`)?.focus();
    }
    await submit(async () => {
      const body = { name: chosenName, url: isTest ? null : url.trim(), sourceIds };
      const added = await change<Added>("POST", "/api/destinations", body);
      if (added.failure) return added.failure;
      onClose();
      router.push(`/dashboard/destinations/${added.data.id}`);
    });
  }

  return (
    <Dialog
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button busyLabel="Adding…" form={formId} state={state === "done" ? "busy" : state} type="submit" variant="primary">
            Add destination
          </Button>
        </>
      }
      onClose={onClose}
      open={open}
      title="Add a destination"
    >
      <form className="flex flex-col gap-5" id={formId} noValidate onSubmit={handleSubmit}>
        <Segmented
          isWide
          label="Kind of destination"
          onChange={(next) => {
            setChoice(next);
            setErrors({});
          }}
          options={choices}
          value={choice}
        />
        <Field error={errors.name} label="Name" optional={isTest}>
          <Input
            autoComplete="off"
            name="name"
            onChange={({ target }) => {
              setName(target.value);
              if (errors.name) setErrors({ ...errors, name: checkName(target.value.trim()) });
            }}
            placeholder={isTest ? "Test app" : "Shop app"}
            value={name}
          />
        </Field>
        <Reveal>
          {isTest ? (
            <p className="text-sm text-pretty text-soft-foreground">
              It is built in, so you need no server. You choose if it works, fails, answers slowly or is offline.
            </p>
          ) : (
            <Field error={errors.url} hint="Where your app handles webhooks." label="Address">
              <Input
                autoCapitalize="none"
                autoComplete="off"
                inputMode="url"
                name="url"
                onBlur={({ target }) => target.value && setErrors({ ...errors, url: checkAppUrl(target.value.trim()) })}
                onChange={({ target }) => {
                  setUrl(target.value);
                  if (errors.url) setErrors({ ...errors, url: checkAppUrl(target.value.trim()) });
                }}
                placeholder="https://shop.example.com/webhooks"
                spellCheck={false}
                value={url}
              />
            </Field>
          )}
        </Reveal>
        <Checklist chosen={sourceIds} items={sources} legend="Send it events from" onChange={setSourceIds} />
      </form>
      <FailureAlert failure={failure} />
    </Dialog>
  );
}
