"use client";

import { useState } from "react";
import { Button, IconButton, type ButtonState } from "@/components/ui/button";
import { Checkbox, Switch } from "@/components/ui/checkbox";
import { CopyButton } from "@/components/ui/copy-button";
import { Field, Input, PasswordInput, SearchInput, Select, Textarea } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { Example, Section } from "./section";

const receiverModes = [
  { value: "succeed", label: "Succeed" },
  { value: "fail", label: "Fail" },
  { value: "slow", label: "Respond slowly" },
] as const;

type ReceiverMode = (typeof receiverModes)[number]["value"];

// Pretends to work for a moment, then to succeed.
function useSampleAction() {
  const [state, setState] = useState<ButtonState>("idle");
  function run() {
    setState("busy");
    setTimeout(() => setState("done"), 2_000);
    setTimeout(() => setState("idle"), 3_800);
  }
  return { state, onClick: run };
}

function Buttons() {
  const save = useSampleAction();
  const resend = useSampleAction();
  const test = useSampleAction();
  const [mode, setMode] = useState<ReceiverMode>("succeed");

  return (
    <Section id="buttons" title="Buttons">
      <Example title="Kinds" note="Press and hold one to feel it sink. One primary in each area, and danger only for the final confirm.">
        <div className="flex flex-wrap items-center gap-2">
          <Button icon="retry" variant="primary">
            Resend 14 events
          </Button>
          <Button variant="primary">Save changes</Button>
          <Button>See why</Button>
          <Button variant="ghost">Dismiss</Button>
          <Button icon="trash" variant="danger">
            Remove app
          </Button>
          <Button disabled>Not available</Button>
        </div>
      </Example>
      <Example title="Sizes and icons">
        <div className="flex flex-wrap items-center gap-2">
          <Button icon="plus" size="sm">
            Add app
          </Button>
          <Button icon="plus">Add app</Button>
          <Button size="field">Add app</Button>
          <Button icon="plus" size="lg">
            Add app
          </Button>
          <IconButton icon="retry" label="Resend" variant="secondary" />
          <IconButton icon="more" label="More actions" />
          <CopyButton text="https://relaymark.example/in/stripe" label="Copy URL" size="md" variant="secondary" />
        </div>
      </Example>
      <Example
        title="From press to done"
        note="Press each one. The dot is an event on its way, and the tick appears only after it arrives. The width never changes."
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button {...resend} busyLabel="Resending…" doneLabel="All delivered" icon="retry" variant="primary">
            Resend 14 events
          </Button>
          <Button {...save} busyLabel="Saving…" doneLabel="Saved" variant="primary">
            Save changes
          </Button>
          <Button {...test} busyLabel="Sending…" doneLabel="Received" icon="plus">
            Send a sample
          </Button>
        </div>
      </Example>
      <Example title="Switch between options" note="This one will control the test receiver.">
        <Segmented label="How the test app answers" onChange={setMode} options={receiverModes} value={mode} />
      </Example>
    </Section>
  );
}

function getUrlError(url: string): string | undefined {
  if (url === "") return "Enter the address events should go to.";
  if (!url.startsWith("https://")) return "Start the address with https:// so events are sent securely.";
  return undefined;
}

function Forms() {
  const [url, setUrl] = useState("http://orders.example.com/webhooks");
  const [checkedUrl, setCheckedUrl] = useState(true);
  const [search, setSearch] = useState("refund");
  const [paid, setPaid] = useState(true);
  const [refunded, setRefunded] = useState(false);
  const [emails, setEmails] = useState(true);

  return (
    <Section id="forms" title="Forms">
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
        <Field label="App name" hint="You will see this name next to every event.">
          <Input autoComplete="off" placeholder="Orders" />
        </Field>
        <Field error={checkedUrl ? getUrlError(url) : undefined} label="Address">
          <Input
            autoComplete="off"
            inputMode="url"
            onBlur={() => setCheckedUrl(true)}
            onChange={(event) => setUrl(event.target.value)}
            value={url}
          />
        </Field>
        <Field label="Source">
          <Select defaultValue="stripe">
            <option value="stripe">Stripe</option>
            <option value="shopify">Shopify</option>
            <option value="github">GitHub</option>
            <option value="other">Something else</option>
          </Select>
        </Field>
        <Field label="Plan" hint="A disabled field says why in its hint.">
          <Input disabled value="Set by the server" />
        </Field>
        <Field label="Password">
          <PasswordInput autoComplete="off" defaultValue="violet kettle under the stairs" />
        </Field>
        <Field label="Note" optional>
          <Textarea placeholder="Who to call when this app stops answering" />
        </Field>
        <div className="flex flex-col gap-6">
          <SearchInput label="Search events" onChange={setSearch} placeholder="Search events" value={search} />
          <div className="flex flex-col gap-1">
            <Checkbox checked={paid} label="Payments" onChange={setPaid} />
            <Checkbox checked={refunded} label="Refunds" onChange={setRefunded} />
            <Checkbox checked={false} indeterminate label="Some of them" onChange={() => {}} />
            <Checkbox checked disabled label="Always on" onChange={() => {}} />
          </div>
          <Switch
            checked={emails}
            description="One email for each app that stops answering, not one per event."
            label="Email me when something needs me"
            onChange={setEmails}
          />
        </div>
      </div>
    </Section>
  );
}

export function Controls() {
  return (
    <>
      <Buttons />
      <Forms />
    </>
  );
}
