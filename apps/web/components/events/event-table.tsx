import Link from "next/link";
import { Checkbox } from "@/components/ui/checkbox";
import { Row, Td, Th } from "@/components/ui/table";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { RouteStatus } from "./route-mark";
import { SimulatedTag } from "./simulated-tag";
import { SourceGlyph } from "./source-kinds";
import type { EventSummary } from "./types";

interface EventTableProps<Event extends EventSummary> {
  events: Event[];
  // Leave it out for a list that is only for reading.
  selection?: {
    ids: ReadonlySet<string>;
    // An event that cannot be selected gets no checkbox.
    canSelect?: (event: Event) => boolean;
    onChange: (ids: Set<string>) => void;
  };
  openedId?: string;
  // For a few rows that need no explaining. Screen readers still hear it.
  hidesHeader?: boolean;
  // Every event has an address, so it can open in a new tab too.
  getHref: (event: Event) => string;
  onOpen?: (event: Event) => void;
}

// What happened comes first, in plain words. It fits the space it is given:
// beside an opened event it keeps only what is needed to choose the next one.
export function EventTable<Event extends EventSummary>({ events, selection, openedId, hidesHeader = false, getHref, onOpen }: EventTableProps<Event>) {
  const selectedIds = selection?.ids ?? new Set<string>();
  const canSelect = selection?.canSelect ?? (() => true);
  const selectable = events.filter(canSelect);
  const selectedHere = selectable.filter((event) => selectedIds.has(event.id)).length;
  const allSelected = selectable.length > 0 && selectedHere === selectable.length;

  function toggle(ids: string[], selected: boolean) {
    const next = new Set(selectedIds);
    for (const id of ids) {
      if (selected) next.add(id);
      else next.delete(id);
    }
    selection?.onChange(next);
  }

  return (
    <div className="@container">
      <table aria-label="Events" className="w-full table-fixed border-collapse">
        <thead className={cx(hidesHeader && "[&_th]:h-0 [&_th]:py-0 [&_th]:text-[0px] [&_th]:leading-[0]")}>
          <tr>
            {selection && (
              <Th className="w-11 pr-0 pl-4 sm:pl-5">
                <Checkbox
                  checked={allSelected}
                  hideLabel
                  indeterminate={selectedHere > 0 && !allSelected}
                  label="Select all events shown"
                  onChange={(selected) => toggle(selectable.map((event) => event.id), selected)}
                />
              </Th>
            )}
            <Th className={cx(!selection && "pl-4 sm:pl-5")}>What happened</Th>
            <Th className="hidden w-60 @3xl:table-cell">Event</Th>
            <Th className="w-31 @3xl:w-34">Status</Th>
            <Th className="hidden w-32 pr-5 text-right @xl:table-cell">Received</Th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => {
            const isSelected = selectedIds.has(event.id) && canSelect(event);
            return (
              <Row
                className={cx("group/event relative", hidesHeader && "first:border-t-0")}
                data-event={event.id}
                key={event.id}
                selected={isSelected || event.id === openedId}
              >
                {selection && (
                  <Td
                    className={cx(
                      "relative z-1 pr-0 pl-4 transition-opacity duration-150 sm:pl-5",
                      selectedHere === 0 && "pointer-fine:opacity-40 pointer-fine:group-hover/event:opacity-100 focus-within:opacity-100!",
                    )}
                  >
                    {canSelect(event) && (
                      <Checkbox
                        checked={isSelected}
                        hideLabel
                        label={`Select ${event.summary ?? event.type} from ${event.source}`}
                        onChange={(selected) => toggle([event.id], selected)}
                      />
                    )}
                  </Td>
                )}
                <Td className={cx(!selection && "pl-4 sm:pl-5")}>
                  <div className="flex items-center gap-2.5">
                    {event.kind && (
                      <span className="shrink-0 text-muted-foreground" title={event.source}>
                        <SourceGlyph className="size-3.5" kind={event.kind} />
                      </span>
                    )}
                    <div className="min-w-0">
                      <Link
                        aria-current={event.id === openedId || undefined}
                        className={cx(
                          "block truncate text-ui font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-foreground",
                          !event.summary && "font-mono",
                        )}
                        href={getHref(event)}
                        onClick={(click) => {
                          if (!onOpen || click.metaKey || click.ctrlKey || click.shiftKey) return;
                          click.preventDefault();
                          onOpen(event);
                        }}
                        prefetch={false}
                        title={event.summary ?? event.type}
                      >
                        {event.summary ?? event.type}
                      </Link>
                      <p className="flex gap-2 text-xs/5 text-muted-foreground @3xl:hidden">
                        <span className={cx("truncate", event.summary && "font-mono")}>{event.summary ? event.type : event.source}</span>
                        {event.isSimulated && <SimulatedTag />}
                        <span className="@xl:hidden">
                          <Time iso={event.receivedAt} isShort withDate="if-not-today" />
                        </span>
                      </p>
                    </div>
                  </div>
                </Td>
                <Td className="hidden font-mono text-xs text-muted-foreground @3xl:table-cell">
                  <span className="flex items-center gap-2">
                    <span className="truncate">{event.type}</span>
                    {event.isSimulated && <SimulatedTag />}
                  </span>
                </Td>
                <Td>
                  <RouteStatus deliveries={event.deliveries} />
                </Td>
                <Td className="hidden pr-5 text-right text-ui text-muted-foreground @xl:table-cell">
                  <Time iso={event.receivedAt} withDate="if-not-today" />
                </Td>
              </Row>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
