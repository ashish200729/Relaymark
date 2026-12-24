"use client";

import { needsSecret } from "@relaymark/shared";
import { useState } from "react";
import { SimulatedTag } from "@/components/events/simulated-tag";
import { SourceMark } from "@/components/events/source-kinds";
import { Button, IconButton } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { EmptyState } from "@/components/ui/feedback";
import { Menu } from "@/components/ui/menu";
import { DragHandle, SortableList } from "@/components/ui/sortable-list";
import { useToast } from "@/components/ui/toast";
import { formatCount, formatNames } from "@/lib/format";
import { AddSource } from "./add-source";
import { ConnectionRow, type StateWords } from "./connection-row";
import { DeleteDialog } from "./delete-dialog";
import { Intro, panel, Part } from "./intro";
import { getDestinationsFor } from "./find-routes";
import { useInstantSave } from "./use-save";
import type { DashboardSource } from "./workspace/types";
import { useWorkspace } from "./workspace/workspace";

export const lacksSecret = ({ kind, hasSecret }: DashboardSource) => needsSecret(kind) && !hasSecret;

export function getSourceState(source: DashboardSource): StateWords {
  if (!source.isEnabled) return { label: "Disabled", icon: "pause", tone: "quiet" };
  if (lacksSecret(source)) return { label: "Needs its secret", icon: "clock", tone: "waiting" };
  if (source.lastRefusal) return { label: "Refused an event", icon: "alert", tone: "attention" };
  return source.isConnected
    ? { label: "Receiving", icon: "check", tone: "quiet" }
    : { label: "No events yet", icon: "clock", tone: "quiet" };
}

export function DeleteSource({ source, onClose, leaveTo }: { source: DashboardSource | undefined; onClose: () => void; leaveTo?: string }) {
  const { remove } = useWorkspace();
  return (
    <DeleteDialog item={source} onClose={onClose} onDelete={(id) => remove(`/api/sources/${id}`, leaveTo)}>
      Its webhook address stops working at once, and cannot be brought back. Events that already arrived stay.{" "}
      {source?.kind === "stripe" && "Those that are not delivered yet can no longer be signed, so your app may refuse them. "}
      To stop it for a while, disable it instead.
    </DeleteDialog>
  );
}

function SourceRow({ source, onDelete }: { source: DashboardSource; onDelete: () => void }) {
  const { destinations, change } = useWorkspace();
  const showToast = useToast();
  const { id, kind, name, address, isSimulated } = source;
  const [isEnabled, setIsEnabled] = useInstantSave(source.isEnabled, async (next) => {
    const { failure } = await change("PATCH", `/api/sources/${id}`, { isEnabled: next });
    return failure;
  });
  const names = getDestinationsFor(source, destinations).map((destination) => destination.name);

  async function copyAddress() {
    const isCopied = await navigator.clipboard.writeText(address).then(
      () => true,
      () => false,
    );
    showToast(isCopied ? { title: `Copied the address of ${name}` } : { title: "Couldn’t copy the address", isProblem: true });
  }

  return (
    <ConnectionRow
      actions={
        <>
          {!isSimulated && (
            <span className="mr-1 max-md:hidden">
              <CopyButton label="Copy URL" text={address} variant="secondary" />
            </span>
          )}
          <Menu
            items={[
              ...(isSimulated ? [] : [{ label: "Copy URL", icon: "copy" as const, onSelect: copyAddress }]),
              isEnabled
                ? { label: "Disable", icon: "pause", onSelect: () => setIsEnabled(false) }
                : { label: "Enable", icon: "check", onSelect: () => setIsEnabled(true) },
              { label: "Delete", icon: "trash", tone: "danger", startsGroup: true, onSelect: onDelete },
            ]}
            label={`Actions for ${name}`}
            trigger={(props) => <IconButton {...props} icon="more" label={`More for ${name}`} />}
          />
          {!isSimulated && <DragHandle className="max-sm:hidden" />}
        </>
      }
      detail={names.length > 0 ? `Goes to ${formatNames(names, "destination")}` : "Goes nowhere yet"}
      href={`/dashboard/sources/${id}`}
      isEnabled={isEnabled}
      mark={<SourceMark kind={kind} />}
      name={name}
      state={getSourceState({ ...source, isEnabled })}
      tag={isSimulated && <SimulatedTag />}
    />
  );
}

export function Sources() {
  const { sources: all, reorderSources } = useWorkspace();
  const sources = all.filter(({ isSimulated }) => !isSimulated);
  const simulated = all.filter(({ isSimulated }) => isSimulated);
  // Counted, so every new one starts with an empty form.
  const [adding, setAdding] = useState({ times: 0, isOpen: false });
  const [deletingId, setDeletingId] = useState<string>();
  const add = (
    <Button icon="plus" onClick={() => setAdding({ times: adding.times + 1, isOpen: true })} variant="primary">
      Add source
    </Button>
  );
  const waiting = sources.filter((source) => source.isEnabled && lacksSecret(source)).length;

  return (
    <>
      {sources.length === 0 ? (
        <div className={panel}>
          <EmptyState action={add} title="No sources yet">
            A source is a service that sends you events, such as Stripe. Each one gets an address of its own.
          </EmptyState>
        </div>
      ) : (
        <>
          <Intro
            actions={add}
            rest={waiting > 0 ? `${waiting} ${waiting === 1 ? "needs its" : "need their"} signing secret.` : undefined}
            title={`${formatCount(sources.length, "source")}.`}
          >
            The services that send you events. Each one has a webhook address of its own.
          </Intro>
          <div className="mt-9 rounded-2xl border [&_li]:overflow-hidden [&_li]:rounded-none [&_li:first-child]:rounded-t-2xl [&_li:last-child]:rounded-b-2xl [&_ul]:gap-0">
            <SortableList items={sources.map((source) => ({ ...source, label: source.name }))} label="Sources" onReorder={reorderSources}>
              {(source) => <SourceRow onDelete={() => setDeletingId(source.id)} source={source} />}
            </SortableList>
          </div>
        </>
      )}
      {simulated.length > 0 && (
        <Part
          end={<p className="text-ui text-muted-foreground">Their events only go to test apps.</p>}
          title="From the playground"
        >
          <ul aria-label="From the playground" className={panel}>
            {simulated.map((source) => (
              <li className="group/row" key={source.id}>
                <SourceRow onDelete={() => setDeletingId(source.id)} source={source} />
              </li>
            ))}
          </ul>
        </Part>
      )}
      <AddSource key={adding.times} onClose={() => setAdding((current) => ({ ...current, isOpen: false }))} open={adding.isOpen} />
      <DeleteSource onClose={() => setDeletingId(undefined)} source={all.find(({ id }) => id === deletingId)} />
    </>
  );
}
