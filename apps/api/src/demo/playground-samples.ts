import type { PlaygroundEvent } from "@relaymark/shared";
import {
  makeChecks,
  makeOrder,
  makePayment,
  makePlacedOrder,
  makePush,
  makeRefund,
  makeShippedOrder,
  type Moment,
  type Order,
  type Random,
} from "@relaymark/shared/samples";

const makers: Record<Exclude<PlaygroundEvent, "custom">, (random: Random, order: Order) => Moment> = {
  payment: makePayment,
  refund: makeRefund,
  order: makePlacedOrder,
  parcel: makeShippedOrder,
  push: makePush,
  checks: makeChecks,
};

// Longer than any other made-up order number, so nothing of the playground is
// shown as belonging to an order of the demo shop.
const makeOrderNumber = (random: Random) => 100_000 + Math.floor(random() * 900_000);

export const makePlaygroundMoment = (event: keyof typeof makers, random: Random = Math.random) =>
  makers[event](random, makeOrder(random, makeOrderNumber(random)));
