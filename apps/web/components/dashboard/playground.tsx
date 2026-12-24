"use client";

import type { DeliveryStatus, Destination } from "@relaymark/shared";
import { useMemo, useState } from "react";
import { statusWords } from "@/components/events/route-mark";
import { SourceGlyph } from "@/components/events/source-kinds";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icon";
import { Segmented } from "@/components/ui/segmented";
import { cx } from "@/lib/cx";
import { formatCount } from "@/lib/format";
import { BehaviourChoice } from "./behaviour-choice";
import { SampleEvents } from "./sample-list";
import { getDeliveriesTo } from "./health";
import { Intro } from "./intro";
import { getDestinationsFor, getSending } from "./find-routes";
import { presets, type Preset } from "./workspace/simulation";
import type { SampleEvent } from "./workspace/types";
import { useSamples } from "./workspace/samples";
import { useWorkspace } from "./workspace/workspace";

const counts = [
  { value: "1", label: "1" },
  { value: "10", label: "10" },
  { value: "100", label: "100" },
] as const;

const presetList = Object.entries(presets) as [Preset, (typeof presets)[Preset]][];

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="border-t py-6 first:border-t-0 first:pt-0">
      <h3 className="mb-3 text-sm font-medium">{title}</h3>
      {children}
    </section>
  );
}

interface EventChoiceProps {
  options: typeof presetList;
  value: Preset;
  onChange: (preset: Preset) => void;
}

function EventChoice({ options, value, onChange }: EventChoiceProps) {
  return (
    <div aria-label="Event to send" className="flex flex-col gap-0.5" role="radiogroup">
      {options.map(([preset, { kind, label, type }]) => (
        <label
          className={cx(
            "-mx-2.5 flex h-10 cursor-pointer items-center gap-3 rounded-lg px-2.5 text-ui transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-foreground pointer-coarse:h-11",
            preset === value ? "bg-accent text-foreground" : "text-soft-foreground hover:bg-accent/60",
          )}
          key={preset}
        >
          <input checked={preset === value} className="sr-only" name="preset" onChange={() => onChange(preset)} type="radio" />
          <SourceGlyph className="size-3.5 shrink-0" kind={kind} />
          <span className="shrink-0 font-medium">{label}</span>
          <span className="ml-auto min-w-0 truncate font-mono text-xs text-muted-foreground">{type}</span>
        </label>
      ))}
    </div>
  );
}

const parts: { status: DeliveryStatus; bar: string }[] = [
  { status: "delivered", bar: "bg-foreground" },
  { status: "waiting", bar: "bg-border-strong" },
  { status: "retrying", bar: "bg-waiting" },
  { status: "needs-you", bar: "bg-attention" },
];

// How far the test events have come at one destination.
function Progress({ destination, sent }: { destination: Destination; sent: SampleEvent[] }) {
  const { resend } = useSamples();
  const deliveries = getDeliveriesTo(sent, destination.id);
  const amounts = parts
    .map((part) => ({ ...part, amount: deliveries.filter(({ status }) => status === part.status).length }))
    .filter(({ amount }) => amount > 0);
  const stopped = sent.filter((event) =>
    event.deliveries.some(({ destinationId, status }) => destinationId === destination.id && status === "needs-you"),
  );

  return (
    <div className="p-5">
      <div className="flex min-h-7 items-center justify-between gap-4">
        <p className="truncate text-sm font-medium">{destination.name}</p>
        {stopped.length > 0 && (
          <Button icon="retry" onClick={() => resend(stopped, destination.id)} size="sm">
            Resend {stopped.length}
          </Button>
        )}
      </div>
      <div aria-hidden="true" className="mt-3 flex h-1.5 gap-[2px] overflow-hidden rounded-full bg-muted">
        {amounts.map(({ status, bar, amount }) => (
          <span className={cx("transition-[flex-grow] duration-300 ease-out", bar)} key={status} style={{ flexGrow: amount, flexBasis: 0 }} />
        ))}
      </div>
      <p className="mt-2.5 flex flex-wrap gap-x-4 text-ui tabular-nums" role="status">
        {amounts.length === 0 && <span className="text-muted-foreground">It does not get this kind of event.</span>}
        {amounts.map(({ status, amount }) => (
          <span className={statusWords[status].className} key={status}>
            {amount} {status === "needs-you" && amount > 1 ? "need you" : statusWords[status].label.toLowerCase()}
          </span>
        ))}
      </p>
    </div>
  );
}

export function Playground() {
  const { sources, destinations: all } = useWorkspace();
  const { send, events } = useSamples();
  const [chosen, setChosen] = useState<Preset>("payment");
  const [count, setCount] = useState<(typeof counts)[number]["value"]>("10");
  const sent = useMemo(() => events.filter(({ isTest }) => isTest), [events]);
  const sending = getSending(sources, all);
  const destinations = all.filter(({ id }) => sending.some((source) => getDestinationsFor(source, all).some((to) => to.id === id)));
  // Only what the sources that are set up can send.
  const options = presetList.filter(([, { kind }]) => sending.some((source) => source.kind === kind));
  const preset = options.find(([value]) => value === chosen)?.[0] ?? options[0]?.[0];
  const [first, second] = destinations;

  return (
    <>
      <Intro rest="Then bring it back." title="Break something on purpose.">
        Send sample events, choose how each destination answers, and watch what happens to them. It all runs in this browser:
        nothing is sent to your app.
      </Intro>
      {preset ? (
        <div className="mt-10 grid gap-10 lg:grid-cols-[21rem_minmax(0,1fr)] lg:gap-12">
          <div>
            <Group title="How destinations answer">
              <div className="flex flex-col gap-5">
                {destinations.map((destination) => (
                  <div key={destination.id}>
                    <p className="mb-1.5 truncate text-ui text-soft-foreground">{destination.name}</p>
                    <BehaviourChoice destination={destination} />
                  </div>
                ))}
              </div>
            </Group>
            <Group title="What to send">
              <EventChoice onChange={setChosen} options={options} value={preset} />
            </Group>
          </div>
          <section aria-label="What happened to them" className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <Segmented label="How many" onChange={setCount} options={counts} value={count} />
              <Button className="min-w-36" onClick={() => send({ preset, count: Number(count) })} variant="primary">
                <Icon name="send" />
                Send {formatCount(Number(count), "event")}
              </Button>
              {sent.length > 0 && (
                <p className="ml-auto text-ui text-muted-foreground tabular-nums">{formatCount(sent.length, "event")} sent so far</p>
              )}
            </div>
            {sent.length > 0 ? (
              <>
                <div className="mb-4 divide-y rounded-2xl border">
                  {destinations.map((destination) => (
                    <Progress destination={destination} key={destination.id} sent={sent} />
                  ))}
                </div>
                <SampleEvents events={sent} />
              </>
            ) : (
              <div className="grid min-h-88 place-items-center rounded-2xl border border-dashed border-border-strong">
                <EmptyState title="Nothing sent yet">
                  Set {first?.name} to Offline and send 10 events. {second ? `${second.name} will not notice.` : "We try each one three times."}
                </EmptyState>
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="mt-10 rounded-2xl border border-dashed border-border-strong">
          <EmptyState action={<ButtonLink href="/dashboard/sources">Go to sources</ButtonLink>} title="Nothing is connected">
            Sample events follow your own setup. Connect a source to a destination, and make sure that both are enabled.
          </EmptyState>
        </div>
      )}
    </>
  );
}
