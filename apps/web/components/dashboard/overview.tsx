"use client";

import type { Overview as OverviewData } from "@relaymark/shared";
import { useRouter } from "next/navigation";
import { EventTable } from "@/components/events/event-table";
import { ButtonLink } from "@/components/ui/button";
import { formatCount } from "@/lib/format";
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
        <ButtonLink href={href} variant="primary">
          {action}
        </ButtonLink>
      }
      title={title}
    >
      {advice}
    </Intro>
  );
}

function State({ day, latest }: OverviewData) {
  if (latest.length === 0) return <Start />;

  const total = addUp(day.columns);
  const all = getTotal(total);
  if (all === 0) return <Intro title="Nothing arrived in the last 24 hours.">Older events are still on the Events page.</Intro>;

  if (total["needs-you"] > 0) {
    const amount = total["needs-you"];
    return (
      <Intro
        actions={
          <ButtonLink href="/dashboard/events?status=needs-you" variant="primary">
            See what failed
          </ButtonLink>
        }
        title={`${formatCount(amount, "event")} ${amount === 1 ? "needs" : "need"} you.`}
      >
        {amount === 1 ? "It is saved, but its destination did not accept it." : "They are saved, but their destinations did not accept them."}
      </Intro>
    );
  }
  if (total.trying > 0) {
    return (
      <Intro rest={total.trying === all ? "Waiting to be sent." : `${formatCount(total.trying, "is", "are")} waiting to be sent.`} title={`${formatCount(all, "event")} saved.`}>
        Relaymark does not deliver events yet. Everything that arrives is kept, and waits for each destination it goes to.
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
      All {formatCount(all, "event")} from the last 24 hours reached every destination.
    </Intro>
  );
}

// The same shapes as what comes, so nothing moves when it does.
function Loading() {
  return (
    <div aria-label="Loading the last 24 hours" className="animate-pulse" role="status">
      <div className="h-9 w-80 max-w-full rounded-lg bg-muted" />
      <div className="mt-4 h-4 w-112 max-w-full rounded bg-muted" />
      <div className="mt-10 h-72 rounded-2xl bg-muted" />
    </div>
  );
}

export function Overview() {
  const router = useRouter();
  const { sources } = useWorkspace();
  const { data, failure, retry } = useLive<OverviewData>("/api/overview", LIVE_MS);

  if (!data) return failure ? <LoadFailure failure={failure} onRetry={retry} /> : <Loading />;
  const { day, latest } = data;
  return (
    <>
      <State {...data} />
      <ConnectAlert sources={sources} />
      {latest.length > 0 && (
        <div className="mt-9">
          <Activity day={day} />
        </div>
      )}
      <Part title="Where events go">
        <Route day={day} />
      </Part>
      {latest.length > 0 && (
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
      {failure && (
        <p className="mt-6 text-ui text-muted-foreground" role="status">
          We could not check for new events just now. We keep trying.
        </p>
      )}
    </>
  );
}
