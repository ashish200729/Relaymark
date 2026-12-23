import type { DashboardEvent } from "./workspace/types";

export const getEventHref = ({ id }: { id: string }) => `/dashboard/events?event=${id}`;

// Riya starts from what a customer wrote: their email address or order number.
export function matchesSearch(event: DashboardEvent, typed: string): boolean {
  const { summary, type, source, customer = "", reference = "", id } = event;
  return [summary, type, source, customer, reference, id].some((text) => text.toLowerCase().includes(typed));
}
