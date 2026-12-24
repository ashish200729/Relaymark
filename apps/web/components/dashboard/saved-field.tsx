"use client";

import { useRef, useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { FailureAlert } from "@/components/ui/failure-alert";
import { Field, Input } from "@/components/ui/field";
import type { RequestFailure } from "@/lib/send-request";
import { useSubmit } from "./use-save";

interface SavedFieldProps {
  label: string;
  saved: string;
  check: (value: string) => string | undefined;
  save: (value: string) => Promise<RequestFailure | undefined>;
  isUrl?: boolean;
  hidesLabel?: boolean;
}

// One line of text with its own Save button.
export function SavedField({ label, saved, check, save, isUrl = false, hidesLabel }: SavedFieldProps) {
  // Nothing until someone types, so it follows what is saved.
  const [typed, setTyped] = useState<string>();
  const [error, setError] = useState<string>();
  const { state, failure, submit, reset } = useSubmit();
  const input = useRef<HTMLInputElement>(null);
  const value = typed ?? saved;

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const next = value.trim();
    const problem = check(next);
    setError(problem);
    if (problem) return input.current?.focus();
    if (await submit(() => save(next))) setTyped((current) => (current?.trim() === next ? undefined : current));
  }

  return (
    <form noValidate onSubmit={handleSubmit}>
      <Field error={error} hidesLabel={hidesLabel} label={label}>
        <div className="flex gap-2">
          <Input
            autoCapitalize={isUrl ? "none" : undefined}
            autoComplete="off"
            inputMode={isUrl ? "url" : undefined}
            onChange={({ target }) => {
              setTyped(target.value);
              reset();
              if (error) setError(check(target.value.trim()));
            }}
            ref={input}
            spellCheck={!isUrl}
            value={value}
          />
          <Button busyLabel="Saving…" doneLabel="Saved" size="field" state={state} type="submit">
            Save
          </Button>
        </div>
      </Field>
      <FailureAlert failure={failure} />
    </form>
  );
}
