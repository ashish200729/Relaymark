"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { SetupProgress } from "./setup-progress";

const neverChanges = () => () => {};

// The page can be seen a moment before its script has loaded. Anything typed in
// that moment would be lost, so nothing can be typed or pressed until then.
export function SetupMain({ children }: { children: ReactNode }) {
  const isReady = useSyncExternalStore(neverChanges, () => true, () => false);

  return (
    <main className="mx-auto w-full flex-1 px-5 pt-6 pb-8 sm:max-w-[30rem] lg:pt-[7vh]" inert={!isReady}>
      <SetupProgress />
      {children}
    </main>
  );
}
