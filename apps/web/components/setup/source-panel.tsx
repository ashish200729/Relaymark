"use client";

import { checkName, checkSecret, needsSecret, type Source, type SourceKind } from "@relaymark/shared";
import { useRef, useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Field, Input } from "@/components/ui/field";
import { cx } from "@/lib/cx";
import { useSave } from "./setup-provider";
import { StepFailure } from "./step";

// Where the address goes, and the one thing we need back, in each service's own
// words. A custom source has no secret to give, so it gives a name.
const guides: Record<SourceKind, { address: string; label: string; hint: string }> = {
  stripe: {
    address: "In Stripe, open Workbench, then Webhooks, and create an event destination with this address.",
    label: "Signing secret",
    hint: "Press “Reveal secret” on the destination’s page.",
  },
  shopify: {
    address: "In Shopify, create a webhook with this address, in the JSON format.",
    label: "Signing secret",
    hint: "For webhooks made by an app, this is its client secret.",
  },
  github: {
    address: "In your repository’s settings, add a webhook with this Payload URL and the type application/json.",
    label: "Signing secret",
    hint: "Make one here, then enter it on GitHub too.",
  },
  custom: {
    address: "Send webhooks to this address. Keep it private, because anyone who has it can send you events.",
    label: "Name",
    hint: "Shown next to its events.",
  },
};

function generateSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function SourcePanel({ source, onConnected }: { source: Source; onConnected: () => void }) {
  const { id, kind, name, address, hasSecret, isConnected } = source;
  const { state, failure, run, save } = useSave();
  const isSecret = needsSecret(kind);
  const saved = isSecret ? "" : (name ?? "");
  const [value, setValue] = useState(saved);
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const guide = guides[kind];

  const typed = value.trim();
  const check = (text: string) => (isSecret ? checkSecret(kind, text) : checkName(text));
  // A saved secret is not sent back to us, so an empty field means "keep it".
  const isChanged = typed !== saved || (isSecret ? !hasSecret : !name);
  // GitHub is the one service that lets us choose the secret.
  const canGenerate = kind === "github";
  const hint = canGenerate && typed ? "Copy it to GitHub before you save. We won’t show it again." : guide.hint;
  const savedNote = canGenerate ? "Saved" : "Saved. Paste to replace";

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
      <Field error={error} hint={hint} label={guide.label}>
        <div className="flex gap-2 max-sm:flex-col">
          <div className="relative min-w-0 flex-1">
            <Input
              autoCapitalize="none"
              autoComplete="off"
              className={cx(isSecret && "font-mono", canGenerate && "pr-26")}
              onChange={({ target }) => {
                setValue(target.value);
                if (error) setError(check(target.value.trim()));
              }}
              placeholder={isSecret ? (hasSecret ? savedNote : undefined) : "Warehouse scanner"}
              ref={input}
              spellCheck={false}
              value={value}
            />
            {canGenerate && (
              <div className="absolute inset-y-0 right-1.5 flex sm:right-1 items-center">
                {typed ? (
                  <CopyButton text={typed} variant="secondary" />
                ) : (
                  <Button
                    onClick={() => {
                      setValue(generateSecret());
                      setError(undefined);
                    }}
                    size="sm"
                  >
                    Generate
                  </Button>
                )}
              </div>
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
      <StepFailure failure={failure} />
    </form>
  );
}
