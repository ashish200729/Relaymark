"use client";

import Link from "next/link";
import { use, useMemo } from "react";
import { RouteMark } from "@/components/events/route-mark";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { formatCount, formatDuration, formatNumber } from "@/lib/format";
import { EventsOf } from "./event-panel";
import { Facts } from "./facts";
import { getDeliveriesTo, getTypicalAnswerMs, Health, HealthKey } from "./health";
import { Intro, Part } from "./intro";
import { NotHere } from "./not-here";
import { DashboardPage } from "./page";
import { SampleTag } from "./sample-tag";
import type { Destination } from "./workspace/types";
import { useWorkspace } from "./workspace/workspace";

function useNumbers({ id }: { id: string }) {
  const { events } = useWorkspace();
  return useMemo(() => {
    const deliveries = getDeliveriesTo(events, id);
    const arrived = deliveries.filter(({ status }) => status === "delivered").length;
    const answerMs = getTypicalAnswerMs(deliveries);
    return {
      events,
      arrived: formatNumber(arrived),
      missing: deliveries.length - arrived,
      answer: answerMs === undefined ? "No answers yet" : formatDuration(answerMs),
    };
  }, [events, id]);
}

function DestinationCard({ destination }: { destination: Destination }) {
  const { events, arrived, missing, answer } = useNumbers(destination);
  return (
    <li className="relative rounded-2xl border p-5 transition-colors duration-150 hover:border-control sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-medium">
            <Link className="truncate after:absolute after:inset-0 after:rounded-2xl" href={`/dashboard/destinations/${destination.id}`}>
              {destination.name}
            </Link>
            {destination.isSample && <SampleTag />}
          </p>
          <p className="mt-0.5 truncate text-ui text-muted-foreground">{destination.url ?? "Our test app"}</p>
        </div>
        <p className="text-ui text-muted-foreground tabular-nums">
          {missing > 0 && <span className="font-medium text-attention">{formatNumber(missing)} missing, </span>}
          {arrived} arrived, answers in {answer}
        </p>
      </div>
      <Health className="mt-6" destinationId={destination.id} events={events} />
    </li>
  );
}

export function Destinations() {
  const { destinations } = useWorkspace();
  return (
    <>
      <Intro rest="Each gets its own copy." title={`${formatCount(destinations.length, "destination")}.`}>
        The apps that need your events. One that is slow or down never holds up the others.
      </Intro>
      <ul className="mt-9 flex flex-col gap-4">
        {destinations.map((destination) => (
          <DestinationCard destination={destination} key={destination.id} />
        ))}
      </ul>
      <div className="mt-4 px-1">
        <HealthKey />
      </div>
    </>
  );
}

export function DestinationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { destinations, incidents } = useWorkspace();
  const destination = destinations.find((each) => each.id === id);
  const { events, arrived, missing, answer } = useNumbers({ id });
  const troubled = useMemo(
    () =>
      events.filter(({ deliveries }) =>
        deliveries.some((delivery) => delivery.destinationId === id && (delivery.status !== "delivered" || delivery.attempts.length > 1)),
      ),
    [events, id],
  );
  if (!destination) return <NotHere href="/dashboard/destinations" label="All destinations" title="This destination is not here" />;
  const own = incidents.filter((incident) => incident.destinationId === id);

  return (
    <DashboardPage parent={{ href: "/dashboard/destinations", label: "Destinations" }} title={destination.name}>
      {destination.isSample && (
        <div className="mb-4">
          <SampleTag />
        </div>
      )}
      <Intro
        actions={
          !destination.isSample && (
            <ButtonLink fullLoad href="/setup/app">
              Change address
            </ButtonLink>
          )
        }
        title={destination.name}
      >
        <span className="wrap-anywhere">{destination.url ?? "Our test app. It accepts everything, until you say otherwise in the playground."}</span>
      </Intro>
      <Facts
        items={[
          { label: "Arrived in 24 hours", value: arrived },
          { label: "Still missing", value: <span className={missing > 0 ? "text-attention" : undefined}>{formatNumber(missing)}</span> },
          { label: "Usually answers in", value: answer },
          { label: "Incidents", value: own.length },
        ]}
      />
      <Part end={<HealthKey />} title="The last 24 hours">
        <Health className="h-10" destinationId={id} events={events} />
      </Part>
      {own.length > 0 && (
        <Part title="Its incidents">
          <ul className="overflow-hidden rounded-2xl border">
            {own.map((incident) => (
              <li className="relative flex h-12 items-center gap-3 border-t px-4 transition-colors first:border-t-0 hover:bg-background sm:px-5" key={incident.id}>
                <RouteMark deliveries={[{ id: incident.id, app: destination.name, status: incident.status, attempts: [] }]} />
                <Link className="min-w-0 flex-1 truncate text-ui font-medium after:absolute after:inset-0" href={`/dashboard/incidents/${incident.id}`}>
                  {incident.title}
                </Link>
                <span className="text-ui text-muted-foreground max-sm:hidden">
                  {incident.status === "delivered" ? "Fixed" : `${incident.unresolved.length} missing`}
                </span>
                <Icon className="text-muted-foreground" name="chevronRight" size={14} />
              </li>
            ))}
          </ul>
        </Part>
      )}
      <Part title="Events that needed more than one try">
        {troubled.length > 0 ? (
          <EventsOf events={troubled} />
        ) : (
          <p className="rounded-2xl border px-5 py-10 text-center text-ui text-muted-foreground">Everything arrived first time.</p>
        )}
      </Part>
    </DashboardPage>
  );
}
