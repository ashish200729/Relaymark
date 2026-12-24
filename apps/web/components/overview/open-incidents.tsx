import type { IncidentStatus, OpenIncident } from "@relaymark/shared";
import Link from "next/link";
import { State, type StateWords } from "@/components/dashboard/connection-row";
import { panel } from "@/components/dashboard/intro";
import { SimulatedTag } from "@/components/events/simulated-tag";
import { Time } from "@/components/ui/time";
import { formatCount, formatNumber } from "@/lib/format";

function getState({ status, needsYou }: { status: IncidentStatus; needsYou: number }): StateWords {
  const tone = needsYou > 0 ? "attention" : "waiting";
  return status === "recovering" ? { label: "Recovering", icon: "retry", tone } : { label: "Active", icon: "flag", tone };
}

function describe({ affected, needsYou, waiting }: OpenIncident): string {
  if (waiting === affected) return affected === 1 ? "It is still on its way" : "All of them are still on their way";
  const parts = [];
  if (needsYou > 0) parts.push(`${formatNumber(needsYou)} ${needsYou === 1 ? "needs" : "need"} you`);
  if (waiting > 0) parts.push(`${formatNumber(waiting)} still on ${waiting === 1 ? "its" : "their"} way`);
  return parts.join(", ");
}

export function OpenIncidents({ items }: { items: OpenIncident[] }) {
  return (
    <ul aria-label="Active incidents" className={panel}>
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
                {incident.destination} did not accept {formatCount(incident.affected, "delivery", "deliveries")}
              </Link>
              {incident.isSimulated && <SimulatedTag />}
            </p>
            <p className="mt-0.5 text-ui text-muted-foreground tabular-nums">{describe(incident)}</p>
          </div>
          <State {...getState(incident)} />
          <p className="text-ui text-muted-foreground max-sm:ml-auto sm:min-w-28 sm:text-right sm:whitespace-nowrap">
            since <Time iso={incident.startedAt} isShort withDate="if-not-today" />
          </p>
        </li>
      ))}
    </ul>
  );
}
