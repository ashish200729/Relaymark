"use client";

import type { Destination, DestinationHealth, TestResult } from "@relaymark/shared";
import Link from "next/link";
import { panel } from "@/components/dashboard/intro";
import { TestAnswer } from "@/components/dashboard/test-answer";
import { describeResult, isSuccess } from "@/components/events/types";
import { Icon } from "@/components/ui/icon";
import { Row, Td, Th } from "@/components/ui/table";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { formatCount, formatDuration } from "@/lib/format";
import { LIVE_MS, useLive } from "@/lib/use-live";

// How every destination is doing, for a page that is not the overview.
export function useDestinationHealth() {
  const { data, failure } = useLive<DestinationHealth[]>("/api/destinations/health", LIVE_MS);
  return {
    // Not known yet, so nothing should be claimed.
    isLoading: !data && !failure,
    find: (destinationId: string) => data?.find(({ id }) => id === destinationId),
  };
}

// Rounded down, so it is 100% only when every try was accepted.
const formatAccepted = ({ accepted, tries }: DestinationHealth) => `${Math.floor((accepted / tries) * 100)}%`;
const describeTries = ({ accepted, tries }: DestinationHealth) => `${accepted} of ${formatCount(tries, "try", "tries")}`;

function LastAnswer({ answer: { at, result } }: { answer: TestResult }) {
  const hasWorked = isSuccess(result);
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
      <Icon className={cx("shrink-0", !hasWorked && "text-waiting")} name={hasWorked ? "check" : "close"} size={14} />
      <span className={cx("truncate", !hasWorked && "font-medium text-waiting")} title={describeResult(result)}>
        {describeResult(result)}
      </span>
      <span className="shrink-0">
        <Time iso={at} isShort withDate="if-not-today" />
      </span>
    </span>
  );
}

// The same for one destination, with what it said.
export function HealthSummary({ health }: { health: DestinationHealth | undefined }) {
  if (!health?.lastAnswer) {
    return (
      <p className="rounded-2xl border border-dashed border-border-strong px-4 py-5 text-center text-ui text-muted-foreground">
        No deliveries in the last 24 hours.
      </p>
    );
  }
  const facts = [
    { label: "Accepted", value: formatAccepted(health), note: describeTries(health) },
    { label: "Typical answer", value: health.typicalMs === null ? "None" : formatDuration(health.typicalMs), note: health.typicalMs === null ? "it never answered" : "half came faster" },
  ];
  return (
    <div className="flex flex-col gap-3">
      <dl className={cx("grid grid-cols-2", panel)}>
        {facts.map(({ label, value, note }) => (
          <div className="border-l px-4 py-3.5 first:border-l-0" key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-2 tabular-nums">
              <span className="text-lg font-medium">{value}</span>
              <span className="text-xs text-muted-foreground">{note}</span>
            </dd>
          </div>
        ))}
      </dl>
      <TestAnswer test={health.lastAnswer} />
    </div>
  );
}

interface HealthTableProps {
  destinations: Destination[];
  health: DestinationHealth[];
}

// What each destination really answered in the last 24 hours.
export function HealthTable({ destinations, health }: HealthTableProps) {
  return (
    <div className={cx("@container", panel)}>
      <table aria-label="Destination health" className="w-full table-fixed border-collapse text-ui">
        <thead>
          <tr>
            <Th className="pl-4 sm:pl-5">Destination</Th>
            <Th className="w-28 @2xl:w-48">Accepted</Th>
            <Th className="hidden w-36 @2xl:table-cell">Typical answer</Th>
            <Th className="hidden w-64 pr-5 @2xl:table-cell">Last answer</Th>
          </tr>
        </thead>
        <tbody>
          {destinations.map(({ id, name, url, isEnabled }) => {
            const found = health.find((each) => each.id === id);
            const answered = found?.lastAnswer ? { ...found, lastAnswer: found.lastAnswer } : undefined;
            return (
              <Row className="relative" key={id}>
                <Td className="pl-4 sm:pl-5">
                  <div className="flex items-center gap-2.5">
                    <Icon className="shrink-0 text-muted-foreground" name={url === null ? "flask" : "app"} />
                    <div className="min-w-0">
                      <Link
                        className="block truncate font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-foreground"
                        href={`/dashboard/destinations/${id}`}
                        title={name}
                      >
                        {name}
                      </Link>
                      {answered && (
                        <div className="@2xl:hidden">
                          <LastAnswer answer={answered.lastAnswer} />
                        </div>
                      )}
                    </div>
                  </div>
                </Td>
                {answered ? (
                  <>
                    <Td className="tabular-nums">
                      <span className="font-medium">{formatAccepted(answered)}</span>
                      <span className="block text-xs text-muted-foreground @2xl:ml-2 @2xl:inline @2xl:text-ui">{describeTries(answered)}</span>
                    </Td>
                    <Td className="hidden text-muted-foreground tabular-nums @2xl:table-cell">
                      {answered.typicalMs === null ? "No answer" : formatDuration(answered.typicalMs)}
                    </Td>
                    <Td className="hidden pr-5 @2xl:table-cell">
                      <LastAnswer answer={answered.lastAnswer} />
                    </Td>
                  </>
                ) : (
                  <Td className="pr-5 text-muted-foreground" colSpan={3}>
                    {isEnabled ? "No deliveries in 24 hours" : "Disabled"}
                  </Td>
                )}
              </Row>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
