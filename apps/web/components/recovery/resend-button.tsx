"use client";

import type { ReplaySelection } from "@relaymark/shared";
import { useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useReplays } from "./replays";

interface ResendButtonProps extends Pick<ComponentProps<typeof Button>, "size" | "variant" | "className" | "aria-label"> {
  selection: ReplaySelection;
  // Once the server has it, for a page that wants to show the change at once.
  onSent?: () => void;
  children: ReactNode;
}

// Sends again what did not arrive. More than one is counted and confirmed first.
// How far it is shows at the bottom of the page, and stays there on every page.
export function ResendButton({ selection, onSent, children, ...look }: ResendButtonProps) {
  const { resend } = useReplays();
  const [isBusy, setIsBusy] = useState(false);

  async function handleClick() {
    setIsBusy(true);
    const isSent = await resend(selection);
    setIsBusy(false);
    if (isSent) onSent?.();
  }

  return (
    <Button busyLabel="Sending…" icon="retry" {...look} onClick={() => void handleClick()} state={isBusy ? "busy" : "idle"}>
      {children}
    </Button>
  );
}
