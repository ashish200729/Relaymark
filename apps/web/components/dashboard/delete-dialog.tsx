"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FailureAlert } from "@/components/ui/failure-alert";
import type { RequestFailure } from "@/lib/send-request";
import { useSubmit } from "./use-save";

interface DeleteDialogProps {
  // What is about to be deleted. The dialog is open while there is something.
  item: { id: string; name: string } | undefined;
  onDelete: (id: string) => Promise<RequestFailure | undefined>;
  onClose: () => void;
  // What will stop working.
  children: ReactNode;
}

export function DeleteDialog({ item, onDelete, onClose, children }: DeleteDialogProps) {
  // Its name stays while the dialog fades away.
  const [last, setLast] = useState(item);
  if (item && item !== last) setLast(item);
  const { state, failure, submit, reset } = useSubmit();

  return (
    <Dialog
      footer={
        <>
          <Button onClick={onClose}>Keep it</Button>
          <Button
            busyLabel="Deleting…"
            onClick={async () => {
              if (!item || !(await submit(() => onDelete(item.id)))) return;
              reset();
              onClose();
            }}
            // Nothing is left to confirm once it is on its way out.
            state={state === "done" ? "busy" : state}
            variant="danger"
          >
            Delete
          </Button>
        </>
      }
      onClose={onClose}
      open={item !== undefined}
      title={`Delete ${last?.name ?? ""}?`}
    >
      <p className="text-sm text-pretty text-soft-foreground">{children}</p>
      {item && <FailureAlert failure={failure} />}
    </Dialog>
  );
}
