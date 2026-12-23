"use client";

import { SOURCE_KINDS } from "@relaymark/shared";
import { RouteMap } from "@/components/events/route-map";
import { useSetup } from "./setup-provider";

// Draws the setup as it is being typed.
export function SetupMap() {
  const { setup, draft } = useSetup();

  return (
    <section aria-label="Your setup" className="enter-far w-full max-w-md rounded-2xl bg-card p-6 shadow-float max-lg:hidden">
      <RouteMap
        app={{ name: draft.usesTestApp ? "Test app" : draft.appName.trim(), isReady: setup.app !== null }}
        projectName={draft.projectName.trim()}
        sources={SOURCE_KINDS.filter((kind) => draft.kinds.includes(kind)).map(
          (kind) => setup.sources.find((source) => source.kind === kind) ?? { kind, isConnected: false },
        )}
      />
    </section>
  );
}
