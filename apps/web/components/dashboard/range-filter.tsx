"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Menu } from "@/components/ui/menu";
import { Time } from "@/components/ui/time";

const HOUR = 3_600_000;
const recent = [
  ["Last hour", HOUR],
  ["Last 24 hours", 24 * HOUR],
  ["Last 7 days", 7 * 24 * HOUR],
] as const;

// A time from the address, unless someone changed it into something else.
export function readMoment(value: string | undefined): string | undefined {
  const time = Date.parse(value ?? "");
  return Number.isNaN(time) ? undefined : new Date(time).toISOString();
}

// What a date field of the browser holds: the time on the clock here, to the minute.
function toField(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

interface Range {
  from?: string;
  until?: string;
}

interface RangeFilterProps extends Range {
  onChange: (range: { from: string | undefined; until: string | undefined }) => void;
}

function RangeForm({ id, from, until, onSubmit }: Range & { id: string; onSubmit: (range: Range) => void }) {
  const [start, setStart] = useState(() => toField(from));
  const [end, setEnd] = useState(() => toField(until));
  const [error, setError] = useState<string>();
  return (
    <form
      className="flex flex-col gap-4"
      id={id}
      onSubmit={(event) => {
        event.preventDefault();
        if (start && end && end <= start) return setError("This is not after the start.");
        onSubmit({ from: readMoment(start), until: readMoment(end) });
      }}
    >
      <Field label="From">
        <Input onChange={(event) => setStart(event.target.value)} type="datetime-local" value={start} />
      </Field>
      <Field error={error} label="Until">
        <Input
          onChange={(event) => {
            setEnd(event.target.value);
            setError(undefined);
          }}
          type="datetime-local"
          value={end}
        />
      </Field>
    </form>
  );
}

// When an event arrived. A choice such as "last hour" is kept as the moment it
// began, so a link still shows the same events tomorrow.
export function RangeFilter({ from, until, onChange }: RangeFilterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const formId = useId();
  const isChosen = from !== undefined || until !== undefined;

  return (
    <>
      <Menu
        align="start"
        items={[
          { label: "Any time", checked: !isChosen, onSelect: () => onChange({ from: undefined, until: undefined }) },
          ...recent.map(([label, length], index) => ({
            label,
            startsGroup: index === 0,
            onSelect: () => onChange({ from: new Date(Date.now() - length).toISOString(), until: undefined }),
          })),
          { label: "From and until…", startsGroup: true, onSelect: () => setIsOpen(true) },
        ]}
        label="When it arrived"
        trigger={(props) => (
          <Button {...props} size="sm" variant={isChosen ? "secondary" : "ghost"}>
            <span className="sr-only">When it arrived: </span>
            <span>
              {!isChosen && "Any time"}
              {from && (until ? <Time iso={from} isShort withDate /> : <>Since <Time iso={from} isShort withDate /></>)}
              {until && (from ? <> to <Time iso={until} isShort near={from} /></> : <>Until <Time iso={until} isShort withDate /></>)}
            </span>
            <Icon className="text-muted-foreground" name="chevronDown" size={14} />
          </Button>
        )}
      />
      <Dialog
        description="Such as the hours your app was down. Leave one empty to have no limit there."
        footer={
          <>
            <Button onClick={() => setIsOpen(false)}>Cancel</Button>
            <Button form={formId} type="submit" variant="primary">
              Show these events
            </Button>
          </>
        }
        onClose={() => setIsOpen(false)}
        open={isOpen}
        title="When did they arrive?"
      >
        {isOpen && (
          <RangeForm
            from={from}
            id={formId}
            onSubmit={(range) => {
              setIsOpen(false);
              onChange({ from: range.from, until: range.until });
            }}
            until={until}
          />
        )}
      </Dialog>
    </>
  );
}
