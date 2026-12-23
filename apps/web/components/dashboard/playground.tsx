"use client";

import { useMemo, useState } from "react";
import { statusWords } from "@/components/events/route-mark";
import { SourceGlyph } from "@/components/events/source-kinds";
import type { DeliveryStatus } from "@/components/events/types";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icon";
import { Segmented } from "@/components/ui/segmented";
import { cx } from "@/lib/cx";
import { formatCount } from "@/lib/format";
import { EventsOf } from "./event-panel";
import { getDeliveriesTo } from "./health";
import { Intro } from "./intro";
import { presets, type Preset } from "./workspace/simulation";
import type { Behaviour, DashboardEvent, Destination } from "./workspace/types";
import { useWorkspace } from "./workspace/workspace";

const counts = [
  { value: "1", label: "1" },
  { value: "10", label: "10" },
  { value: "100", label: "100" },
] as const;

const behaviours: { value: Behaviour; label: string; note: string }[] = [
  { value: "works", label: "Works", note: "Accepts every event at once." },
  { value: "slow", label: "Slow", note: "Takes 7 seconds to answer." },
  { value: "fails", label: "Fails", note: "Answers 500. We try three times, seconds apart." },
  { value: "offline", label: "Offline", note: "Refuses to connect. We try three times, seconds apart." },
];

const presetList = Object.entries(presets) as [Preset, (typeof presets)[Preset]][];

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="border-t py-6 first:border-t-0 first:pt-0">
      <h3 className="mb-3 text-sm font-medium">{title}</h3>
      {children}
    </section>
  );
}

function EventChoice({ value, onChange }: { value: Preset; onChange: (preset: Preset) => void }) {
  return (
    <div aria-label="Event to send" className="flex flex-col gap-0.5" role="radiogroup">
      {presetList.map(([preset, { kind, label, type }]) => (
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
function Progress({ destination, sent }: { destination: Destination; sent: DashboardEvent[] }) {
  const { resend } = useWorkspace();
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
  const { destinations, behaviours: chosen, setBehaviour, send, events } = useWorkspace();
  const [preset, setPreset] = useState<Preset>("payment");
  const [count, setCount] = useState<(typeof counts)[number]["value"]>("10");
  const sent = useMemo(() => events.filter(({ isTest }) => isTest), [events]);

  return (
    <>
      <Intro rest="Then bring it back." title="Break something on purpose.">
        Send sample events, choose how each destination answers, and watch what happens to them. It all runs in this browser:
        nothing is sent to your app.
      </Intro>
      <div className="mt-10 grid gap-10 lg:grid-cols-[21rem_minmax(0,1fr)] lg:gap-12">
        <div>
          <Group title="How destinations answer">
            <div className="flex flex-col gap-5">
              {destinations.map(({ id, name }) => {
                const behaviour = chosen[id] ?? "works";
                return (
                  <div key={id}>
                    <p className="mb-1.5 truncate text-ui text-soft-foreground">{name}</p>
                    <Segmented isWide label={`How ${name} answers`} onChange={(next) => setBehaviour(id, next)} options={behaviours} value={behaviour} />
                    <p className="mt-1.5 text-xs/5 text-muted-foreground">{behaviours.find(({ value }) => value === behaviour)?.note}</p>
                  </div>
                );
              })}
            </div>
          </Group>
          <Group title="What to send">
            <EventChoice onChange={setPreset} value={preset} />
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
              <EventsOf events={sent} />
            </>
          ) : (
            <div className="grid min-h-88 place-items-center rounded-2xl border border-dashed border-border-strong">
              <EmptyState title="Nothing sent yet">
                Set {destinations[0]?.name} to Offline and send 10 events. The other destination will not notice.
              </EmptyState>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
