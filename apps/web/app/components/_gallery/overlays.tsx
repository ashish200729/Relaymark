"use client";

import { useState } from "react";
import { AttemptHistory } from "@/components/events/attempt-history";
import { RangeFilter } from "@/components/dashboard/range-filter";
import { WorkspaceProvider } from "@/components/dashboard/workspace/workspace";
import { StatusBadge } from "@/components/events/status-badge";
import { ResendDialog, type Question } from "@/components/recovery/resend-dialog";
import { Button } from "@/components/ui/button";
import { DetailsList } from "@/components/ui/details-list";
import { Dialog, SidePanel } from "@/components/ui/dialog";
import { Menu } from "@/components/ui/menu";
import { Time } from "@/components/ui/time";
import { useToast } from "@/components/ui/toast";
import { connections } from "./dashboard";
import { paymentEvent } from "./sample-events";
import { Example, Section } from "./section";

const question: Question = {
  selection: { filter: {} },
  preview: { deliveries: 1_214, events: 1_020, destinations: [{ id: "orders", name: "Orders", deliveries: 1_020 }, { id: "emails", name: "Emails", deliveries: 194 }], disabled: 12 },
  onAnswer: () => {},
};

export function Overlays() {
  const [open, setOpen] = useState<"dialog" | "panel" | "resend">();
  const [range, setRange] = useState<{ from?: string; until?: string }>({});
  const showToast = useToast();
  const close = () => setOpen(undefined);
  const failed = paymentEvent.deliveries[0];

  return (
    <Section id="overlays" title="Pop-ups">
      <Example
        title="Dialog, side panel, menu and message"
        note="Escape closes each one and returns you to the button you pressed. On phones the dialog rises from the bottom."
      >
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setOpen("dialog")}>Remove app</Button>
          <Button onClick={() => setOpen("panel")}>Open event</Button>
          <Button onClick={() => setOpen("resend")}>Resend many</Button>
          <RangeFilter {...range} onChange={setRange} />
          <Menu
            align="start"
            items={[
              { label: "Resend", icon: "retry", onSelect: () => showToast({ title: "Sample: resend chosen" }) },
              { label: "Pause deliveries", icon: "pause", onSelect: () => showToast({ title: "Sample: pause chosen" }) },
              { label: "Remove app", icon: "trash", tone: "danger", onSelect: () => setOpen("dialog") },
            ]}
            label="App actions"
            trigger={(props) => (
              <Button {...props}>
                App actions
              </Button>
            )}
          />
          <Button
            onClick={() =>
              showToast({ title: "14 events resent to Orders", description: "All of them were delivered." })
            }
          >
            Show message
          </Button>
        </div>
      </Example>

      <Dialog
        description="New events will stop going to Orders. Events already saved stay here, and your other apps are not affected."
        footer={
          <>
            <Button onClick={close}>Keep Orders</Button>
            <Button onClick={close} variant="danger">
              Remove Orders
            </Button>
          </>
        }
        onClose={close}
        open={open === "dialog"}
        title="Remove Orders?"
      />
      {/* It says how long each destination is tried again. */}
      <WorkspaceProvider connections={connections} email="" isSample projectName="Juniper Goods" sourceOrder={[]}>
        <ResendDialog onClose={close} onSend={() => Promise.resolve(undefined)} question={open === "resend" ? question : undefined} />
      </WorkspaceProvider>
      {failed && (
        <SidePanel
          footer={
            <Button icon="retry" onClick={close} variant="primary">
              Resend to Orders
            </Button>
          }
          onClose={close}
          open={open === "panel"}
          title="checkout.session.completed"
        >
          <DetailsList
            items={[
              { label: "Status", value: <StatusBadge status={failed.status} /> },
              { label: "Source", value: paymentEvent.source },
              { label: "Received", value: <Time iso={paymentEvent.receivedAt} withDate /> },
              { label: "Event ID", value: <span className="font-mono text-ui">evt_1QYb2nLkdIwHu7ix4c0mVt9e</span> },
              { label: "Note", value: undefined },
            ]}
          />
          <h3 className="mt-6 mb-1 text-sm font-medium">Tries</h3>
          <AttemptHistory attempts={failed.attempts} />
        </SidePanel>
      )}
    </Section>
  );
}
