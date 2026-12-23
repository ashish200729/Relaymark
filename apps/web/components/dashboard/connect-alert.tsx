import { getSourceName } from "@/components/events/source-kinds";
import { ButtonLink } from "@/components/ui/button";
import type { DashboardSource } from "./workspace/types";

const list = new Intl.ListFormat("en");

// Setting up is not an emergency, so this stays quiet.
export function ConnectAlert({ sources }: { sources: DashboardSource[] }) {
  const waiting = sources.filter(({ isConnected }) => !isConnected);
  if (waiting.length === 0) return null;
  return (
    <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl border border-dashed border-border-strong py-3 pr-3 pl-5 text-ui">
      <p className="text-soft-foreground">
        <span className="font-medium text-foreground">{list.format(waiting.map(getSourceName))}</span>{" "}
        {waiting.length === 1 ? "is" : "are"} not connected yet.
      </p>
      <ButtonLink fullLoad href="/setup/connect" size="sm">
        Finish connecting
      </ButtonLink>
    </div>
  );
}
