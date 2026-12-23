import { lt, sql } from "drizzle-orm";
import type { Database } from "./client.ts";
import { rateLimits } from "./schema.ts";

export interface RateLimit {
  max: number;
  windowSeconds: number;
}

// Counts one attempt and says how long to wait if there were too many. It is a
// single statement, so attempts made at the same moment are all counted.
export async function countAttempt(
  db: Database,
  key: string,
  { max, windowSeconds }: RateLimit,
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const windowEnd = sql`now() + make_interval(secs => ${windowSeconds})`;
  const hasEnded = sql`${rateLimits.resetsAt} <= now()`;

  const [attempt] = await db
    .insert(rateLimits)
    .values({ key, count: 1, resetsAt: windowEnd })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${hasEnded} then 1 else ${rateLimits.count} + 1 end`,
        resetsAt: sql`case when ${hasEnded} then ${windowEnd} else ${rateLimits.resetsAt} end`,
      },
    })
    .returning({
      count: rateLimits.count,
      secondsLeft: sql<number>`ceil(extract(epoch from ${rateLimits.resetsAt} - now()))::int`,
    });
  if (!attempt) throw new Error("The attempt was not counted");

  // A new window is a good moment to clear out the finished ones.
  if (attempt.count === 1) await db.delete(rateLimits).where(lt(rateLimits.resetsAt, sql`now()`));

  return { allowed: attempt.count <= max, retryAfterSeconds: attempt.secondsLeft };
}
