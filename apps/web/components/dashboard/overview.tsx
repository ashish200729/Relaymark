"use client";

import { useRouter } from "next/navigation";
import { EventTable } from "@/components/events/event-table";
import { ButtonLink } from "@/components/ui/button";
import { Time } from "@/components/ui/time";
import { formatCount } from "@/lib/format";
import { Activity } from "./activity";
import { ConnectAlert } from "./connect-alert";
import { getEventHref } from "./find-events";
import { Intro, panel, Part } from "./intro";
import { Route } from "./route";
import { useWorkspace } from "./workspace/workspace";

const LATEST = 6;
const list = new Intl.ListFormat("en");

function State() {
  const { incidents, events, sources, destinations } = useWorkspace();
  const open = incidents.filter(({ status }) => status === "needs-you");
  const [worst] = open;
  const missing = new Set(open.flatMap(({ unresolved }) => unresolved)).size;
  const places = new Set(open.map(({ destination }) => destination.name));

  if (worst) {
    return (
      <Intro
        actions={
          <ButtonLink href={open.length === 1 ? `/dashboard/incidents/${worst.id}` : "/dashboard/incidents"} variant="primary">
            {open.length === 1 ? "See what happened" : `See ${open.length} incidents`}
          </ButtonLink>
        }
        rest="Everything else arrived."
        title={`${formatCount(missing, "event")} ${missing === 1 ? "has" : "have"} not reached ${list.format(places)}.`}
      >
        {worst.title}. It started at <Time iso={worst.startedAt} isShort withDate="if-not-today" />
        {worst.customers > 0 && ` and affects ${formatCount(worst.customers, "customer")}`}.{" "}
        {missing === 1 ? "It is saved, so you can send it" : "They are all saved, so you can send them"} again once this is fixed.
      </Intro>
    );
  }

  if (events.length === 0) {
    const [title, href, action] =
      sources.length === 0
        ? ["Add your first source.", "/dashboard/sources", "Go to sources"]
        : destinations.length === 0
          ? ["Your events have nowhere to go.", "/dashboard/destinations", "Go to destinations"]
          : ["Nothing is connected yet.", "/dashboard/sources", "Go to sources"];
    return (
      <Intro
        actions={
          <ButtonLink href={href} variant="primary">
            {action}
          </ButtonLink>
        }
        title={title}
      >
        Events show here once a source is connected to a destination, and both are enabled.
      </Intro>
    );
  }

  const isTrying = incidents.some(({ status }) => status === "retrying");
  if (isTrying) {
    return (
      <Intro rest="Nothing needs you yet." title="Some events are being retried.">
        They are saved. We keep trying, and tell you only if that does not work.
      </Intro>
    );
  }
  return (
    <Intro rest="Nothing needs you." title="Everything arrived.">
      All {formatCount(events.length, "event")} from the last 24 hours reached every destination.
    </Intro>
  );
}

export function Overview() {
  const router = useRouter();
  const { events, incidents, sources } = useWorkspace();

  return (
    <>
      <State />
      <ConnectAlert sources={sources} />
      {events.length > 0 && (
        <div className="mt-9">
          <Activity events={events} incidents={incidents} />
        </div>
      )}
      <Part title="Where events go">
        <Route />
      </Part>
      {events.length > 0 && (
        <Part
          end={
            <ButtonLink className="-mr-2.5" href="/dashboard/events" size="sm" variant="ghost">
              All events
            </ButtonLink>
          }
          title="Latest events"
        >
          <div className={panel}>
            <EventTable events={events.slice(0, LATEST)} getHref={getEventHref} onOpen={(event) => router.push(getEventHref(event))} />
          </div>
        </Part>
      )}
    </>
  );
}
