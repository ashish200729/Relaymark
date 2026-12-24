"use client";

import Link from "next/link";
import { use, type ReactNode } from "react";
import { describeResult, isSuccess } from "@/components/events/types";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { formatCount, formatDuration } from "@/lib/format";
import { SampleEvents } from "./sample-list";
import { Facts } from "./facts";
import { Intro, panel, Part } from "./intro";
import { NotHere } from "./not-here";
import { DashboardPage } from "./page";
import { type IncidentView, useSamples } from "./workspace/samples";

export const incidentStates: Record<IncidentView["status"], { label: string; className: string }> = {
  "needs-you": { label: "Needs you", className: "text-attention" },
  retrying: { label: "Retrying", className: "text-waiting" },
  delivering: { label: "Retrying", className: "text-waiting" },
  waiting: { label: "Retrying", className: "text-waiting" },
  delivered: { label: "Fixed", className: "text-muted-foreground" },
};

function State({ status }: { status: IncidentView["status"] }) {
  const { label, className } = incidentStates[status];
  const icon = status === "needs-you" ? "alert" : status === "delivered" ? "check" : "retry";
  return (
    <span className={cx("inline-flex items-center gap-1.5 text-ui font-medium whitespace-nowrap", className)}>
      <Icon name={icon} size={14} />
      {label}
    </span>
  );
}

const getLength = ({ startedAt, endedAt }: IncidentView) =>
  endedAt ? formatDuration(Date.parse(endedAt) - Date.parse(startedAt)) : undefined;

// Out of tries, so they wait for someone.
const getStopped = ({ id, unresolved }: IncidentView) =>
  unresolved.filter(({ deliveries }) => deliveries.some((each) => each.incidentId === id && each.status === "needs-you"));

function IncidentRow({ incident }: { incident: IncidentView }) {
  const { id, title, cause, status, startedAt, events, unresolved, customers } = incident;
  return (
    <li className="relative grid gap-x-6 gap-y-2 border-t px-5 py-4 transition-colors duration-150 first:border-t-0 hover:bg-background sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <Link
          className="text-sm font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-lg focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-foreground"
          href={`/dashboard/incidents/${id}`}
        >
          {title}
        </Link>
        <p className="mt-0.5 text-ui text-pretty text-muted-foreground">{cause}</p>
      </div>
      <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end sm:justify-center sm:gap-0.5">
        <State status={status} />
        <p className="text-ui text-muted-foreground tabular-nums">
          {status === "delivered"
            ? formatCount(events.length, "event")
            : `${unresolved.length} of ${formatCount(events.length, "event")} missing`}
          {customers > 0 && <span className="max-sm:hidden">, {formatCount(customers, "customer")}</span>}
          <span className="max-sm:hidden">
            , <Time iso={startedAt} isShort withDate="if-not-today" />
          </span>
        </p>
      </div>
    </li>
  );
}

function Group({ title, incidents }: { title: string; incidents: IncidentView[] }) {
  if (incidents.length === 0) return null;
  return (
    <Part title={title}>
      <ul className={panel}>
        {incidents.map((incident) => (
          <IncidentRow incident={incident} key={incident.id} />
        ))}
      </ul>
    </Part>
  );
}

export function Incidents() {
  const { incidents } = useSamples();
  const open = incidents.filter(({ status }) => status !== "delivered");
  const needsYou = open.filter(({ status }) => status === "needs-you").length;

  return (
    <>
      <Intro
        rest={needsYou > 0 ? "The rest fixed themselves." : "Nothing needs you."}
        title={needsYou > 0 ? `${formatCount(needsYou, "incident")} to look at.` : "No open incidents."}
      >
        When a destination stops accepting events, we group what failed by its cause and keep trying. You hear about it only if
        trying again does not work.
      </Intro>
      <Group incidents={open} title="Open" />
      <Group incidents={incidents.filter(({ status }) => status === "delivered")} title="Fixed" />
    </>
  );
}

function Step({ time, title, tone = "plain", children }: { time?: string; title: string; tone?: "plain" | "bad" | "good"; children?: ReactNode }) {
  const dots = { plain: "bg-control", bad: "bg-attention", good: "bg-foreground" };
  return (
    <li className="relative grid grid-cols-[3.25rem_1fr] gap-x-7 pb-5 text-ui last:pb-0">
      <span className="text-right text-muted-foreground">{time && <Time iso={time} isShort />}</span>
      <span aria-hidden="true" className="absolute top-2.5 -bottom-2.5 left-[4.05rem] w-px bg-border-strong [li:last-child>&]:hidden" />
      <span aria-hidden="true" className={cx("absolute top-1.5 left-[3.8rem] size-2 rounded-full ring-4 ring-card", dots[tone])} />
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        {children && <p className="text-pretty text-muted-foreground">{children}</p>}
      </div>
    </li>
  );
}

// What someone would otherwise piece together from logs.
function Story({ incident }: { incident: IncidentView }) {
  const { destination, events, unresolved, startedAt, endedAt, status } = incident;
  const stopped = getStopped(incident);
  const arrived = events.length - unresolved.length;
  const first = events.at(-1);
  return (
    <ol>
      <Step time={startedAt} title={`${destination.name} started to fail`} tone="bad">
        {first && `The first event it missed was “${first.summary}”.`}
      </Step>
      <Step title={`We saved ${formatCount(events.length, "event")} and kept trying`}>
        Each one waits a little longer between tries, so {destination.name} is not flooded when it comes back.
      </Step>
      {arrived > 0 && !endedAt && <Step title={`${formatCount(arrived, "event")} arrived after all`} tone="good" />}
      {status === "needs-you" && (
        <Step title={`${formatCount(stopped.length, "event")} ran out of tries`} tone="bad">
          Trying again will not help until {destination.name} is fixed. Once it is, resend them from here.
        </Step>
      )}
      {endedAt && (
        <Step time={endedAt} title="Every event arrived" tone="good">
          Nothing was lost.
        </Step>
      )}
    </ol>
  );
}

export function IncidentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { incidents, resend, resending } = useSamples();
  const incident = incidents.find((each) => each.id === id);
  if (!incident) return <NotHere href="/dashboard/incidents" label="All incidents" title="This incident is not here" />;

  const { title, cause, startedAt, endedAt, events, unresolved, customers, destination } = incident;
  const failure = events
    .flatMap(({ deliveries }) => deliveries.filter(({ incidentId }) => incidentId === id))
    .flatMap(({ attempts }) => attempts)
    .find(({ result }) => !isSuccess(result))?.result;

  return (
    <DashboardPage parent={{ href: "/dashboard/incidents", label: "Incidents" }} title={incident.title} isSample>
      <div className="mb-3">
        <State status={incident.status} />
      </div>
      <Intro
        actions={
          unresolved.length > 0 && (
            <Button
              busyLabel={`Resending ${resending?.done ?? 0} of ${resending?.total ?? 0}`}
              icon="retry"
              onClick={() => resend(unresolved, destination.id)}
              state={resending ? "busy" : "idle"}
              variant="primary"
            >
              Resend {formatCount(unresolved.length, "event")}
            </Button>
          )
        }
        title={title}
      >
        {cause}
      </Intro>
      <Facts
        items={[
          { label: "Started", value: <Time iso={startedAt} isShort withDate="if-not-today" /> },
          endedAt
            ? { label: "Fixed after", value: getLength(incident) }
            : { label: "Still missing", value: `${unresolved.length} of ${formatCount(events.length, "event")}` },
          endedAt
            ? { label: "Events affected", value: events.length }
            : { label: "Still trying", value: unresolved.length - getStopped(incident).length },
          { label: "Customers affected", value: customers },
        ]}
      />
      <div className="mt-10 grid gap-10 md:grid-cols-[1.15fr_1fr]">
        <section aria-label="What happened">
          <h3 className="mb-4 text-sm font-medium">What happened</h3>
          <Story incident={incident} />
        </section>
        {failure && (
          <section aria-label="What came back" className="min-w-0">
            <h3 className="mb-4 text-sm font-medium">What {destination.name} answered</h3>
            <div className={panel}>
              <p className="px-4 py-3 text-ui font-medium">{describeResult(failure)}</p>
              {failure.kind === "response" && (
                <pre className="max-h-48 scroll-fade overflow-auto border-t bg-background p-4 font-mono text-xs/5 wrap-anywhere whitespace-pre-wrap">
                  {failure.body}
                </pre>
              )}
            </div>
          </section>
        )}
      </div>
      <Part title={unresolved.length > 0 ? "Still missing" : "Events"}>
        <SampleEvents events={unresolved.length > 0 ? [...new Set([...getStopped(incident), ...unresolved])] : events} />
      </Part>
    </DashboardPage>
  );
}
