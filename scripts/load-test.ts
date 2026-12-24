// Sends 100 events in 10 seconds to a running copy of Relaymark, some of them
// twice, then checks that every event it accepted can be read back and reaches its
// destinations. It opens a shop of its own, so it touches nobody's data.
//   pnpm load-test [events] [seconds] [address]
import { setTimeout as wait } from "node:timers/promises";
import { EVENTS_PER_PAGE, type EventPage } from "@relaymark/shared";
import { createRandom } from "@relaymark/shared/samples";
import { makeMoments, openShop } from "./lib/shop.ts";

const [amount = "100", seconds = "10", webUrl = process.env.WEB_URL ?? "http://localhost:3000"] = process.argv.slice(2);
const events = Number(amount);
const gapMs = (Number(seconds) * 1_000) / events;
// Services send an event again when an answer gets lost.
const SENT_TWICE = 10;

const shop = await openShop(webUrl);
const requests = makeMoments(createRandom(Date.now()), events).map((moment) => ({ kind: moment.kind, request: shop.sign(moment) }));

const accepted = new Set<string>();
const durations: number[] = [];
let refused = 0;
let duplicates = 0;

async function send({ kind, request }: (typeof requests)[number]): Promise<void> {
  const startedAt = performance.now();
  const answer = await shop.send(kind, request).catch(() => undefined);
  durations.push(performance.now() - startedAt);
  if (!answer) refused += 1;
  else if (answer.duplicate) duplicates += 1;
  if (answer) accepted.add(answer.id);
}

const startedAt = performance.now();
const sending: Promise<void>[] = [];
for (const [index, each] of requests.entries()) {
  await wait(Math.max(0, startedAt + index * gapMs - performance.now()));
  sending.push(send(each));
  if (index % SENT_TWICE === 0) sending.push(send(each));
}
await Promise.all(sending);
const tookSeconds = (performance.now() - startedAt) / 1_000;

// The worker is given a while to finish.
const DELIVERED_WITHIN_MS = 60_000;
const deliveringSince = performance.now();
let counts: EventPage["counts"];
do {
  await wait(200);
  ({ counts } = await shop.request<EventPage>("GET", "events?"));
} while (counts.waiting > 0 && performance.now() - deliveringSince < DELIVERED_WITHIN_MS);
const deliveredAfter = ((performance.now() - deliveringSince) / 1_000).toFixed(1);

const saved = new Set<string>();
for (let before = ""; ; ) {
  const page = await shop.request<EventPage>("GET", `events?${before && `before=${before}`}`);
  for (const { id } of page.events) saved.add(id);
  const last = page.events.at(-1);
  if (!page.hasMore || !last || page.events.length < EVENTS_PER_PAGE) break;
  before = last.id;
}

const lost = [...accepted].filter((id) => !saved.has(id)).length;
const sorted = durations.toSorted((a, b) => a - b);
const at = (share: number) => Math.round(sorted[Math.floor((sorted.length - 1) * share)] ?? 0);
console.log(`
  Sent       ${requests.length} events and ${sending.length - requests.length} copies in ${tookSeconds.toFixed(1)} s
  Accepted   ${accepted.size} events, ${duplicates} copies recognised
  Refused    ${refused}
  Saved      ${saved.size}
  Delivered  ${counts.delivered}, the last one within ${deliveredAfter} s of the last answer
  Lost       ${lost}
  Answered   ${at(0.5)} ms for half of them, ${at(0.95)} ms for 95%, ${at(1)} ms at most
`);
if (lost > 0 || refused > 0 || saved.size !== events || counts.delivered !== events) process.exitCode = 1;
