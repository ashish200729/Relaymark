import type { AttemptResult, TestResult } from "@relaymark/shared";
import { describeResult, isSuccess } from "@/components/events/types";
import { Icon } from "@/components/ui/icon";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { formatDuration } from "@/lib/format";
import { panel } from "./intro";

// What someone can do about it.
function adviseOn(result: AttemptResult, isTestApp: boolean): string {
  if (isSuccess(result)) return "It works. Events can go here.";
  if (isTestApp) return "This is how you told it to answer.";
  if (result.kind === "no-response") return "Check that the app is running and that the address is right.";
  const { status } = result;
  if (status >= 300 && status < 400) return "It sent us to another address, and webhooks are not forwarded. Use the final address.";
  if (status === 401 || status === 403) return "It did not let us in. Allow requests to this address without signing in.";
  if (status === 404 || status === 410) return "The server answers, but there is nothing at this address. Check the path.";
  if (status === 405) return "The server answers, but does not take POST requests here. Check the path.";
  if (status >= 500) return "The app received it and then had an error. Its own log says why.";
  return "The app refused it. Its answer below may say why.";
}

// What came back from the last test, and what it means.
export function TestAnswer({ test: { at, durationMs, result }, isTestApp = false }: { test: TestResult; isTestApp?: boolean }) {
  const hasWorked = isSuccess(result);
  return (
    <div className={panel}>
      <div className="flex gap-3 px-4 py-3.5">
        <span
          className={cx(
            "flex size-5 shrink-0 items-center justify-center rounded-full",
            hasWorked ? "bg-primary text-primary-foreground" : "bg-attention-surface text-attention",
          )}
        >
          <Icon name={hasWorked ? "check" : "close"} size={12} />
        </span>
        <div className="min-w-0 flex-1 text-ui">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <p className="font-medium">{describeResult(result)}</p>
            <p className="text-muted-foreground tabular-nums">
              <Time iso={at} isShort withDate="if-not-today" />, {formatDuration(durationMs)}
            </p>
          </div>
          <p className="mt-0.5 text-pretty text-muted-foreground">{adviseOn(result, isTestApp)}</p>
        </div>
      </div>
      {result.kind === "response" && result.body.trim() && (
        <pre className="max-h-40 scroll-fade overflow-auto border-t bg-background px-4 py-3 font-mono text-xs/5 wrap-anywhere whitespace-pre-wrap">
          {result.body}
        </pre>
      )}
    </div>
  );
}
