import { Icon } from "@/components/ui/icon";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { formatDuration } from "@/lib/format";
import { describeResult, isSuccess, type Attempt } from "./types";

function getWaitBefore(attempt: Attempt, previous: Attempt | undefined): string | undefined {
  if (!previous) return undefined;
  const previousEnd = Date.parse(previous.startedAt) + previous.durationMs;
  return formatDuration(Date.parse(attempt.startedAt) - previousEnd);
}

function AttemptRow({ attempt, waited }: { attempt: Attempt; waited: string | undefined }) {
  const succeeded = isSuccess(attempt.result);
  const body = attempt.result.kind === "response" ? attempt.result.body : "";

  return (
    <li className="grid grid-cols-[1.5rem_1fr] gap-x-2.5 py-3">
      <span
        className={cx(
          "mt-0.5 flex size-5 items-center justify-center rounded-full",
          succeeded ? "bg-primary text-primary-foreground" : "bg-attention-surface text-attention",
        )}
      >
        <Icon name={succeeded ? "check" : "close"} size={12} />
        <span className="sr-only">{succeeded ? "Worked" : "Failed"}</span>
      </span>
      <div className="min-w-0 text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p className="font-medium">{describeResult(attempt.result)}</p>
          <p className="text-ui text-muted-foreground">
            <Time iso={attempt.startedAt} />
          </p>
        </div>
        <p className="text-ui text-muted-foreground tabular-nums">
          Try {attempt.number}, took {formatDuration(attempt.durationMs)}
          {waited && `, after waiting ${waited}`}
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

// Newest first: the latest answer is what someone fixing a problem looks for.
export function AttemptHistory({ attempts }: { attempts: Attempt[] }) {
  if (attempts.length === 0) {
    return <p className="text-sm text-muted-foreground">Not tried yet. The first try starts within seconds.</p>;
  }
  return (
    <ol className="divide-y">
      {attempts
        .map((attempt, index) => (
          <AttemptRow attempt={attempt} key={attempt.number} waited={getWaitBefore(attempt, attempts[index - 1])} />
        ))
        .reverse()}
    </ol>
  );
}
