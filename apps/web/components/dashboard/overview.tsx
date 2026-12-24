"use client";

import type { DeliveryCounts, Destination, DestinationHealth, Overview as OverviewData } from "@relaymark/shared";
import { useRouter } from "next/navigation";
import { EventTable } from "@/components/events/event-table";
import { HealthTable } from "@/components/overview/destination-health";
import { Figures } from "@/components/overview/figures";
import { OpenIncidents } from "@/components/overview/open-incidents";
import { Button, ButtonLink } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { formatCount, formatNames } from "@/lib/format";
import { explainFailure } from "@/lib/send-request";
import { LIVE_MS, useLive } from "@/lib/use-live";
import { Activity, addUp, getTotal } from "./activity";
import { ConnectAlert } from "./connect-alert";
import { getEventHref } from "./find-events";
import { getSending } from "./find-routes";
import { Intro, panel, Part } from "./intro";
import { LoadFailure } from "./load-failure";
import { Route } from "./route";
import { useWorkspace } from "./workspace/workspace";

// Before the first event: the next thing to do.
function Start() {
  const { sources, destinations } = useWorkspace();
  const [title, advice, href, action] =
    sources.length === 0
      ? ["Add your first source.", "A source is a service that sends you events, such as Stripe.", "/dashboard/sources", "Go to sources"]
      : destinations.length === 0
        ? ["Your events have nowhere to go.", "Add the app that should get them.", "/dashboard/destinations", "Go to destinations"]
        : getSending(sources, destinations).length === 0
          ? ["Nothing is connected yet.", "Connect a source to a destination, and make sure that both are enabled.", "/dashboard/sources", "Go to sources"]
          : ["Ready for the first event.", "Give each service its webhook URL. What it sends shows here within seconds.", "/dashboard/sources", "Get the URLs"];
  return (
    <Intro
      actions={
        <>
          <ButtonLink href="/dashboard/playground">Try it with sample events</ButtonLink>
          <ButtonLink href={href} variant="primary">
            {action}
          </ButtonLink>
        </>
      }
      title={title}
    >
      {advice} No service ready yet? The playground needs nothing from you.
    </Intro>
  );
}

const add = (destinations: DestinationHealth[]): DeliveryCounts => {
  const sum = (of: keyof DeliveryCounts) => destinations.reduce((total, each) => total + each[of], 0);
  return { needsYou: sum("needsYou"), retrying: sum("retrying"), waiting: sum("waiting"), delivered: sum("delivered") };
};

const NOT_SENDING = "Relaymark is not sending anything right now. Everything that arrives is saved, and goes out as soon as it can send again.";

// Why some deliveries have not arrived yet, and what happens next.
function WhatHoldsThemUp({ health }: { health: DestinationHealth[] }) {
  const { destinations } = useWorkspace();
  const find = (isWanted: (destination: Destination, counts: DeliveryCounts) => boolean) =>
    destinations.filter((destination) => health.some((each) => each.id === destination.id && isWanted(destination, each))).map(({ name }) => name);
  const refusing = find((_, { retrying }) => retrying > 0);
  const disabled = find(({ isEnabled }, { waiting }) => !isEnabled && waiting > 0);
  if (refusing.length > 0) {
    return `${formatNames(refusing, "destination")} did not accept everything. Relaymark keeps trying by itself.`;
  }
  if (disabled.length > 0) {
    return `${formatNames(disabled, "destination")} ${disabled.length === 1 ? "is" : "are"} disabled. What is meant for ${disabled.length === 1 ? "it" : "them"} is kept, and sent once you enable ${disabled.length === 1 ? "it" : "them"}.`;
  }
  return "They are being sent right now.";
}

function State({ day, destinations: health, latest, isDelivering }: OverviewData) {
  const { destinations } = useWorkspace();
  if (latest.length === 0) return <Start />;

  // What is open counts however old it is. A quiet day does not make it go away.
  const { needsYou, retrying, waiting } = add(health);
  if (needsYou > 0) {
    const refusing = destinations.filter(({ id }) => health.some((each) => each.id === id && each.needsYou > 0)).map(({ name }) => name);
    return (
      <Intro
        actions={
          <ButtonLink href="/dashboard/needs-you" variant="primary">
            See what needs you
          </ButtonLink>
        }
        title={`${formatCount(needsYou, "delivery", "deliveries")} ${needsYou === 1 ? "needs" : "need"} you.`}
      >
        {formatNames(refusing, "destination")} did not accept {needsYou === 1 ? "it" : "them"}, although Relaymark kept trying. You can send{" "}
        {needsYou === 1 ? "it" : "them"} again.{!isDelivering && ` ${NOT_SENDING}`}
      </Intro>
    );
  }
  const open = retrying + waiting;
  if (open > 0) {
    return (
      <Intro rest="Nothing needs you yet." title={`${formatCount(open, "delivery", "deliveries")} ${open === 1 ? "is" : "are"} on the way.`}>
        {isDelivering ? <WhatHoldsThemUp health={health} /> : NOT_SENDING}
      </Intro>
    );
  }

  const total = addUp(day.columns);
  const all = getTotal(total);
  if (all === 0) {
    return (
      <Intro rest="Nothing needs you." title="Nothing arrived in the last 24 hours.">
        Older events are still on the Events page.
      </Intro>
    );
  }
  if (total["not-sent"] > 0) {
    return (
      <Intro rest={`${formatCount(total["not-sent"], "event")} had nowhere to go.`} title={`${formatCount(all, "event")} saved.`}>
        Connect their source to a destination, and the next ones are sent there.
      </Intro>
    );
  }
  return (
    <Intro rest="Nothing needs you." title="Everything arrived.">
      {all === 1 ? "The event" : `All ${formatCount(all, "event")}`} from the last 24 hours reached every destination.
    </Intro>
  );
}

// The same shapes as what comes, so nothing moves when it does.
function Loading() {
  return (
    <div aria-label="Loading the last 24 hours" className="animate-pulse" role="status">
      <div className="h-9 w-80 max-w-full rounded-lg bg-muted" />
      <div className="mt-4 h-4 w-112 max-w-full rounded bg-muted" />
      <div className="mt-9 h-42 rounded-2xl bg-muted md:h-21" />
      <div className="mt-12 h-72 rounded-2xl bg-muted" />
    </div>
  );
}

export function Overview() {
  const router = useRouter();
  const { sources, destinations } = useWorkspace();
  const { data, failure, retry } = useLive<OverviewData>("/api/overview", LIVE_MS);

  if (!data) return failure ? <LoadFailure failure={failure} onRetry={retry} /> : <Loading />;
  const { day, latest, incidents, destinations: health } = data;
  const hasEvents = latest.length > 0;
  return (
    <>
      {failure && (
        <div className="mb-8">
          <Alert action={<Button onClick={retry} size="sm">Try again</Button>} title={explainFailure(failure).title} tone="waiting">
            What you see may not be the latest. We keep trying.
          </Alert>
        </div>
      )}
      <State {...data} />
      <ConnectAlert sources={sources} />
      {hasEvents && (
        <div className="mt-9">
          <Figures deliveries={add(health)} events={getTotal(addUp(day.columns))} />
        </div>
      )}
      {incidents.total > 0 && (
        <Part
          end={
            <ButtonLink className="-mr-2.5" href="/dashboard/incidents" size="sm" variant="ghost">
              {incidents.total > incidents.items.length ? `All ${formatCount(incidents.total, "active incident")}` : "All incidents"}
            </ButtonLink>
          }
          title="Active incidents"
        >
          <OpenIncidents items={incidents.items} />
        </Part>
      )}
      {hasEvents && (
        <Part
          end={<p className="text-ui text-muted-foreground">Each counts once, by its most urgent delivery.</p>}
          title="Events in 24 hours"
        >
          <Activity day={day} />
        </Part>
      )}
      <Part title="Where events go">
        <Route day={day} health={health} />
      </Part>
      {hasEvents && destinations.length > 0 && (
        <Part
          end={<p className="text-ui text-muted-foreground">What each really answered in the last 24 hours.</p>}
          title="Destination health"
        >
          <HealthTable destinations={destinations} health={health} />
        </Part>
      )}
      {hasEvents && (
        <Part
          end={
            <ButtonLink className="-mr-2.5" href="/dashboard/events" size="sm" variant="ghost">
              All events
            </ButtonLink>
          }
          title="Latest events"
        >
          <div className={panel}>
            <EventTable events={latest} getHref={getEventHref} onOpen={(event) => router.push(getEventHref(event))} />
          </div>
        </Part>
      )}
    </>
  );
}
