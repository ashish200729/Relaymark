import type { AttemptResult, Destination, TestAppBehaviour as Behaviour } from "@relaymark/shared";
import { isSuccess, type Attempt } from "@/components/events/types";
import { getDestinationsFor, getSending } from "../find-routes";
import { answers, makeEvent, RETRY_WAITS } from "../sample-events";
import {
  createRandom,
  makeId,
  makeOrder,
  makePayment,
  makePlacedOrder,
  makePush,
  makeShippedOrder,
  makeStockChange,
  pick,
  type Moment,
  type Random,
} from "./moments";
import type { Behaviours, DashboardDelivery, DashboardEvent, DashboardSource, Incident } from "./types";

// Delivers sample events in the browser, so sending, failing and resending can
// be tried before the real worker exists. Nothing here leaves the page.
export interface Simulation {
  events: DashboardEvent[];
  incidents: Incident[];
  // What the last "Resend" covered, until all of it has an answer.
  resending?: { deliveryIds: ReadonlySet<string> };
}

// Nobody wants to wait 30 minutes to see a retry.
export const TEST_RETRY_WAITS = [3_000, 6_000];
const RESEND_GAP_MS = 60;
const SEND_GAP_MS = 25;

const answersOf: Record<Behaviour, { durationMs: number; answer: AttemptResult }> = {
  works: { durationMs: 180, answer: answers.ok },
  slow: { durationMs: 7_000, answer: answers.ok },
  fails: { durationMs: 120, answer: answers.crashed },
  offline: { durationMs: 40, answer: answers.refused },
};

const causes: Record<Behaviour, string> = {
  works: "",
  slow: "",
  fails: "It answers 500 to every event.",
  offline: "It refuses every connection.",
};

function plan(delivery: DashboardDelivery, startAt: number, behaviour: Behaviour): DashboardDelivery {
  return {
    ...delivery,
    nextAttemptAt: new Date(startAt).toISOString(),
    answerAt: startAt + answersOf[behaviour].durationMs,
  };
}

export const getNextAnswer = ({ events }: Simulation) =>
  events.reduce((next, { deliveries }) => Math.min(next, ...deliveries.map(({ answerAt }) => answerAt ?? Infinity)), Infinity);

function answer(event: DashboardEvent, delivery: DashboardDelivery, behaviour: Behaviour): DashboardDelivery {
  const { nextAttemptAt, answerAt = 0, ...rest } = delivery;
  const startedAt = Date.parse(nextAttemptAt ?? event.receivedAt);
  const attempt: Attempt = {
    number: delivery.attempts.length + 1,
    startedAt: new Date(startedAt).toISOString(),
    durationMs: answerAt - startedAt,
    result: delivery.fault ?? answersOf[behaviour].answer,
  };
  const answered = { ...rest, attempts: [...delivery.attempts, attempt] };
  if (isSuccess(attempt.result)) return { ...answered, status: "delivered" };

  const wait = (event.isTest ? TEST_RETRY_WAITS : RETRY_WAITS)[delivery.attempts.length];
  if (wait === undefined) return { ...answered, status: "needs-you" };
  return plan({ ...answered, status: "retrying" }, answerAt + wait, behaviour);
}

// Gives an answer to every try whose time has come.
export function giveAnswers(simulation: Simulation, now: number, behaviours: Behaviours): Simulation {
  let incidents = simulation.incidents;
  const isDue = ({ answerAt = Infinity }: DashboardDelivery) => answerAt <= now;

  function findIncident(delivery: DashboardDelivery, behaviour: Behaviour): string {
    const cause = delivery.fault ? undefined : causes[behaviour];
    const same = incidents.find((incident) => incident.destinationId === delivery.destinationId && incident.cause === cause);
    if (same) return same.id;
    const id = String(incidents.length + 1);
    const title = behaviour === "offline" ? `${delivery.app} is offline` : `${delivery.app} fails on test events`;
    const { destinationId } = delivery;
    incidents = [{ id, destinationId, title, cause: cause ?? "", startedAt: new Date(now).toISOString() }, ...incidents];
    return id;
  }

  const events = simulation.events.map((event) => {
    if (!event.deliveries.some(isDue)) return event;
    const deliveries = event.deliveries.map((delivery) => {
      if (!isDue(delivery)) return delivery;
      const behaviour = behaviours[delivery.destinationId] ?? "works";
      const next = answer(event, delivery, behaviour);
      const failed = next.status !== "delivered" && !next.incidentId;
      return failed ? { ...next, incidentId: findIncident(next, behaviour) } : next;
    });
    return { ...event, deliveries };
  });
  return { ...simulation, events, incidents };
}

// Sends events again now: to one destination, or else to every one still missing
// it. An event that is missing nowhere goes to all of them.
export function resend(
  simulation: Simulation,
  eventIds: ReadonlySet<string>,
  now: number,
  behaviours: Behaviours,
  destinationId?: string,
): Simulation {
  const deliveryIds = new Set<string>();
  const events = simulation.events.map((event) => {
    if (!eventIds.has(event.id)) return event;
    const isMissing = event.deliveries.some(({ status }) => status !== "delivered");
    const deliveries = event.deliveries.map((delivery) => {
      const isWanted = destinationId ? delivery.destinationId === destinationId : !isMissing || delivery.status !== "delivered";
      if (!isWanted) return delivery;
      const startAt = now + deliveryIds.size * RESEND_GAP_MS;
      deliveryIds.add(delivery.id);
      const behaviour = behaviours[delivery.destinationId] ?? "works";
      return plan({ ...delivery, fault: undefined, status: "waiting" }, startAt, behaviour);
    });
    return { ...event, deliveries };
  });
  return deliveryIds.size > 0 ? { ...simulation, events, resending: { deliveryIds } } : simulation;
}

export const presets = {
  payment: { kind: "stripe", type: "checkout.session.completed", label: "A customer pays" },
  order: { kind: "shopify", type: "orders/create", label: "An order is placed" },
  parcel: { kind: "shopify", type: "fulfillments/create", label: "An order ships" },
  push: { kind: "github", type: "push", label: "Someone pushes code" },
  stock: { kind: "custom", type: "stock.changed", label: "Stock changes" },
} as const;

export type Preset = keyof typeof presets;

function makeMoment(random: Random, preset: Preset): Moment {
  const order = () => makeOrder(random, 9_000 + Math.floor(random() * 999));
  const makers: Record<Preset, () => Moment> = {
    payment: () => makePayment(random, order()),
    order: () => makePlacedOrder(random, order()),
    parcel: () => makeShippedOrder(random, order()),
    push: () => makePush(random),
    stock: () => makeStockChange(random),
  };
  return makers[preset]();
}

export function send(
  simulation: Simulation,
  { preset, count }: { preset: Preset; count: number },
  now: number,
  behaviours: Behaviours,
  sources: DashboardSource[],
  destinations: Destination[],
): Simulation {
  const random = createRandom(now);
  const senders = getSending(sources, destinations).filter(({ kind }) => kind === presets[preset].kind);
  if (senders.length === 0) return simulation;
  const sent = Array.from({ length: count }, (_, index): DashboardEvent => {
    const receivedAt = now + index * SEND_GAP_MS;
    const id = `evt_${makeId(random)}`;
    const moment = makeMoment(random, preset);
    const source = pick(random, senders);
    return {
      ...makeEvent(random, id, moment, receivedAt, source),
      isTest: true,
      deliveries: getDestinationsFor(source, destinations).map((to) =>
        plan(
          { id: `${id}_${to.id}`, destinationId: to.id, app: to.name, status: "waiting", attempts: [] },
          receivedAt,
          behaviours[to.id] ?? "works",
        ),
      ),
    };
  });
  return { ...simulation, events: [...sent.toReversed(), ...simulation.events] };
}
