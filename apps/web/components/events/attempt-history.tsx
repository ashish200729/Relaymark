import { Icon, type IconName } from "@/components/ui/icon";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { formatDuration } from "@/lib/format";
import { describeResult, isSuccess, type ShownAttempt } from "./types";

function getWaitBefore(attempt: ShownAttempt, previous: ShownAttempt | undefined): string | undefined {
  // Without its length, nobody knows when the one before ended.
  if (!previous || previous.durationMs === null) return undefined;
  const previousEnd = Date.parse(previous.startedAt) + previous.durationMs;
  return formatDuration(Math.max(0, Date.parse(attempt.startedAt) - previousEnd));
}

type Look = "worked" | "failed" | "sending" | "planned";

const looks: Record<Look, { label: string; icon: IconName; className: string }> = {
  worked: { label: "Worked", icon: "check", className: "bg-primary text-primary-foreground" },
  failed: { label: "Failed", icon: "close", className: "bg-attention-surface text-attention" },
  sending: { label: "On its way", icon: "send", className: "bg-muted text-soft-foreground" },
  planned: { label: "Planned", icon: "clock", className: "border border-dashed border-control text-muted-foreground" },
};

function Mark({ look }: { look: Look }) {
  const { label, icon, className } = looks[look];
  return (
    <span className={cx("mt-0.5 flex size-5 items-center justify-center rounded-full", className)}>
      <Icon name={icon} size={12} />
      <span className="sr-only">{label}</span>
    </span>
  );
}

const row = "grid grid-cols-[1.5rem_1fr] gap-x-2.5 py-3";

function AttemptRow({ attempt, first, waited }: { attempt: ShownAttempt; first: ShownAttempt; waited: string | undefined }) {
  const { number, startedAt, durationMs, result, isManual } = attempt;
  const body = result?.kind === "response" ? result.body : "";

  return (
    <li className={row}>
      <Mark look={!result ? "sending" : isSuccess(result) ? "worked" : "failed"} />
      <div className="min-w-0 text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p className="font-medium text-pretty">{describeResult(result)}</p>
          <p className="text-ui text-muted-foreground">
            <Time iso={startedAt} near={first.startedAt} />
          </p>
        </div>
        <p className="text-ui text-muted-foreground tabular-nums">
          Try {number}
          {isManual && ", resent by hand"}
          {durationMs !== null && `, took ${formatDuration(durationMs)}`}
          {waited && !isManual && `, after waiting ${waited}`}
        </p>
        {body && (
          <details className="group mt-1.5">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded text-ui font-medium text-soft-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
              <Icon className="transition-transform duration-150 group-open:rotate-90" name="chevronRight" size={12} />
              What came back
            </summary>
            <pre className="mt-1.5 max-h-60 scroll-fade overflow-auto rounded-lg bg-muted p-3 font-mono text-xs/5 wrap-anywhere whitespace-pre-wrap">
              {body}
            </pre>
          </details>
        )}
      </div>
    </li>
  );
}

// Newest first: what happens next, then the latest answer, because that is what
// someone fixing a problem looks for.
export function AttemptHistory({ attempts, nextAttemptAt }: { attempts: ShownAttempt[]; nextAttemptAt?: string | null }) {
  const [first] = attempts;
  if (!first) {
    return <p className="text-sm text-muted-foreground">Not tried yet.</p>;
  }
  return (
    <ol className="divide-y">
      {nextAttemptAt && (
        <li className={row}>
          <Mark look="planned" />
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
            <p className="text-muted-foreground">Try {attempts.length + 1} is planned</p>
            <p className="text-ui text-muted-foreground">
              <Time iso={nextAttemptAt} near={first.startedAt} />
            </p>
          </div>
        </li>
      )}
      {attempts
        .map((attempt, index) => (
          <AttemptRow attempt={attempt} first={first} key={attempt.number} waited={getWaitBefore(attempt, attempts[index - 1])} />
        ))
        .reverse()}
    </ol>
  );
}
