const MINUTE = 60;
const HOUR = 60 * MINUTE;

// How long to wait after each failure, in seconds. The last one repeats.
const WAITS = [10, 30, MINUTE, 5 * MINUTE, 15 * MINUTE, 30 * MINUTE, HOUR, 2 * HOUR];
const LONGEST = 2 * HOUR;
// From here on a wait is up to 20% shorter or longer, so everything that failed
// during an outage does not come back at the same moment.
const FIRST_SPREAD = 4;
const SPREAD = 0.2;

export interface Failure {
  // How many attempts were made since the start or the last replay, this one included.
  attempts: number;
  firstAttemptAt: Date;
  now: Date;
  retryHours: number;
  // What the app asked for.
  retryAfterSeconds?: number;
  random?: () => number;
}

// When to try again, or nothing when the time to keep trying is over. There is
// always a last attempt right at the end of it.
export function getNextAttempt({
  attempts,
  firstAttemptAt,
  now,
  retryHours,
  retryAfterSeconds = 0,
  random = Math.random,
}: Failure): Date | undefined {
  const endsAt = firstAttemptAt.getTime() + retryHours * HOUR * 1_000;
  if (now.getTime() >= endsAt) return undefined;

  const step = Math.min(attempts, WAITS.length) - 1;
  const spread = step < FIRST_SPREAD ? 1 : 1 + (random() * 2 - 1) * SPREAD;
  const wait = Math.max((WAITS[step] ?? LONGEST) * spread, Math.min(retryAfterSeconds, LONGEST));
  return new Date(Math.min(now.getTime() + wait * 1_000, endsAt));
}
