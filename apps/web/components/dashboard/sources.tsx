"use client";

import Link from "next/link";
import { use, useMemo } from "react";
import { SourceMark } from "@/components/events/source-kinds";
import { ButtonLink } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Icon } from "@/components/ui/icon";
import { DragHandle, SortableList } from "@/components/ui/sortable-list";
import { Time } from "@/components/ui/time";
import { formatCount, formatNumber } from "@/lib/format";
import { EventsOf } from "./event-panel";
import { Facts } from "./facts";
import { Intro, Part } from "./intro";
import { NotHere } from "./not-here";
import { DashboardPage } from "./page";
import { SampleTag } from "./sample-tag";
import type { DashboardEvent, DashboardSource } from "./workspace/types";
import { useWorkspace } from "./workspace/workspace";

const HOURS = 24;
const HOUR = 3_600_000;

// How busy it was each hour, drawn small.
function Rhythm({ events, latest }: { events: DashboardEvent[]; latest: number }) {
  const hours = Array.from({ length: HOURS }, () => 0);
  for (const { receivedAt } of events) {
    const hour = HOURS - 1 - Math.floor((latest - Date.parse(receivedAt)) / HOUR);
    if (hours[hour] !== undefined) hours[hour] += 1;
  }
  const highest = Math.max(1, ...hours);
  return (
    <span aria-hidden="true" className="flex h-6 w-24 items-end gap-[2px]">
      {hours.map((count, index) => (
        <span className="min-h-px flex-1 rounded-[1px] bg-control/55" key={index} style={{ height: `${(count / highest) * 100}%` }} />
      ))}
    </span>
  );
}

function Connection({ source }: { source: DashboardSource }) {
  return source.isConnected ? (
    <span className="inline-flex items-center gap-1.5 text-ui text-muted-foreground">
      <Icon name="check" size={14} />
      Connected
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-ui font-medium text-waiting">
      <Icon name="clock" size={14} />
      Not connected
    </span>
  );
}

function SourceRow({ source }: { source: DashboardSource }) {
  const { events } = useWorkspace();
  const own = events.filter(({ sourceId }) => sourceId === source.id);
  const [last] = own;
  return (
    <div className="relative flex h-18 items-center gap-4 border-b bg-card pr-3 pl-4 transition-colors duration-150 group-last/row:border-b-0 hover:bg-background sm:pr-4 sm:pl-5">
      <SourceMark className="size-9" kind={source.kind} />
      <div className="min-w-0 flex-1">
        <p className="flex text-sm font-medium">
          <Link className="truncate after:absolute after:inset-0 focus-visible:-outline-offset-2" draggable={false} href={`/dashboard/sources/${source.id}`}>
            {source.name}
          </Link>
        </p>
        <p className="truncate text-ui text-muted-foreground">
          {!source.isConnected ? (
            "Showing samples"
          ) : last ? (
            <>
              Last event <Time iso={last.receivedAt} isShort withDate="if-not-today" />
              <span className="max-md:hidden">, {last.summary}</span>
            </>
          ) : (
            "No events yet"
          )}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-6 max-lg:hidden">
        <Rhythm events={own} latest={Date.parse(events[0]?.receivedAt ?? "")} />
        <span className="w-10 text-right text-ui tabular-nums">{formatNumber(own.length)}</span>
      </div>
      <div className="shrink-0 sm:w-30">
        {source.isSample ? <SampleTag /> : <Connection source={source} />}
      </div>
      <DragHandle className="relative z-1 -mx-1 max-sm:hidden" />
    </div>
  );
}

export function Sources() {
  const { sources, reorderSources } = useWorkspace();
  const waiting = sources.filter(({ isConnected }) => !isConnected);
  return (
    <>
      <Intro
        actions={
          waiting.length > 0 && (
            <ButtonLink fullLoad href="/setup/connect" variant="primary">
              Finish connecting
            </ButtonLink>
          )
        }
        rest={waiting.length > 0 ? `${waiting.length} still to connect.` : "All connected."}
        title={`${formatCount(sources.length, "source")}.`}
      >
        The services that send you events. Drag them into the order you like; the overview follows it.
      </Intro>
      <div className="mt-9 rounded-2xl border [&_li]:overflow-hidden [&_li]:rounded-none [&_li:first-child]:rounded-t-2xl [&_li:last-child]:rounded-b-2xl [&_ul]:gap-0">
        <SortableList items={sources.map((source) => ({ ...source, label: source.name }))} label="Sources" onReorder={reorderSources}>
          {(source) => <SourceRow source={source} />}
        </SortableList>
      </div>
    </>
  );
}

export function SourcePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { sources, events } = useWorkspace();
  const source = sources.find((each) => each.id === id);
  const own = useMemo(() => events.filter(({ sourceId }) => sourceId === id), [events, id]);
  if (!source) return <NotHere href="/dashboard/sources" label="All sources" title="This source is not here" />;
  const types = [...new Set(own.map(({ type }) => type))];

  return (
    <DashboardPage parent={{ href: "/dashboard/sources", label: "Sources" }} title={source.name}>
      <div className="mb-4 flex items-center gap-3">
        <SourceMark kind={source.kind} />
        {source.isSample && <SampleTag />}
      </div>
      <Intro
        actions={
          !source.isConnected && (
            <ButtonLink fullLoad href="/setup/connect" variant="primary">
              Finish connecting
            </ButtonLink>
          )
        }
        title={source.name}
      >
        {source.isSample
          ? "This one is made up, so you can see how several sources look together."
          : "Every event it sends is saved the moment it arrives, before anything else happens."}
      </Intro>
      <Facts
        items={[
          { label: "Connection", value: <Connection source={source} /> },
          { label: "Events in 24 hours", value: formatNumber(own.length) },
          { label: "Kinds of event", value: types.length },
          { label: "Last event", value: own[0] ? <Time iso={own[0].receivedAt} isShort withDate="if-not-today" /> : "None yet" },
        ]}
      />
      {source.address && (
        <Part title="Its address">
          <div className="flex items-center gap-2 rounded-xl border bg-background p-1.5 pl-4">
            <code className="min-w-0 flex-1 truncate font-mono text-xs/5" title={source.address}>
              {source.address}
            </code>
            <CopyButton text={source.address} variant="secondary" />
          </div>
        </Part>
      )}
      <Part title="Its events">
        <EventsOf events={own} />
      </Part>
    </DashboardPage>
  );
}
