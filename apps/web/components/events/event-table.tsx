import { Checkbox } from "@/components/ui/checkbox";
import { Row, Table, Td, Th } from "@/components/ui/table";
import { Time } from "@/components/ui/time";
import { formatCount } from "@/lib/format";
import { StatusBadge } from "./status-badge";
import { getMostUrgentStatus, type WebhookEvent } from "./types";

interface EventTableProps {
  events: WebhookEvent[];
  selectedIds: ReadonlySet<string>;
  onSelectionChange: (ids: Set<string>) => void;
  onOpen: (event: WebhookEvent) => void;
}

function describeProgress(event: WebhookEvent): string {
  const delivered = event.deliveries.filter((delivery) => delivery.status === "delivered").length;
  const total = event.deliveries.length;
  return delivered === total ? formatCount(total, "app") : `${delivered} of ${formatCount(total, "app")}`;
}

export function EventTable({ events, selectedIds, onSelectionChange, onOpen }: EventTableProps) {
  const selectedHere = events.filter((event) => selectedIds.has(event.id)).length;
  const allSelected = events.length > 0 && selectedHere === events.length;

  function toggle(ids: string[], selected: boolean) {
    const next = new Set(selectedIds);
    for (const id of ids) {
      if (selected) next.add(id);
      else next.delete(id);
    }
    onSelectionChange(next);
  }

  return (
    <Table label="Events">
      <thead>
        <tr>
          <Th className="w-11 pr-0 pl-4">
            <Checkbox
              checked={allSelected}
              hideLabel
              indeterminate={selectedHere > 0 && !allSelected}
              label="Select all events shown"
              onChange={(selected) => toggle(events.map((event) => event.id), selected)}
            />
          </Th>
          <Th>Event</Th>
          <Th className="hidden w-28 sm:table-cell">Received</Th>
          <Th className="hidden w-24 md:table-cell">Reached</Th>
          <Th className="w-31 sm:w-32">Status</Th>
        </tr>
      </thead>
      <tbody>
        {events.map((event) => (
          <Row className="relative" key={event.id} selected={selectedIds.has(event.id)}>
            <Td className="relative z-1 pr-0 pl-4">
              <Checkbox
                checked={selectedIds.has(event.id)}
                hideLabel
                label={`Select ${event.type} from ${event.source}`}
                onChange={(selected) => toggle([event.id], selected)}
              />
            </Td>
            <Td>
              <button
                className="block w-full cursor-pointer truncate text-left font-mono text-ui font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-foreground"
                onClick={() => onOpen(event)}
                title={event.type}
                type="button"
              >
                {event.type}
              </button>
              <p className="truncate text-ui text-muted-foreground">
                <span className="sm:hidden">
                  <Time iso={event.receivedAt} />
                  {" from "}
                </span>
                {event.source}
              </p>
            </Td>
            <Td className="hidden text-ui text-muted-foreground sm:table-cell">
              <Time iso={event.receivedAt} />
            </Td>
            <Td className="hidden text-ui text-muted-foreground tabular-nums md:table-cell">{describeProgress(event)}</Td>
            <Td>
              <StatusBadge status={getMostUrgentStatus(event.deliveries)} />
            </Td>
          </Row>
        ))}
      </tbody>
    </Table>
  );
}
