"use client";

import type { ReplayPreview, ReplaySelection } from "@relaymark/shared";
import { useState } from "react";
import { useSubmit } from "@/components/dashboard/use-save";
import { useWorkspace } from "@/components/dashboard/workspace/workspace";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FailureAlert } from "@/components/ui/failure-alert";
import { formatCount, formatHours, formatNumber } from "@/lib/format";
import type { RequestFailure } from "@/lib/send-request";

export interface Question {
  selection: ReplaySelection;
  preview: ReplayPreview;
  onAnswer: (isSent: boolean) => void;
}

interface ResendDialogProps {
  // The dialog is open while there is something to ask.
  question?: Question;
  onSend: (selection: ReplaySelection) => Promise<RequestFailure | undefined>;
  onClose: (isSent: boolean) => void;
}

const countDeliveries = (amount: number) => formatCount(amount, "delivery", "deliveries");

function LeftOut({ amount }: { amount: number }) {
  return (
    <p className="mt-3 text-ui text-pretty text-muted-foreground">
      {amount === 1 ? "1 more is" : `${formatNumber(amount)} more are`} left out, because the destination is disabled. Enable it to resend{" "}
      {amount === 1 ? "it" : "them"}.
    </p>
  );
}

// Says exactly what is about to be sent, and where.
export function ResendDialog({ question, onSend, onClose }: ResendDialogProps) {
  // What it said stays while the dialog fades away.
  const [last, setLast] = useState(question);
  if (question && question !== last) setLast(question);
  const { state, failure, submit, reset } = useSubmit();
  const { destinations: all } = useWorkspace();
  if (!last) return null;
  const { deliveries, events, destinations, disabled } = last.preview;
  const times = new Set(all.filter(({ id }) => destinations.some((each) => each.id === id)).map(({ retryHours }) => retryHours));
  const [hours] = times;
  const howLong = hours && times.size === 1 ? formatHours(hours) : "as long as its destination is set to";

  async function confirm() {
    if (!question || !(await submit(() => onSend(question.selection)))) return;
    reset();
    onClose(true);
  }

  if (deliveries === 0) {
    return (
      <Dialog
        footer={
          <>
            <Button onClick={() => onClose(false)}>Close</Button>
            <ButtonLink href="/dashboard/destinations" onClick={() => onClose(false)} variant="primary">
              Go to destinations
            </ButtonLink>
          </>
        }
        onClose={() => onClose(false)}
        open={question !== undefined}
        title="Nothing can be sent yet"
      >
        <p className="text-sm text-pretty text-soft-foreground">
          {countDeliveries(disabled)} {disabled === 1 ? "is" : "are"} for a disabled destination. Enable it first, then resend.
        </p>
      </Dialog>
    );
  }
  return (
    <Dialog
      footer={
        <>
          <Button onClick={() => onClose(false)}>Cancel</Button>
          {/* Nothing is left to confirm once it is on its way out. */}
          <Button busyLabel="Sending…" onClick={() => void confirm()} state={state === "done" ? "busy" : state} variant="primary">
            Resend {formatNumber(deliveries)}
          </Button>
        </>
      }
      onClose={() => onClose(false)}
      open={question !== undefined}
      title={`Resend ${countDeliveries(deliveries)}?`}
    >
      <p className="text-sm text-pretty text-soft-foreground">
        {deliveries === 1 ? "It belongs" : "They belong"} to {formatCount(events, "event")}. {deliveries === 1 ? "It goes" : "They go"} out now, a few
        at a time. What already arrived is left alone. If one fails again, Relaymark keeps trying for {howLong}, and needs you only after that.
      </p>
      <ul className="mt-4 max-h-60 scroll-fade overflow-y-auto rounded-xl border text-sm">
        {destinations.map(({ id, name, deliveries: amount }) => (
          <li className="flex items-baseline justify-between gap-4 border-t px-3.5 py-2.5 first:border-t-0" key={id}>
            <span className="min-w-0 truncate font-medium">{name}</span>
            <span className="shrink-0 text-muted-foreground tabular-nums">{countDeliveries(amount)}</span>
          </li>
        ))}
      </ul>
      {disabled > 0 && <LeftOut amount={disabled} />}
      {question && <FailureAlert failure={failure} />}
    </Dialog>
  );
}
