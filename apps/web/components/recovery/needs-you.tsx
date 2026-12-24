"use client";

import { ATTENTION_PER_PAGE, MAX_ATTENTION_ITEMS, type AttemptResult, type AttentionGroup, type AttentionItem, type AttentionPage } from "@relaymark/shared";
import Link from "next/link";
import { useRef, useState } from "react";
import { getEventHref } from "@/components/dashboard/find-events";
import { Intro, panel, Part } from "@/components/dashboard/intro";
import { LoadFailure, RetryButton } from "@/components/dashboard/load-failure";
import { getTitle, OpenedEvent, useEventDetails } from "@/components/dashboard/opened-event";
import { SimulatedTag } from "@/components/events/simulated-tag";
import { SourceGlyph } from "@/components/events/source-kinds";
import { describeResult } from "@/components/events/types";
import { Button, ButtonLink } from "@/components/ui/button";
import { SidePanel } from "@/components/ui/dialog";
import { Alert, LoadMore } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icon";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { formatCount, formatNumber } from "@/lib/format";
import { explainFailure } from "@/lib/send-request";
import { LIVE_MS, useLive } from "@/lib/use-live";
import { ResendButton } from "./resend-button";

const countDeliveries = (amount: number) => formatCount(amount, "delivery", "deliveries");

// Where to look first. Relaymark only knows the answer, not what is behind it.
function getAdvice(result: AttemptResult): string {
  if (result.kind === "no-response") return "No answer came back. Check that it is running and that its address is right, then resend.";
  const { status } = result;
  if (status === 401 || status === 403) return "It turned the event away. Check that it has the right signing secret, then resend.";
  if (status === 404 || status === 405 || status === 410) return "Nothing takes events at this address. Correct the address, then resend.";
  if (status === 429) return "It got more than it could take. Resend once it is less busy.";
  if (status >= 500) return "It got the event, but something in it broke. Its log for that time says what. Fix it, then resend.";
  if (status >= 400) return "It got the event, but did not accept it. Its log for that time says why. Fix it, then resend.";
  return "It sent the event on to another address, and Relaymark does not follow. Use the final address, then resend.";
}

const getDestinationHref = (id: string) => `/dashboard/destinations/${id}`;

function Reason({ children }: { children: string }) {
  return (
    <span className="flex min-w-0 items-start gap-1.5 text-ui font-medium text-attention">
      <Icon className="mt-0.75 shrink-0" name="alert" size={14} />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </span>
  );
}

// One destination: what stopped it, what to do, and the way to send everything.
function Group({ group, isOnly, onSent }: { group: AttentionGroup; isOnly: boolean; onSent: () => void }) {
  const { destinationId, destination, isDestinationEnabled, deliveries, reasons, incidentIds } = group;
  const [incidentId] = incidentIds;
  const [main] = reasons;
  return (
    <li className="flex flex-col gap-4 border-t px-4 py-4 first:border-t-0 sm:px-5 md:flex-row md:items-center md:gap-8">
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-baseline gap-2 text-sm font-medium">
          <Link className="truncate underline-offset-4 hover:underline" href={getDestinationHref(destinationId)}>
            {destination}
          </Link>
          <span className="shrink-0 font-normal text-muted-foreground tabular-nums">{countDeliveries(deliveries)}</span>
        </p>
        <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
          {reasons.map(({ result, deliveries: amount }) => (
            <li key={describeResult(result)}>
              <Reason>{`${describeResult(result)}${reasons.length > 1 ? `, ${formatNumber(amount)} times` : ""}`}</Reason>
            </li>
          ))}
        </ul>
        <p className="mt-1.5 max-w-[68ch] text-ui text-pretty text-muted-foreground">
          {isDestinationEnabled ? main && getAdvice(main.result) : "This destination is disabled, so nothing is sent to it. Enable it first, then resend."}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {incidentId && (
          <ButtonLink className="max-md:-ml-2.5" href={incidentIds.length === 1 ? `/dashboard/incidents/${incidentId}` : "/dashboard/incidents"} size="sm" variant="ghost">
            {incidentIds.length === 1 ? "See the incident" : `See its ${incidentIds.length} incidents`}
          </ButtonLink>
        )}
        {isDestinationEnabled ? (
          <ResendButton
            aria-label={`Resend ${countDeliveries(deliveries)} to ${destination}`}
            onSent={onSent}
            selection={{ filter: { destinationId, status: "needs-you" } }}
            size={isOnly ? undefined : "sm"}
            variant={isOnly ? "primary" : undefined}
          >
            Resend {formatNumber(deliveries)}
          </ResendButton>
        ) : (
          <ButtonLink href={getDestinationHref(destinationId)} size="sm">
            Go to destination
          </ButtonLink>
        )}
      </div>
    </li>
  );
}

interface ItemProps {
  item: AttentionItem;
  onOpen: (item: AttentionItem) => void;
  onSent: () => void;
}

function Item({ item, onOpen, onSent }: ItemProps) {
  const { deliveryId, eventId, summary, type, kind, source, isSimulated, receivedAt, destination, isDestinationEnabled, attempts, lastAttemptAt, result } = item;
  const title = summary ?? type;
  return (
    <li className="group/item relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-t px-4 py-3 transition-colors duration-100 first:border-t-0 hover:bg-background sm:px-5 @3xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_8.5rem_auto]">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="shrink-0 text-muted-foreground" title={source}>
          <SourceGlyph className="size-3.5" kind={kind} />
        </span>
        <div className="min-w-0">
          <Link
            className={cx(
              "block truncate text-ui font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-foreground",
              !summary && "font-mono",
            )}
            href={getEventHref({ id: eventId })}
            onClick={(click) => {
              if (click.metaKey || click.ctrlKey || click.shiftKey) return;
              click.preventDefault();
              onOpen(item);
            }}
            prefetch={false}
            title={title}
          >
            {title}
          </Link>
          <p className="flex items-center gap-2 text-xs/5 text-muted-foreground">
            <span className={cx("truncate", summary && "font-mono")}>{summary ? type : source}</span>
            {isSimulated && <SimulatedTag />}
          </p>
        </div>
      </div>
      <div className="min-w-0 @max-3xl:col-start-1 @max-3xl:pl-6">
        <p className="text-ui wrap-anywhere text-soft-foreground">{result ? describeResult(result) : "No answer was saved"}</p>
        <p className="text-xs/5 text-muted-foreground">
          {destination}, {formatCount(attempts, "try", "tries")}
          <span className="@3xl:hidden">
            , last <Time iso={lastAttemptAt ?? receivedAt} isShort withDate="if-not-today" />
          </span>
        </p>
      </div>
      <p className="text-ui text-muted-foreground @max-3xl:hidden">
        {lastAttemptAt && (
          <>
            Last try <Time iso={lastAttemptAt} isShort withDate="if-not-today" />
          </>
        )}
      </p>
      <div className="relative z-1 @max-3xl:col-start-2 @max-3xl:row-span-2 @max-3xl:row-start-1">
        {isDestinationEnabled ? (
          <ResendButton aria-label={`Resend ${title} to ${destination}`} onSent={onSent} selection={{ deliveryIds: [deliveryId] }} size="sm">
            Resend
          </ResendButton>
        ) : (
          <span className="px-1 text-ui text-muted-foreground">Disabled</span>
        )}
      </div>
    </li>
  );
}

function Loading() {
  return (
    <div aria-label="Loading what needs you" className="animate-pulse" role="status">
      <div className="h-9 w-80 max-w-full rounded-lg bg-muted" />
      <div className="mt-4 h-4 w-112 max-w-full rounded bg-muted" />
      <div className="mt-12 h-32 rounded-2xl bg-muted" />
      <div className="mt-12 h-72 rounded-2xl bg-muted" />
    </div>
  );
}

// Every delivery that Relaymark gave up on, and what can be done about it.
export function NeedsYou() {
  const [limit, setLimit] = useState(ATTENTION_PER_PAGE);
  const { data, isOld, failure, retry } = useLive<AttentionPage>(`/api/attention?limit=${limit}`, LIVE_MS);
  // Kept while the panel slides away.
  const [openedId, setOpenedId] = useState<string>();
  const [isOpen, setIsOpen] = useState(false);
  const details = useEventDetails(openedId);
  const list = useRef<HTMLUListElement>(null);

  if (!data) return failure ? <LoadFailure failure={failure} onRetry={retry} /> : <Loading />;
  const { items, groups, total } = data;
  const sendable = groups.filter((group) => group.isDestinationEnabled).reduce((sum, { deliveries }) => sum + deliveries, 0);
  const opened = details.isOld ? undefined : details.data;
  const known = items.find(({ eventId }) => eventId === openedId);

  return (
    <>
      {failure && (
        <div className="mb-6">
          <Alert action={<RetryButton failure={failure} onRetry={retry} size="sm" />} title={explainFailure(failure).title} tone="waiting">
            This may not be the latest. We keep trying.
          </Alert>
        </div>
      )}
      {total === 0 ? (
        <Intro actions={<ButtonLink href="/dashboard/events">See all events</ButtonLink>} rest="Relaymark takes care of the rest." title="Nothing needs you.">
          Every event has arrived, or is still being sent or retried. One that Relaymark has to give up on shows here, with the reason and a way to
          send it again.
        </Intro>
      ) : (
        <>
          <Intro
            actions={
              groups.length > 1 &&
              sendable > 0 && (
                <ResendButton onSent={retry} selection={{ filter: { status: "needs-you" } }} variant="primary">
                  Resend all {formatNumber(sendable)}
                </ResendButton>
              )
            }
            title={`${countDeliveries(total)} ${total === 1 ? "needs" : "need"} you.`}
          >
            Relaymark kept trying, and has stopped. Nothing is lost, because every event is saved. Fix what stopped {total === 1 ? "it" : "them"}, then resend.
          </Intro>
          <Part title={total === 1 ? "What stopped it" : "What stopped them"}>
            <ul className={panel}>
              {groups.map((group) => (
                <Group group={group} isOnly={groups.length === 1} key={group.destinationId} onSent={retry} />
              ))}
            </ul>
          </Part>
          <Part title="What did not arrive">
            <div className="@container">
              <ul aria-label="Deliveries that need you" className={cx(panel, "outline-none")} ref={list} tabIndex={-1}>
                {items.map((item) => (
                  <Item
                    item={item}
                    key={item.deliveryId}
                    onOpen={({ eventId }) => {
                      setOpenedId(eventId);
                      setIsOpen(true);
                    }}
                    onSent={() => {
                      retry();
                      // Its row goes away. Whoever pressed it with a key stays in the list.
                      list.current?.focus({ preventScroll: true });
                    }}
                  />
                ))}
              </ul>
            </div>
            <div className="mt-3 px-1">
              <LoadMore
                busy={isOld}
                noun="deliveries"
                onLoadMore={() => setLimit(Math.min(limit + ATTENTION_PER_PAGE, MAX_ATTENTION_ITEMS))}
                shown={items.length}
                total={total}
              />
            </div>
          </Part>
        </>
      )}
      <SidePanel onClose={() => setIsOpen(false)} open={isOpen} title={getTitle(opened ?? known)}>
        {openedId && <OpenedEvent details={details} key={openedId} onOpen={({ id }) => setOpenedId(id)} />}
      </SidePanel>
    </>
  );
}
