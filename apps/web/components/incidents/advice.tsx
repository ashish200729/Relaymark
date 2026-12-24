import type { Incident } from "@relaymark/shared";
import { NextTries } from "@/components/events/next-tries";
import { formatCount, formatNumber } from "@/lib/format";
import { getMissing } from "./words";

function describeEnd(incident: Incident): string {
  const { status, destination, recoveredAutomatically, recoveredManually } = incident;
  if (status === "closed") {
    return `${destination} was deleted before ${formatCount(getMissing(incident), "event")} could arrive. Nothing more is sent, but every event is still saved.`;
  }
  if (recoveredManually === 0) return "Relaymark kept trying until everything was accepted. Nobody had to do anything.";
  if (recoveredAutomatically === 0) return "Someone sent everything again, and it arrived.";
  return `${formatNumber(recoveredAutomatically)} arrived because Relaymark kept trying, and ${formatNumber(recoveredManually)} after someone sent them again.`;
}

// Whether someone has to do something, and what happens if they do not.
export function Advice({ incident, isDisabled }: { incident: Incident; isDisabled: boolean }) {
  const { status, destination, waiting, needsYou } = incident;
  if (status === "resolved" || status === "closed") return describeEnd(incident);

  const them = needsYou === 1 ? "it" : "them";
  const works = status === "recovering" && !isDisabled;
  return (
    <>
      {isDisabled && `${destination} is disabled, so nothing is sent to it. `}
      {works && `${destination} accepts events again. `}
      {needsYou > 0
        ? `${formatNumber(needsYou)} ran out of tries${works ? ", so" : `. ${isDisabled ? "Enable" : "Fix"} ${destination}, then`} resend ${them}. `
        : !isDisabled && "Nothing needs you yet. "}
      {waiting > 0 && needsYou > 0 && `The other ${formatNumber(waiting)} ${waiting === 1 ? "is" : "are"} still retried. `}
      {waiting > 0 && (isDisabled ? "Once you enable it, Relaymark tries again." : <NextTries {...incident} />)}
    </>
  );
}
