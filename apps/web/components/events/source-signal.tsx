import { isReady, MAX_EVENT_BYTES, MAX_PROJECT_BYTES, type RefusalReason, type Source } from "@relaymark/shared";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { Time } from "@/components/ui/time";
import { cx } from "@/lib/cx";
import { formatBytes } from "@/lib/format";
import { sourceNames } from "./source-kinds";

const reasons: Record<RefusalReason, (service: string) => string> = {
  // GitHub does not show a secret again, so there is nothing to copy.
  "bad-signature": (service) =>
    `its signature does not match this secret. ${service === "GitHub" ? "Save the same secret here and in GitHub" : `Copy the secret from ${service} again`}`,
  malformed: () => "it was not an event we can read",
  "too-big": () => `it was larger than ${formatBytes(MAX_EVENT_BYTES)}`,
  full: () => `this project has used all of its ${formatBytes(MAX_PROJECT_BYTES)}`,
};

// What we have heard from a source. This is how someone finds out that a secret
// is wrong, because the service itself often says nothing.
export function SourceSignal({ source }: { source: Source }) {
  const { kind, isConnected, lastRefusal } = source;
  const service = kind === "custom" ? "the service" : sourceNames[kind];

  let content: ReactNode;
  if (lastRefusal) {
    content = (
      <>
        <Icon className="mt-0.5 shrink-0" name="alert" size={14} />
        <span>
          We refused an event at <Time iso={lastRefusal.at} isShort withDate="if-not-today" />, because{" "}
          {reasons[lastRefusal.reason](service)}.
        </span>
      </>
    );
  } else if (isConnected) {
    content = (
      <>
        <Icon className="mt-0.5 shrink-0" name="check" size={14} />
        <span>Events are arriving.</span>
      </>
    );
  } else if (isReady(source)) {
    content = (
      <>
        <Icon className="mt-0.5 shrink-0" name="clock" size={14} />
        <span>Waiting for the first event. This changes by itself when it arrives.</span>
      </>
    );
  }
  return (
    <p className={cx("flex min-h-5 gap-2 text-ui text-pretty", lastRefusal ? "text-attention" : "text-muted-foreground")} role="status">
      {content}
    </p>
  );
}
