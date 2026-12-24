import { ButtonLink } from "@/components/ui/button";
import { lacksSecret } from "./sources";
import type { DashboardSource } from "./workspace/types";

const list = new Intl.ListFormat("en");

// Setting up is not an emergency, so this stays quiet.
export function ConnectAlert({ sources }: { sources: DashboardSource[] }) {
  const waiting = sources.filter((source) => source.isEnabled && lacksSecret(source));
  const [first] = waiting;
  if (!first) return null;
  return (
    <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl border border-dashed border-border-strong py-3 pr-3 pl-5 text-ui">
      <p className="text-soft-foreground">
        <span className="font-medium text-foreground">{list.format(waiting.map(({ name }) => name))}</span>{" "}
        {waiting.length === 1 ? "needs its signing secret." : "need their signing secrets."}
      </p>
      <ButtonLink href={waiting.length === 1 ? `/dashboard/sources/${first.id}` : "/dashboard/sources"} size="sm">
        Finish setting up
      </ButtonLink>
    </div>
  );
}
