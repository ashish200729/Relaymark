"use client";

import type { Destination, DestinationHealth } from "@relaymark/shared";
import { useState } from "react";
import { SimulatedTag } from "@/components/events/simulated-tag";
import { describeResult, isSuccess } from "@/components/events/types";
import { useDestinationHealth } from "@/components/overview/destination-health";
import { Button, IconButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icon";
import { Menu } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { formatCount, formatNumber } from "@/lib/format";
import { explainFailure } from "@/lib/send-request";
import { AddDestination } from "./add-destination";
import { ConnectionRow, type StateWords } from "./connection-row";
import { DeleteDialog } from "./delete-dialog";
import { getPlaygroundApps } from "./find-routes";
import { Intro, panel, Part } from "./intro";
import { useInstantSave } from "./use-save";
import { useWorkspace } from "./workspace/workspace";

// What its real deliveries say comes first. A test counts only while it is newer.
export function getDestinationState({ isEnabled, lastTest }: Destination, health?: DestinationHealth): StateWords {
  if (!isEnabled) return { label: "Disabled", icon: "pause", tone: "quiet" };
  const { needsYou = 0, retrying = 0, lastAnswer } = health ?? {};
  if (needsYou > 0) return { label: `${formatNumber(needsYou)} ${needsYou === 1 ? "needs" : "need"} you`, icon: "alert", tone: "attention" };
  if (retrying > 0) return { label: `${formatNumber(retrying)} retrying`, icon: "retry", tone: "waiting" };
  if (lastAnswer && isSuccess(lastAnswer.result) && !(lastTest && lastTest.at > lastAnswer.at)) {
    return { label: "Last delivery worked", icon: "check", tone: "quiet" };
  }
  if (!lastTest) return { label: "Not tested yet", icon: "flask", tone: "quiet" };
  return isSuccess(lastTest.result)
    ? { label: "Last test worked", icon: "check", tone: "quiet" }
    : { label: "Last test failed", icon: "alert", tone: "attention" };
}

export function DestinationMark({ destination }: { destination: Destination }) {
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-muted text-soft-foreground">
      <Icon name={destination.url === null ? "flask" : "app"} />
    </span>
  );
}

interface DeleteDestinationProps {
  destination: Destination | undefined;
  onClose: () => void;
  leaveTo?: string;
}

export function DeleteDestination({ destination, onClose, leaveTo }: DeleteDestinationProps) {
  const { remove } = useWorkspace();
  return (
    <DeleteDialog item={destination} onClose={onClose} onDelete={(id) => remove(`/api/destinations/${id}`, leaveTo)}>
      Nothing more is sent to it, and events that wait for it are not sent either. They stay saved. Your sources and your other destinations stay as they are. To stop it for a while, disable it
      instead.
    </DeleteDialog>
  );
}

const checking: StateWords = { label: "Checking…", icon: "clock", tone: "quiet" };

interface DestinationRowProps {
  destination: Destination;
  // Made by the playground.
  isSimulated?: boolean;
  getState: (destination: Destination) => StateWords;
  onDelete: () => void;
}

function DestinationRow({ destination, isSimulated = false, getState, onDelete }: DestinationRowProps) {
  const { change, test, testing } = useWorkspace();
  const showToast = useToast();
  const { id, name, url } = destination;
  const [isEnabled, setIsEnabled] = useInstantSave(destination.isEnabled, async (next) => {
    const { failure } = await change("PATCH", `/api/destinations/${id}`, { isEnabled: next });
    return failure;
  });
  const isTesting = testing.has(id);

  async function runTest() {
    const answer = await test(destination);
    if (answer.failure) {
      const { title, advice } = explainFailure(answer.failure);
      return showToast({ title, description: advice, isProblem: true });
    }
    const { result } = answer.data;
    showToast({ title: `${name}: ${describeResult(result)}`, isProblem: !isSuccess(result) });
  }

  return (
    <ConnectionRow
      actions={
        <>
          <span className="mr-1 max-md:hidden">
            <Button busyLabel="Testing…" onClick={runTest} size="sm" state={isTesting ? "busy" : "idle"}>
              Send test
            </Button>
          </span>
          <Menu
            items={[
              { label: isTesting ? "Testing…" : "Send test", icon: "send", disabled: isTesting, onSelect: runTest },
              isEnabled
                ? { label: "Disable", icon: "pause", onSelect: () => setIsEnabled(false) }
                : { label: "Enable", icon: "check", onSelect: () => setIsEnabled(true) },
              { label: "Delete", icon: "trash", tone: "danger", startsGroup: true, onSelect: onDelete },
            ]}
            label={`Actions for ${name}`}
            trigger={(props) => <IconButton {...props} icon="more" label={`More for ${name}`} />}
          />
        </>
      }
      detail={url ?? "Our test app"}
      href={`/dashboard/destinations/${id}`}
      isEnabled={isEnabled}
      mark={<DestinationMark destination={destination} />}
      name={name}
      state={getState({ ...destination, isEnabled })}
      tag={isSimulated && <SimulatedTag />}
    />
  );
}

export function Destinations() {
  const { sources, destinations: all } = useWorkspace();
  const testApps = getPlaygroundApps(sources, all);
  const destinations = all.filter((destination) => !testApps.includes(destination));
  const health = useDestinationHealth();
  const getState = (destination: Destination) => (health.isLoading ? checking : getDestinationState(destination, health.find(destination.id)));
  // Counted, so every new one starts with an empty form.
  const [adding, setAdding] = useState({ times: 0, isOpen: false });
  const [deletingId, setDeletingId] = useState<string>();
  const add = (
    <Button icon="plus" onClick={() => setAdding({ times: adding.times + 1, isOpen: true })} variant="primary">
      Add destination
    </Button>
  );

  return (
    <>
      {destinations.length === 0 ? (
        <div className={panel}>
          <EmptyState action={add} title="No destinations yet">
            A destination is an app that needs your events. Without a server, you can start with our test app.
          </EmptyState>
        </div>
      ) : (
        <>
          <Intro
            actions={add}
            rest={destinations.length > 1 ? "Each gets its own copy." : undefined}
            title={`${formatCount(destinations.length, "destination")}.`}
          >
            The apps that need your events. One that is slow or down never holds up the others.
          </Intro>
          <ul aria-label="Destinations" className={`mt-9 ${panel}`}>
            {destinations.map((destination) => (
              <li className="group/row" key={destination.id}>
                <DestinationRow destination={destination} getState={getState} onDelete={() => setDeletingId(destination.id)} />
              </li>
            ))}
          </ul>
        </>
      )}
      {testApps.length > 0 && (
        <Part
          end={<p className="text-ui text-muted-foreground">They answer the way you choose.</p>}
          title="From the playground"
        >
          <ul aria-label="From the playground" className={panel}>
            {testApps.map((destination) => (
              <li className="group/row" key={destination.id}>
                <DestinationRow destination={destination} getState={getState} isSimulated onDelete={() => setDeletingId(destination.id)} />
              </li>
            ))}
          </ul>
        </Part>
      )}
      <AddDestination key={adding.times} onClose={() => setAdding((current) => ({ ...current, isOpen: false }))} open={adding.isOpen} />
      <DeleteDestination destination={all.find(({ id }) => id === deletingId)} onClose={() => setDeletingId(undefined)} />
    </>
  );
}
