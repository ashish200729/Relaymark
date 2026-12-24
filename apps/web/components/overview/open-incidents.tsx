import { nameIncident, type OpenIncident } from "@relaymark/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { State } from "@/components/dashboard/connection-row";
import { panel } from "@/components/dashboard/intro";
import { NextTries } from "@/components/events/next-tries";
import { SimulatedTag } from "@/components/events/simulated-tag";
import { describeState } from "@/components/incidents/words";
import { Time } from "@/components/ui/time";
import { formatCount } from "@/lib/format";

// What happens next, or what someone has to do.
function describeNext(incident: OpenIncident): ReactNode {
  const { status, waiting, needsYou, nextAttemptAt } = incident;
  if (needsYou > 0) return status === "recovering" ? "It accepts events again, so you can resend what is missing." : "Fix it, then resend what is missing.";
  if (waiting > 0 && !nextAttemptAt) return "Relaymark is trying again.";
  return <NextTries {...incident} />;
}

export function OpenIncidents({ items }: { items: OpenIncident[] }) {
  return (
    <ul aria-label="Open incidents" className={panel}>
      {items.map((incident) => (
        <li
          className="relative flex flex-wrap items-center gap-x-6 gap-y-1.5 border-t px-4 py-3.5 transition-colors duration-150 first:border-t-0 hover:bg-background sm:flex-nowrap sm:px-5"
          key={incident.id}
        >
          <div className="min-w-0 flex-1 basis-full sm:basis-auto">
            <p className="flex min-w-0 flex-wrap items-center gap-x-2">
              <Link
                className="text-sm font-medium wrap-anywhere after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-lg focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-foreground"
                href={`/dashboard/incidents/${incident.id}`}
              >
                {nameIncident(incident)}
              </Link>
              {incident.isSimulated && <SimulatedTag />}
            </p>
            <p className="mt-0.5 text-ui text-muted-foreground tabular-nums">{formatCount(incident.affected, "event")}. {describeNext(incident)}</p>
          </div>
          <State {...describeState(incident)} />
          <p className="text-ui text-muted-foreground max-sm:ml-auto sm:min-w-28 sm:text-right sm:whitespace-nowrap">
            since <Time iso={incident.startedAt} isShort withDate="if-not-today" />
          </p>
        </li>
      ))}
    </ul>
  );
}
