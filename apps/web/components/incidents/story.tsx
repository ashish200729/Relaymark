import type { IncidentDetails, IncidentStep } from "@relaymark/shared";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { formatCount, formatDuration } from "@/lib/format";
import { getMissing } from "./words";

const looks: Record<IncidentStep["kind"], { icon: IconName; className: string }> = {
  started: { icon: "bang", className: "bg-attention-surface text-attention" },
  accepted: { icon: "check", className: "bg-muted text-soft-foreground" },
  "gave-up": { icon: "pause", className: "bg-attention-surface text-attention" },
  replayed: { icon: "send", className: "bg-muted text-soft-foreground" },
  resolved: { icon: "check", className: "bg-primary text-primary-foreground" },
  closed: { icon: "minus", className: "bg-muted text-soft-foreground" },
};

function describeStep(step: IncidentStep, incident: IncidentDetails): { title: string; detail?: ReactNode } {
  const { destination, startedAt } = incident;
  const after = (at: string) => `After ${formatDuration(Date.parse(at) - Date.parse(startedAt))}.`;
  switch (step.kind) {
    case "started":
      return { title: `${destination} started to fail`, detail: `The first event it missed: ${step.event}` };
    case "accepted":
      return { title: `${destination} accepted events again`, detail: after(step.at) };
    case "gave-up":
      return {
        title: `${formatCount(step.deliveries, "event")} ran out of tries`,
        detail: (
          <>
            {Date.parse(step.until) - Date.parse(step.at) >= 60_000 && (
              <>
                The last one at <Time iso={step.until} isShort near={step.at} />.{" "}
              </>
            )}
            {step.deliveries === 1 ? "It waits" : "They wait"} until someone sends {step.deliveries === 1 ? "it" : "them"} again.
          </>
        ),
      };
    case "replayed":
      return { title: `Someone sent ${formatCount(step.deliveries, "event")} again` };
    case "resolved":
      return { title: incident.affected === 1 ? "The event arrived" : "The last event arrived", detail: `${after(step.at)} Nothing was lost.` };
    case "closed":
      return { title: `${destination} was deleted`, detail: `${formatCount(getMissing(incident), "event")} never arrived.` };
  }
}

// What someone would otherwise piece together from logs.
export function Story({ incident }: { incident: IncidentDetails }) {
  return (
    <ol>
      {incident.steps.map((step, index) => {
        const { title, detail } = describeStep(step, incident);
        const { icon, className } = looks[step.kind];
        return (
          <li className="group/step relative grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 pb-5 text-ui last:pb-0" key={index}>
            <span aria-hidden="true" className="absolute top-6 bottom-1 left-2.5 w-px bg-border-strong group-last/step:hidden" />
            <span className={cx("flex size-5 items-center justify-center rounded-full", className)}>
              <Icon name={icon} size={12} />
            </span>
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <p className="min-w-0 font-medium wrap-anywhere">{title}</p>
                {step.at && (
                  <p className="text-muted-foreground">
                    {index === 0 ? <Time iso={step.at} withDate="if-not-today" /> : <Time iso={step.at} near={incident.startedAt} />}
                  </p>
                )}
              </div>
              {detail && <p className="text-pretty wrap-anywhere text-muted-foreground">{detail}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
