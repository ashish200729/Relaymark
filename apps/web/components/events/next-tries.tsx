import type { NextTries as Tries } from "@relaymark/shared";
import { Time } from "@/components/ui/time";

// What happens if nobody does anything: when the next try is, and until when
// Relaymark goes on. The same words wherever something is being retried.
export function NextTries({ nextAttemptAt, triesUntil }: Partial<Tries>) {
  return (
    <>
      {nextAttemptAt && (
        <>
          Next try at <Time iso={nextAttemptAt} withDate="if-not-today" />.{" "}
        </>
      )}
      Relaymark keeps trying
      {triesUntil && (
        <>
          {" "}
          until <Time iso={triesUntil} isShort withDate="if-not-today" />, and needs you only after that
        </>
      )}
      .
    </>
  );
}
