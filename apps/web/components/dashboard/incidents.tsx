"use client";

import { nameIncident, type EventFilter, type Incident, type IncidentDetails } from "@relaymark/shared";
import Link from "next/link";
import { use, useState, type ReactNode } from "react";
import { SimulatedTag } from "@/components/events/simulated-tag";
import { Answers } from "@/components/incidents/answers";
import { Recovery } from "@/components/incidents/recovery";
import { Story } from "@/components/incidents/story";
import { useIncidents } from "@/components/incidents/use-incidents";
import { describeRecovery, getMissing, getRecovered, giveAdvice, incidentWords } from "@/components/incidents/words";
import { ResendButton } from "@/components/recovery/resend-button";
import { EmptyState, LoadMore } from "@/components/ui/feedback";
import { FilterPills } from "@/components/ui/filter-pills";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { formatCount, formatDuration, formatNumber } from "@/lib/format";
import { LIVE_MS, useLive } from "@/lib/use-live";
import { State } from "./connection-row";
import { Facts } from "./facts";
import { Intro, panel, Part } from "./intro";
import { LiveEvents } from "./live-events";
import { LoadFailure } from "./load-failure";
import { NotHere } from "./not-here";
import { DashboardPage } from "./page";
import type { IncidentView } from "./workspace/samples";
import { useWorkspace } from "./workspace/workspace";

// For the samples that the day chart still draws.
export const incidentStates: Record<IncidentView["status"], { label: string; className: string }> = {
  "needs-you": { label: "Needs you", className: "text-attention" },
  retrying: { label: "Retrying", className: "text-waiting" },
  delivering: { label: "Retrying", className: "text-waiting" },
  waiting: { label: "Retrying", className: "text-waiting" },
  delivered: { label: "Fixed", className: "text-muted-foreground" },
};

const isOpen = ({ status }: Incident) => status === "active" || status === "recovering";
const isOver = (incident: Incident) => !isOpen(incident);
const getLength = (from: string, to: string) => formatDuration(Date.parse(to) - Date.parse(from));

// How much came back, next to the same in words.
function RecoveredBar({ incident }: { incident: Incident }) {
  const { affected, waiting, needsYou } = incident;
  const all: [string, number][] = [
    ["bg-control", getRecovered(incident)],
    // Pale, or a full bar would look as if everything were back.
    ["bg-waiting/35", waiting],
    ["bg-attention", needsYou],
  ];
  const parts = all.filter(([, amount]) => amount > 0);
  return (
    <div aria-hidden="true" className="flex h-1.5 gap-px overflow-hidden rounded-full bg-muted">
      {parts.map(([color, amount]) => (
        <span className={cx("h-full transition-[width] duration-500 ease-out", color)} key={color} style={{ width: `${(amount / affected) * 100}%` }} />
      ))}
    </div>
  );
}

function IncidentRow({ incident }: { incident: Incident }) {
  const { id, status, startedAt, resolvedAt, affected, needsYou, isSimulated } = incident;
  return (
    <li className="relative grid gap-x-8 gap-y-3 border-t px-4 py-4 transition-colors duration-150 first:border-t-0 hover:bg-background sm:px-5 md:grid-cols-[minmax(0,1fr)_15rem_6.5rem] md:items-center">
      <div className="min-w-0">
        <p className="flex items-center gap-2">
          <Link
            className="min-w-0 truncate text-sm font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-foreground"
            href={`/dashboard/incidents/${id}`}
            title={nameIncident(incident)}
          >
            {nameIncident(incident)}
          </Link>
          {isSimulated && <SimulatedTag />}
        </p>
        <p className="mt-0.5 text-ui text-muted-foreground">
          {isOpen(incident) ? "Since " : "Started "}
          <Time iso={startedAt} isShort withDate="if-not-today" />
          {resolvedAt && `, resolved after ${getLength(startedAt, resolvedAt)}`}
          {status === "closed" && ". Its destination was deleted."}
        </p>
      </div>
      <div>
        <p className="mb-1.5 flex flex-wrap justify-between gap-x-4 text-ui text-muted-foreground tabular-nums">
          <span>
            {formatNumber(getRecovered(incident))} of {formatCount(affected, "event")} arrived
          </span>
          {needsYou > 0 && <span className="font-medium text-attention">{formatNumber(needsYou)} {needsYou === 1 ? "needs" : "need"} you</span>}
        </p>
        <RecoveredBar incident={incident} />
      </div>
      <div className="max-md:order-first md:justify-self-end">
        <State {...incidentWords[status]} />
      </div>
    </li>
  );
}

function Group({ title, incidents }: { title: string; incidents: Incident[] }) {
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

// The same shapes as what comes, so nothing moves when it does.
function Loading({ label }: { label: string }) {
  return (
    <div aria-label={label} className="animate-pulse" role="status">
      <div className="h-9 w-80 max-w-full rounded-lg bg-muted" />
      <div className="mt-4 h-4 w-112 max-w-full rounded bg-muted" />
      <div className="mt-10 h-72 rounded-2xl bg-muted" />
    </div>
  );
}

function OldAnswer() {
  return (
    <p className="mt-6 text-ui text-muted-foreground" role="status">
      We could not check for changes just now. We keep trying.
    </p>
  );
}

export function Incidents() {
  const { page, failure, isLoadingMore, loadMore, retry } = useIncidents();
  if (!page) return failure ? <LoadFailure failure={failure} onRetry={retry} /> : <Loading label="Loading incidents" />;

  const { incidents, total, open, needsYou } = page;
  if (total === 0) {
    return (
      <EmptyState title="No incidents so far">
        When a destination stops accepting events, everything that fails there is grouped here as one incident, with what came back and what did not.
      </EmptyState>
    );
  }
  return (
    <>
      <Intro
        rest={needsYou > 0 ? `${formatCount(needsYou, "event")} ${needsYou === 1 ? "needs" : "need"} you.` : "Nothing needs you."}
        title={open > 0 ? `${formatCount(open, "open incident")}.` : "No open incidents."}
      >
        An incident is everything that failed while a destination did not accept events. It is resolved once all of it has arrived.
      </Intro>
      <Group incidents={incidents.filter(isOpen)} title="Open" />
      <Group incidents={incidents.filter(isOver)} title="Over" />
      {incidents.length < total && (
        <div className="mt-3 px-1">
          <LoadMore busy={isLoadingMore} noun="incidents" onLoadMore={() => void loadMore()} shown={incidents.length} total={total} />
        </div>
      )}
      {failure && <OldAnswer />}
    </>
  );
}

const filters: ["all" | EventFilter, string][] = [
  ["needs-you", "Needs you"],
  ["waiting", "Waiting"],
  ["not-sent", "Never arrived"],
  ["delivered", "Arrived"],
  ["all", "All affected"],
];

// What did not arrive comes first, until someone chooses.
function AffectedEvents({ incident }: { incident: Incident }) {
  const { id, status, destinationId, affected, waiting, needsYou } = incident;
  const [chosen, setChosen] = useState<"all" | EventFilter>();
  const counts = {
    "needs-you": needsYou,
    waiting,
    delivered: getRecovered(incident),
    "not-sent": status === "closed" ? getMissing(incident) : 0,
    all: affected,
  };
  const missing = (["needs-you", "waiting", "not-sent"] as const).find((value) => counts[value] > 0);
  // When all are in the same state, there is nothing to choose.
  const isMixed = missing !== undefined && counts[missing] < affected;
  const filter = isMixed ? (chosen ?? missing) : "all";
  // A choice does not disappear under someone's hand.
  const options = filters.filter(([value]) => counts[value] > 0 || value === filter);
  return (
    <Part title="Affected events">
      {isMixed && (
        <div className="mb-3">
          <FilterPills label="Affected events" onChange={setChosen} options={options.map(([value, label]) => ({ value, label, count: counts[value] }))} value={filter} />
        </div>
      )}
      <LiveEvents destinationId={destinationId} nothing="No event is in this state now." query={`incident=${id}${filter === "all" ? "" : `&status=${filter}`}`} />
    </Part>
  );
}

function getFacts({ destinationId, destination, startedAt, lastFailedAt, resolvedAt, customers }: Incident): { label: string; value: ReactNode }[] {
  return [
    {
      label: "Destination",
      value: destinationId ? (
        <Link className="rounded underline decoration-border-strong underline-offset-4 hover:decoration-foreground" href={`/dashboard/destinations/${destinationId}`} title={destination}>
          {destination}
        </Link>
      ) : (
        destination
      ),
    },
    { label: "First failure", value: <Time iso={startedAt} withDate="if-not-today" /> },
    { label: "Latest failure", value: <Time iso={lastFailedAt} withDate="if-not-today" /> },
    ...(resolvedAt ? [{ label: "Resolved after", value: getLength(startedAt, resolvedAt) }] : []),
    ...(!resolvedAt && lastFailedAt !== startedAt ? [{ label: "Kept failing for", value: getLength(startedAt, lastFailedAt) }] : []),
    // Not every event says who it is about.
    ...(customers > 0 ? [{ label: customers === 1 ? "Customer affected" : "Customers affected", value: formatNumber(customers) }] : []),
  ];
}

function Report({ incident }: { incident: IncidentDetails }) {
  const { destinations } = useWorkspace();
  const { id, status, destination, destinationId, needsYou, isSimulated, reasons, affected } = incident;
  const isDisabled = destinations.some((each) => each.id === destinationId && !each.isEnabled);
  return (
    <>
      <div className="mb-3 flex items-center gap-3" role="status">
        <State {...incidentWords[status]} />
        {isSimulated && <SimulatedTag />}
      </div>
      <Intro
        actions={
          needsYou > 0 && (
            // Sending again only helps once the destination works.
            <ResendButton selection={{ filter: { incidentId: id, status: "needs-you" } }} variant={status === "recovering" ? "primary" : "secondary"}>
              Resend {formatCount(needsYou, "event")}
            </ResendButton>
          )
        }
        rest={describeRecovery(incident)}
        title={`${nameIncident(incident)}.`}
      >
        {giveAdvice(incident, isDisabled)}
      </Intro>
      <Recovery incident={incident} />
      <Facts items={getFacts(incident)} />
      <div className="mt-10 grid gap-10 md:grid-cols-2">
        <section aria-label="What happened" className="min-w-0">
          <h3 className="mb-4 text-sm font-medium">What happened</h3>
          <Story incident={incident} />
        </section>
        <section aria-label="What came back" className="min-w-0">
          <h3 className="mb-4 text-sm font-medium wrap-anywhere">What {destination} answered</h3>
          <Answers affected={affected} reasons={reasons} />
        </section>
      </div>
      <AffectedEvents incident={incident} />
    </>
  );
}

export function IncidentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, failure, retry } = useLive<IncidentDetails>(`/api/incidents/${encodeURIComponent(id)}`, LIVE_MS, isOver);

  if (!data && (failure?.code === "not-found" || failure?.code === "invalid-request")) {
    return <NotHere href="/dashboard/incidents" label="All incidents" title="This incident is not here" />;
  }
  return (
    <DashboardPage parent={{ href: "/dashboard/incidents", label: "Incidents" }} title={data ? nameIncident(data) : "Incident"}>
      {data ? <Report incident={data} /> : failure ? <LoadFailure failure={failure} onRetry={retry} /> : <Loading label="Loading this incident" />}
      {data && failure && <OldAnswer />}
    </DashboardPage>
  );
}
