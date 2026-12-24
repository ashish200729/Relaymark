import type { Notification } from "@relaymark/shared";
import { formatCount, formatNumber } from "@/lib/format";

const count = (amount: number) => formatCount(amount, "delivery", "deliveries");

// What happened stays as it was. What became of it is counted again each time, so
// an old message never asks for something that is already done.
export function describeNotification({ kind, destination, affected, arrived, needsYou }: Notification): { title: string; detail: string } {
  const missing = affected - arrived;
  const soFar =
    missing === 0
      ? `${affected === 1 ? "The delivery" : `All ${count(affected)}`} arrived after all.`
      : `${missing < affected ? `${formatNumber(missing)} of ` : ""}${count(affected)} ${missing === 1 ? "has" : "have"} not arrived yet.`;
  switch (kind) {
    case "outage":
      return { title: `${destination} stopped accepting events`, detail: soFar };
    case "needs-you":
      return {
        title: `Relaymark gave up on deliveries to ${destination}`,
        detail: needsYou > 0 ? `${count(needsYou)} ${needsYou === 1 ? "needs" : "need"} you.` : `Nothing needs you any more. ${soFar}`,
      };
    case "resolved":
      return { title: `${destination} got everything it missed`, detail: soFar };
  }
}
