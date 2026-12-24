"use client";

import { checkPayload, PLAYGROUND_EVENTS, type ConnectedSource, type PlaygroundEvent } from "@relaymark/shared";
import { useRef, useState, type SubmitEvent } from "react";
import { SourceGlyph } from "@/components/events/source-kinds";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Field, Textarea } from "@/components/ui/field";
import { Reveal } from "@/components/ui/reveal";
import { Segmented } from "@/components/ui/segmented";
import { cx } from "@/lib/cx";
import { formatCount } from "@/lib/format";
import type { Run } from "./scenarios";

const labels: Record<PlaygroundEvent, string> = {
  payment: "A customer pays",
  refund: "A customer is refunded",
  order: "An order is placed",
  parcel: "An order ships",
  push: "Someone pushes code",
  checks: "The tests finish",
  custom: "Your own JSON",
};
const options = Object.entries(PLAYGROUND_EVENTS) as [PlaygroundEvent, (typeof PLAYGROUND_EVENTS)[PlaygroundEvent]][];

const counts = [
  { value: "1", label: "1" },
  { value: "10", label: "10" },
  { value: "100", label: "100" },
] as const;

const EXAMPLE = `{
  "type": "stock.changed",
  "summary": "Olive wood board: 3 left",
  "sku": "BRD-021",
  "left": 3
}`;

// Works in every common shell, also when the JSON has an apostrophe.
const makeCurl = (address: string, payload: string) =>
  `curl ${address} -H "content-type: application/json" -d '${payload.replaceAll("'", `'\\''`)}'`;

function EventChoice({ value, onChange }: { value: PlaygroundEvent; onChange: (event: PlaygroundEvent) => void }) {
  return (
    <div aria-label="Event to send" className="flex flex-col gap-0.5" role="radiogroup">
      {options.map(([event, { kind, type }]) => (
        <label
          className={cx(
            "-mx-2.5 flex h-10 cursor-pointer items-center gap-3 rounded-lg px-2.5 text-ui transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-foreground pointer-coarse:h-11",
            event === value ? "bg-accent text-foreground" : "text-soft-foreground hover:bg-accent/60",
          )}
          key={event}
        >
          <input checked={event === value} className="sr-only" name="event" onChange={() => onChange(event)} type="radio" />
          <SourceGlyph className="size-3.5 shrink-0" kind={kind} />
          <span className="shrink-0 font-medium">{labels[event]}</span>
          {event !== "custom" && <span className="ml-auto min-w-0 truncate font-mono text-xs text-muted-foreground">{type}</span>}
        </label>
      ))}
    </div>
  );
}

interface ComposerProps {
  // Where JSON of one's own goes.
  source: ConnectedSource | undefined;
  isRunning: boolean;
  isBusy: boolean;
  onRun: (run: Run) => void;
}

// What to send, and how many times.
export function Composer({ source, isRunning, isBusy, onRun }: ComposerProps) {
  const [event, setEvent] = useState<PlaygroundEvent>("payment");
  const [amount, setAmount] = useState<(typeof counts)[number]["value"]>("10");
  const [payload, setPayload] = useState(EXAMPLE);
  const [error, setError] = useState<string>();
  const editor = useRef<HTMLTextAreaElement>(null);
  const count = Number(amount);

  function handleSubmit(submitted: SubmitEvent) {
    submitted.preventDefault();
    if (isBusy) return;
    const explain = (sent: number) => `${formatCount(sent, "event")} sent.`;
    if (event !== "custom") return onRun({ id: "own", request: { event, count }, explain });
    const problem = checkPayload(payload.trim());
    setError(problem);
    if (problem) return editor.current?.focus();
    onRun({ id: "own", request: { event, count, payload: payload.trim() }, explain });
  }

  return (
    <form aria-label="What to send" noValidate onSubmit={handleSubmit}>
      <h3 className="mb-3 text-sm font-medium">What to send</h3>
      <EventChoice onChange={setEvent} value={event} />
      {/* A little wider than the rest, so the ring around the field is not cut off. */}
      <div className="-mx-1">
        <Reveal>
          {event === "custom" && (
            <div className="px-1 pt-3 pb-1">
              <Field error={error} label="JSON">
                <Textarea
                  autoCapitalize="none"
                  autoComplete="off"
                  className="font-mono sm:text-xs/5"
                  onChange={({ target }) => {
                    setPayload(target.value);
                    if (error) setError(checkPayload(target.value.trim()));
                  }}
                  ref={editor}
                  spellCheck={false}
                  value={payload}
                />
              </Field>
              {source && !checkPayload(payload.trim()) && (
                <div className="mt-2 flex items-center justify-between gap-3 text-ui text-muted-foreground">
                  <p>Or send it from a terminal.</p>
                  <CopyButton label="Copy as curl" text={makeCurl(source.address, payload.trim())} />
                </div>
              )}
            </div>
          )}
        </Reveal>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <Segmented label="How many" onChange={setAmount} options={counts} value={amount} />
        <Button busyLabel="Sending…" className="flex-1" icon="send" state={isRunning ? "busy" : "idle"} type="submit" variant="primary">
          Send {formatCount(count, "event")}
        </Button>
      </div>
    </form>
  );
}
