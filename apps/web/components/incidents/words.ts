import type { Incident, IncidentStatus } from "@relaymark/shared";
import type { StateWords } from "@/components/dashboard/connection-row";
import { formatCount, formatNumber } from "@/lib/format";

export const incidentWords: Record<IncidentStatus, StateWords> = {
  active: { label: "Active", icon: "alert", tone: "attention" },
  recovering: { label: "Recovering", icon: "retry", tone: "waiting" },
  resolved: { label: "Resolved", icon: "check", tone: "quiet" },
  closed: { label: "Closed", icon: "minus", tone: "quiet" },
};

export const getRecovered = ({ recoveredAutomatically, recoveredManually }: Incident) => recoveredAutomatically + recoveredManually;
export const getMissing = (incident: Incident) => incident.affected - getRecovered(incident);

// How far the recovery is, in one sentence.
export function describeRecovery(incident: Incident): string {
  const { status, affected } = incident;
  const recovered = getRecovered(incident);
  const events = formatCount(affected, "event");
  if (status === "closed") return recovered === 0 ? `${events} never arrived.` : `${formatNumber(affected - recovered)} of ${events} never arrived.`;
  if (recovered === 0) return `${events} ${affected === 1 ? "has" : "have"} not arrived.`;
  if (recovered < affected) return `${formatNumber(recovered)} of ${events} have arrived since.`;
  return affected === 1 ? "The event has arrived since." : `All ${events} have arrived since.`;
}

function describeEnd({ status, destination, recoveredAutomatically, recoveredManually }: Incident, missing: number): string {
  if (status === "closed") {
    return `${destination} was deleted before ${formatCount(missing, "event")} could arrive. Nothing more is sent, but every event is still saved.`;
  }
  if (recoveredManually === 0) return "Relaymark kept trying until everything was accepted. Nobody had to do anything.";
  if (recoveredAutomatically === 0) return "Someone sent everything again, and it arrived.";
  return `${formatNumber(recoveredAutomatically)} arrived because Relaymark kept trying, and ${formatNumber(recoveredManually)} after someone sent them again.`;
}

// What is going on, and what to do about it if anything.
export function giveAdvice(incident: Incident, isDisabled: boolean): string {
  const { status, destination, affected, waiting, needsYou } = incident;
  if (status === "resolved" || status === "closed") return describeEnd(incident, getMissing(incident));

  const isReady = status === "recovering" && !isDisabled;
  const sentences: string[] = [];
  if (isDisabled) sentences.push(`${destination} is disabled, so nothing is sent to it.`);
  else sentences.push(isReady ? `${destination} accepts events again.` : `${destination} did not accept the last try.`);

  if (needsYou > 0) {
    const [verb, them] = needsYou === 1 ? ["needs", "it"] : ["need", "them"];
    const advice = isReady ? ` and ${verb} you.` : `. ${isDisabled ? "Enable" : "Fix"} ${destination}, then resend ${them}.`;
    sentences.push(`${formatNumber(needsYou)} ran out of tries${advice}`);
  }
  if (waiting > 0) {
    const others = affected === 1 ? "It" : waiting === affected ? `All ${formatNumber(waiting)}` : `The other ${formatNumber(waiting)}`;
    sentences.push(isDisabled ? `${others} will be tried again once you enable it.` : `${others} will be tried again without you.`);
  }
  return sentences.join(" ");
}
