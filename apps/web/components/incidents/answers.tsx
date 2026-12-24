import type { IncidentReason } from "@relaymark/shared";
import { panel } from "@/components/dashboard/intro";
import { describeResult } from "@/components/events/types";
import { Icon } from "@/components/ui/icon";
import { formatCount } from "@/lib/format";

// What came back when it failed, the most common first.
export function Answers({ reasons, affected }: { reasons: IncidentReason[]; affected: number }) {
  if (reasons.length === 0) {
    return <p className="text-ui text-muted-foreground">Relaymark stopped before an answer came, so nobody knows what it was.</p>;
  }
  const total = reasons.reduce((sum, { deliveries }) => sum + deliveries, 0);
  return (
    <>
      <ul className={panel}>
        {reasons.map(({ result, deliveries }, index) => {
          const body = result.kind === "response" ? result.body : "";
          return (
            <li className="border-t px-4 py-3 text-ui first:border-t-0" key={describeResult(result)}>
              <div className="flex items-baseline justify-between gap-4">
                <p className="min-w-0 font-medium text-pretty">{describeResult(result)}</p>
                <p className="shrink-0 text-muted-foreground tabular-nums">{formatCount(deliveries, "event")}</p>
              </div>
              {body && (
                <details className="group mt-1.5" open={index === 0}>
                  <summary className="touch-target inline-flex cursor-pointer list-none items-center gap-1 rounded font-medium text-soft-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                    <Icon className="transition-transform duration-150 group-open:rotate-90" name="chevronRight" size={12} />
                    The latest answer
                  </summary>
                  <pre className="mt-1.5 max-h-40 scroll-fade overflow-auto rounded-lg bg-muted p-3 font-mono text-xs/5 wrap-anywhere whitespace-pre-wrap" tabIndex={0}>
                    {body}
                  </pre>
                </details>
              )}
            </li>
          );
        })}
      </ul>
      {total > affected && <p className="mt-2 text-xs text-muted-foreground">An event can fail for more than one reason, so these can add up to more.</p>}
    </>
  );
}
