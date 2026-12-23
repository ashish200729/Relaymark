"use client";

import { getSetupStep } from "@relaymark/shared";
import { useState } from "react";
import { getSourceName } from "@/components/events/source-kinds";
import { Button, ButtonLink } from "@/components/ui/button";
import { DrawnCheck } from "@/components/ui/icon";
import { Tabs } from "@/components/ui/tabs";
import { cx } from "@/lib/cx";
import { useSave, useSetup } from "./setup-provider";
import { SourcePanel } from "./source-panel";
import { StepFooter, StepHeading } from "./step";

function ConnectedMark({ isConnected }: { isConnected: boolean }) {
  return (
    <span
      className={cx(
        "grid size-4 place-items-center rounded-full border transition-colors duration-300",
        isConnected ? "border-primary bg-primary text-primary-foreground" : "border-dashed border-control",
      )}
    >
      <DrawnCheck drawn={isConnected} size={11} />
      <span className="sr-only">{isConnected ? "connected" : "not connected"}</span>
    </span>
  );
}

export function ConnectStep() {
  const { setup } = useSetup();
  const { state, goTo, finish } = useSave();
  const { sources } = setup;
  const waiting = sources.filter(({ isConnected }) => !isConnected);
  // Until someone chooses, or when their choice was removed, the first source
  // that still needs connecting is open.
  const [chosenId, setChosenId] = useState<string>();
  const open = sources.find(({ id }) => id === chosenId) ?? waiting[0] ?? sources[0];
  const isDone = getSetupStep(setup) === "done";

  // Goes to the next source, or to the button once none are left.
  function moveOn(finishedId: string) {
    const next = waiting.find(({ id }) => id !== finishedId);
    setChosenId(next?.id ?? finishedId);
    document.getElementById(next ? `sources-${next.id}` : "connect-continue")?.focus();
  }

  return (
    <div className="enter">
      <StepHeading title="Point them at Relaymark">These addresses are not live yet. Checks use a sample.</StepHeading>
      {open && (
        <Tabs
          id="sources"
          label="Sources"
          onChange={setChosenId}
          tabs={sources.map((source) => ({
            value: source.id,
            label: getSourceName(source),
            mark: <ConnectedMark isConnected={source.isConnected} />,
          }))}
          value={open.id}
        >
          {/* All of them stay, so nothing typed is lost, and the tallest sets the height. */}
          <div className="grid">
            {sources.map((source) => (
              <div
                className={cx("col-start-1 row-start-1 min-w-0", source.id === open.id ? "enter" : "invisible")}
                key={source.id}
              >
                <SourcePanel onConnected={() => moveOn(source.id)} source={source} />
              </div>
            ))}
          </div>
        </Tabs>
      )}
      <p className="sr-only" role="status">
        {sources.length - waiting.length} of {sources.length} connected
      </p>
      <StepFooter>
        {isDone ? (
          <span />
        ) : (
          <ButtonLink className="-ml-4" href="/setup/sources" size="field" variant="ghost">
            Back
          </ButtonLink>
        )}
        <Button
          busyLabel="Opening…"
          id="connect-continue"
          onClick={() => (isDone ? finish() : goTo("/setup/app"))}
          size="field"
          state={state}
          variant="primary"
        >
          {isDone ? "Go to your events" : "Continue"}
        </Button>
      </StepFooter>
    </div>
  );
}
