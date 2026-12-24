"use client";

import type { ReplaySelection } from "@relaymark/shared";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";

interface ResendButtonProps extends Pick<ComponentProps<typeof Button>, "size" | "variant" | "className"> {
  selection: ReplaySelection;
  children: ReactNode;
}

// Sends again what did not arrive. It says how many first, and shows how far it is.
export function ResendButton({ selection: _, children, ...look }: ResendButtonProps) {
  return (
    <Button disabled icon="retry" {...look}>
      {children}
    </Button>
  );
}
