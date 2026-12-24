"use client";

import { checkName, checkSecret, needsSecret, type Source } from "@relaymark/shared";
import { useRef, useState, type SubmitEvent } from "react";
import { getSecretHint, SecretInput } from "@/components/events/secret-input";
import { sourceGuides } from "@/components/events/source-guides";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { FailureAlert } from "@/components/ui/failure-alert";
import { Field, Input } from "@/components/ui/field";
import { useSave } from "./setup-provider";

export function SourcePanel({ source, onConnected }: { source: Source; onConnected: () => void }) {
  const { id, kind, name, address, hasSecret, isConnected } = source;
  const { state, failure, run, save } = useSave();
  const isSecret = needsSecret(kind);
  const saved = isSecret ? "" : (name ?? "");
  const [value, setValue] = useState(saved);
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const guide = sourceGuides[kind];

  const typed = value.trim();
  const check = (text: string) => (isSecret ? checkSecret(kind, text) : checkName(text));
  // A saved secret is not sent back to us, so an empty field means "keep it".
  const isChanged = typed !== saved || (isSecret ? !hasSecret : !name);

  function handleChange(next: string) {
    setValue(next);
    if (error) setError(check(next.trim()));
  }

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    const problem = isChanged ? check(typed) : undefined;
    setError(problem);
    if (problem) return input.current?.focus();

    const isDone = await run(async () => {
      const refused =
        isChanged &&
        (await (isSecret
          ? save("PUT", `sources/${id}/secret`, { secret: typed })
          : save("PUT", `sources/${id}/name`, { name: typed })));
      return refused || (await save("POST", `sources/${id}/check`));
    });
    if (!isDone) return;
    // Something else may have been pasted in the meantime.
    if (isSecret) setValue((current) => (current.trim() === typed ? "" : current));
    // Nothing is left of a panel that someone has already moved on from.
    if (input.current?.checkVisibility({ visibilityProperty: true })) onConnected();
  }

  return (
    <form noValidate onSubmit={handleSubmit}>
      <p className="text-sm text-pretty text-soft-foreground">{guide.address}</p>
      <div className="mt-3 mb-5 flex items-center gap-2 rounded-control bg-muted p-1.5 pl-3 sm:p-1 sm:pl-3">
        <code className="min-w-0 flex-1 truncate font-mono text-xs/5" title={address}>
          {address}
        </code>
        <CopyButton text={address} variant="secondary" />
      </div>
      <Field error={error} hint={isSecret ? getSecretHint(kind, typed) : guide.hint} label={guide.label}>
        <div className="flex gap-2 max-sm:flex-col">
          <div className="min-w-0 flex-1">
            {isSecret ? (
              <SecretInput hasSaved={hasSecret} kind={kind} onChange={handleChange} ref={input} value={value} />
            ) : (
              <Input
                autoComplete="off"
                onChange={({ target }) => handleChange(target.value)}
                placeholder="Warehouse scanner"
                ref={input}
                value={value}
              />
            )}
          </div>
          <Button
            busyLabel="Checking…"
            doneLabel="Connected"
            size="field"
            state={state === "idle" && isConnected && !isChanged ? "done" : state}
            type="submit"
          >
            Save and check
          </Button>
        </div>
      </Field>
      <FailureAlert failure={failure} />
    </form>
  );
}
