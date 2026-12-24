import type { AttemptResult, Destination, SourceKind } from "@relaymark/shared";
import { isSuccess, type Attempt } from "@/components/events/types";
import {
  createRandom,
  makeChecks,
  makeDeployment,
  makeEditedOrder,
  makeId,
  makeOrder,
  makePayment,
  makePlacedOrder,
  makePush,
  makeRefund,
  makeShippedOrder,
  makeStockChange,
  pick,
  type Moment,
  type Random,
} from "./workspace/moments";
import { getDestinationsFor, getSending } from "./find-routes";
import type { DashboardDelivery, DashboardEvent, DashboardSource, Incident } from "./workspace/types";

// Relaymark does not receive webhooks yet. This makes up one day at a small
// shop, sent along the real routes someone set up, so the pages about events can
// be seen with believable data. When the API can list
// real events, read those instead and delete this file and workspace/.
const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

// How long we wait before each new try. After the last one, someone has to look.
export const RETRY_WAITS = [30 * SECOND, 2 * MINUTE, 10 * MINUTE, 30 * MINUTE];

export const answers = {
  ok: { kind: "response", status: 200, body: '{"received":true}' },
  refused: { kind: "no-response", reason: "Couldn’t connect" },
  tooSlow: { kind: "no-response", reason: "No answer within 10 seconds" },
  gateway: { kind: "response", status: 502, body: "<html><body><h1>502 Bad Gateway</h1></body></html>" },
  crashed: {
    kind: "response",
    status: 500,
    body: `{"error":"TypeError: Cannot read properties of null (reading 'slice')","at":"formatPostcode (webhooks/stripe.ts:48)"}`,
  },
} satisfies Record<string, AttemptResult>;

interface Problem {
  incident: Incident;
  // Only this kind of event fails, or everything does.
  type?: string;
  from: number;
  to: number;
  answer: AttemptResult;
  durationMs: number;
}

// The event that keeps failing, for the first kind of source a destination has.
const failures: [SourceKind, { type: string; noun: string }][] = [
  ["stripe", { type: "checkout.session.completed", noun: "payment" }],
  ["shopify", { type: "orders/create", noun: "new order" }],
  ["github", { type: "push", noun: "push" }],
  ["custom", { type: "stock.changed", noun: "stock change" }],
];

function makeProblems(now: number, sending: DashboardSource[], destinations: Destination[]): Problem[] {
  const since = (hours: number) => now - hours * HOUR;
  const at = (time: number) => new Date(time).toISOString();
  const receiving = destinations.filter(({ id }) => sending.some((source) => getDestinationsFor(source, destinations).some((to) => to.id === id)));
  const [first, second] = receiving;
  const problems: Problem[] = [];
  const failure = failures.find(([kind]) => sending.some((source) => source.kind === kind && first && source.destinationIds.includes(first.id)))?.[1];
  if (first && failure) {
    problems.push(
      {
        incident: {
          id: "3",
          destinationId: first.id,
          title: `${first.name} fails on every ${failure.noun}`,
          cause: `It answers 500 to each ${failure.type} event. Everything else still arrives.`,
          startedAt: at(since(1.9)),
        },
        type: failure.type,
        from: since(1.9),
        to: Infinity,
        answer: answers.crashed,
        durationMs: 64,
      },
      {
        incident: {
          id: "2",
          destinationId: first.id,
          title: `${first.name} was offline for 20 minutes`,
          cause: "It refused every connection. We kept trying, and it all arrived once the app was back.",
          startedAt: at(since(8.4)),
        },
        from: since(8.4),
        to: since(8.4) + 20 * MINUTE,
        answer: answers.refused,
        durationMs: 21,
      },
    );
  }
  if (second) {
    problems.push({
      incident: {
        id: "1",
        destinationId: second.id,
        title: `${second.name} was too slow to answer`,
        cause: "It took longer than 10 seconds for half an hour. Nothing was lost, and no other app had to wait.",
        startedAt: at(since(15.2)),
      },
      from: since(15.2),
      to: since(15.2) + 30 * MINUTE,
      answer: answers.tooSlow,
      durationMs: 10 * SECOND,
    });
  }
  return problems;
}

// Plays out every try, up to now.
function deliver(random: Random, id: string, type: string, receivedAt: number, now: number, to: Destination, problems: Problem[]): DashboardDelivery {
  const delivery: DashboardDelivery = {
    id: `${id}_${to.id}`,
    destinationId: to.id,
    app: to.name,
    status: "waiting",
    attempts: [],
  };
  const hasHiccup = random() < 0.012;
  let startedAt = receivedAt + 80 + random() * 200;

  for (const wait of [...RETRY_WAITS, undefined]) {
    if (startedAt > now) {
      const isFirst = delivery.attempts.length === 0;
      return {
        ...delivery,
        status: isFirst ? "waiting" : "retrying",
        nextAttemptAt: new Date(startedAt).toISOString(),
        answerAt: startedAt + 200,
      };
    }
    const problem = problems.find(
      ({ incident, type: only, from, to: until }) =>
        incident.destinationId === to.id && startedAt >= from && startedAt < until && (!only || only === type),
    );
    const isHiccup = hasHiccup && delivery.attempts.length === 0;
    const attempt: Attempt = {
      number: delivery.attempts.length + 1,
      startedAt: new Date(startedAt).toISOString(),
      durationMs: Math.round((problem?.durationMs ?? 110) + random() * 150),
      result: problem?.answer ?? (isHiccup ? answers.gateway : answers.ok),
    };
    delivery.attempts.push(attempt);
    if (problem) {
      delivery.incidentId = problem.incident.id;
      if (problem.to === Infinity) delivery.fault = problem.answer;
    }
    if (isSuccess(attempt.result)) return { ...delivery, status: "delivered" };
    if (wait === undefined) break;
    startedAt += attempt.durationMs + wait;
  }
  return { ...delivery, status: "needs-you" };
}

export function makeHeaders(random: Random, { kind, type }: Moment): Record<string, string> {
  const signature = makeId(random, 40);
  const own: Record<Moment["kind"], Record<string, string>> = {
    stripe: { "stripe-signature": `t=1798058647,v1=${signature}`, "user-agent": "Stripe/1.0" },
    shopify: { "x-shopify-topic": type, "x-shopify-hmac-sha256": signature, "user-agent": "Shopify-Captain-Hook" },
    github: { "x-github-event": type.split(".")[0] ?? type, "x-hub-signature-256": `sha256=${signature}`, "user-agent": "GitHub-Hookshot/4f1c" },
    custom: { "user-agent": "warehouse-scanner/2.3" },
  };
  return { "content-type": "application/json", ...own[kind] };
}

export function makeEvent(
  random: Random,
  id: string,
  moment: Moment,
  receivedAt: number,
  source: DashboardSource,
): Omit<DashboardEvent, "deliveries"> {
  const { body, ...rest } = moment;
  return {
    ...rest,
    id,
    sourceId: source.id,
    source: source.name,
    receivedAt: new Date(receivedAt).toISOString(),
    payload: JSON.stringify(body),
    headers: makeHeaders(random, moment),
    isTest: false,
  };
}

// Busiest a couple of hours ago, and quiet twelve hours before that.
const getPace = (hoursAgo: number) => 1 + 0.55 * Math.cos(((hoursAgo - 2) / 24) * 2 * Math.PI);

function makeMoments(random: Random, now: number): [at: number, moment: Moment][] {
  const moments: [number, Moment][] = [];
  let number = 4_180;
  // Orders start earlier than the day we show, so parcels ship from the first hour.
  for (let at = now - 31 * HOUR; at < now; at += ((6.6 * MINUTE) / getPace((now - at) / HOUR)) * (0.4 + 1.2 * random())) {
    number += 1;
    const order = makeOrder(random, number);
    moments.push([at, makePayment(random, order)], [at + 1_400 + random() * 900, makePlacedOrder(random, order)]);
    if (random() < 0.3) moments.push([at + (3 + random() * 40) * MINUTE, makeEditedOrder(random, order)]);
    if (random() < 0.75) moments.push([at + (2.5 + random() * 4) * HOUR, makeShippedOrder(random, order)]);
    if (random() < 0.05) moments.push([at + (5 + random() * 12) * HOUR, makeRefund(random, order)]);
  }
  for (let at = now - 24 * HOUR; at < now; at += (70 + random() * 110) * MINUTE) {
    moments.push([at, makePush(random)], [at + 4.2 * MINUTE, makeChecks(random)], [at + 6.1 * MINUTE, makeDeployment(random)]);
  }
  for (let at = now - 24 * HOUR; at < now; at += (12 + random() * 34) * MINUTE) moments.push([at, makeStockChange(random)]);

  return moments.filter(([at]) => at > now - 24 * HOUR && at <= now).toSorted(([a], [b]) => b - a);
}

// The server and the browser draw the same minute.
export const getThisMinute = () => Math.floor(Date.now() / MINUTE) * MINUTE;

// The last 24 hours, newest first. Only what the sources that are set up would send.
export function makeHistory(now: number, sources: DashboardSource[], destinations: Destination[]) {
  const random = createRandom(20_261_222);
  const sending = getSending(sources, destinations);
  const problems = makeProblems(now, sending, destinations);
  const events = makeMoments(random, now).flatMap(([receivedAt, moment]): DashboardEvent[] => {
    const senders = sending.filter(({ kind }) => kind === moment.kind);
    if (senders.length === 0) return [];
    const source = pick(random, senders);
    const id = `evt_${makeId(random)}`;
    const event = makeEvent(random, id, moment, receivedAt, source);
    const deliveries = getDestinationsFor(source, destinations).map((to) =>
      deliver(random, id, moment.type, receivedAt, now, to, problems),
    );
    return [{ ...event, deliveries }];
  });
  return { events, incidents: problems.map(({ incident }) => incident) };
}
