import type { Incident, IncidentStatus } from "@relaymark/shared";
import type { StateWords } from "@/components/dashboard/connection-row";
import { formatCount, formatNumber } from "@/lib/format";

const states: Record<IncidentStatus, StateWords> = {
  active: { label: "Active", icon: "flag", tone: "waiting" },
  recovering: { label: "Recovering", icon: "retry", tone: "waiting" },
  resolved: { label: "Resolved", icon: "check", tone: "quiet" },
  closed: { label: "Closed", icon: "minus", tone: "quiet" },
};

// The same on every page. That someone is needed says more than how the
// destination is doing.
export const describeState = ({ status, needsYou }: Pick<Incident, "status" | "needsYou">): StateWords =>
  needsYou > 0 ? { label: `${formatNumber(needsYou)} ${needsYou === 1 ? "needs" : "need"} you`, icon: "alert", tone: "attention" } : states[status];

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
