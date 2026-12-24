import type { SourceKind } from "./setup.ts";

// Made-up events from a small shop, for the pages that show samples, the demo
// project and the load test. Every person and order here is invented.
const people = [
  "Maya Lindqvist", "Tomás Herrera", "Priya Nair", "Owen Gallagher", "Aiko Tanaka", "Lena Vogel", "Kwame Mensah",
  "Sofia Moretti", "Noah Bergström", "Zainab Yusuf", "Elliot Marsh", "Ines Carvalho", "Ravi Iyer", "Clara Dubois",
  "Jonas Weber", "Amara Okoye", "Felix Novak", "Hana Kim", "Diego Fuentes", "Marta Kowalska", "Leo Andersen",
  "Nadia Haddad", "Theo Laurent", "Yuki Mori", "Isla Fraser", "Mateo Rossi", "Freya Holm", "Samir Patel",
  "Greta Lang", "Tariq Aziz",
];

const products = [
  { name: "Stoneware mug", sku: "MUG-014", price: 2400 },
  { name: "Linen apron", sku: "APR-003", price: 5800 },
  { name: "Olive wood board", sku: "BRD-021", price: 7200 },
  { name: "Pour-over kettle", sku: "KTL-002", price: 8900 },
  { name: "Beeswax candle", sku: "CND-009", price: 1800 },
  { name: "Wool throw", sku: "THR-005", price: 12_600 },
];

const commits = ["Round totals after tax", "Retry the stock check", "Show delivery dates", "Fix the empty basket", "Read postcodes from Stripe"];

export type Random = () => number;

// The same seed gives the same numbers, so the server and the browser agree.
export function createRandom(seed: number): Random {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

export const pick = <Item>(random: Random, items: readonly Item[]) => items[Math.floor(random() * items.length)] as Item;

const alphabet = "0123456789abcdefghijkmnpqrstuvwxyz";
export const makeId = (random: Random, length = 14) =>
  Array.from({ length }, () => pick(random, [...alphabet])).join("");

export interface Order {
  number: number;
  customer: string;
  email: string;
  items: { name: string; sku: string; price: number; quantity: number }[];
  total: number;
}

export function makeOrder(random: Random, number: number): Order {
  const customer = pick(random, people);
  const items = Array.from({ length: 1 + Math.floor(random() * 3) }, () => ({
    ...pick(random, products),
    quantity: 1 + Math.floor(random() * 2),
  }));
  return {
    number,
    customer,
    email: `${customer.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(" ", ".")}@example.com`,
    items,
    total: items.reduce((sum, { price, quantity }) => sum + price * quantity, 0),
  };
}

// What an event says, before it is delivered anywhere.
export interface Moment {
  kind: SourceKind;
  type: string;
  summary: string;
  customer?: string;
  reference?: string;
  body: object;
}

const amount = (cents: number) => (cents / 100).toFixed(2);

const aboutOrder = ({ number, email }: Order) => ({ customer: email, reference: `Order #${number}` });

export function makePayment(random: Random, order: Order): Moment {
  return {
    ...aboutOrder(order),
    kind: "stripe",
    type: "checkout.session.completed",
    summary: `${order.customer} paid $${amount(order.total)}`,
    body: {
      id: `evt_1${makeId(random, 23)}`,
      object: "event",
      type: "checkout.session.completed",
      livemode: false,
      data: {
        object: {
          id: `cs_test_${makeId(random, 24)}`,
          object: "checkout.session",
          amount_total: order.total,
          currency: "usd",
          payment_status: "paid",
          customer_details: { email: order.email, name: order.customer, address: { country: "US", postal_code: null } },
          metadata: { order: String(order.number) },
          line_items: order.items.map(({ name, sku, price, quantity }) => ({ description: name, sku, amount: price, quantity })),
        },
      },
    },
  };
}

export function makeRefund(random: Random, order: Order): Moment {
  return {
    ...aboutOrder(order),
    kind: "stripe",
    type: "charge.refunded",
    summary: `${order.customer} was refunded $${amount(order.total)}`,
    body: {
      id: `evt_1${makeId(random, 23)}`,
      type: "charge.refunded",
      data: {
        object: {
          id: `ch_3${makeId(random, 22)}`,
          amount: order.total,
          amount_refunded: order.total,
          currency: "usd",
          refunded: true,
          metadata: { order: String(order.number) },
        },
      },
    },
  };
}

export function makePlacedOrder(random: Random, order: Order): Moment {
  const [firstName, lastName] = order.customer.split(" ");
  return {
    ...aboutOrder(order),
    kind: "shopify",
    type: "orders/create",
    summary: `Order #${order.number} placed by ${order.customer}`,
    body: {
      id: 5_400_000_000 + order.number,
      name: `#${order.number}`,
      email: order.email,
      customer: { first_name: firstName, last_name: lastName },
      currency: "USD",
      total_price: amount(order.total),
      financial_status: "paid",
      fulfillment_status: null,
      checkout_token: makeId(random, 32),
      line_items: order.items.map(({ name, sku, price, quantity }) => ({ title: name, sku, quantity, price: amount(price) })),
    },
  };
}

export function makeEditedOrder(random: Random, order: Order): Moment {
  const address1 = `${10 + Math.floor(random() * 80)} Sample Street`;
  return {
    ...aboutOrder(order),
    kind: "shopify",
    type: "orders/updated",
    summary: `Order #${order.number} has a new address`,
    body: {
      id: 5_400_000_000 + order.number,
      name: `#${order.number}`,
      email: order.email,
      updated_fields: ["shipping_address"],
      shipping_address: { name: order.customer, address1, city: "Portland", zip: "97205" },
    },
  };
}

export function makeShippedOrder(random: Random, order: Order): Moment {
  return {
    ...aboutOrder(order),
    kind: "shopify",
    type: "fulfillments/create",
    summary: `Order #${order.number} shipped to ${order.customer}`,
    body: {
      id: 4_100_000_000 + order.number,
      order_id: 5_400_000_000 + order.number,
      name: `#${order.number}.1`,
      email: order.email,
      destination: { name: order.customer, city: "Portland" },
      status: "success",
      tracking_company: "Sample Post",
      tracking_number: `SP${makeId(random, 10).toUpperCase()}`,
      line_items: order.items.map(({ sku, quantity }) => ({ sku, quantity })),
    },
  };
}

export function makePush(random: Random): Moment {
  const count = 1 + Math.floor(random() * 4);
  return {
    kind: "github",
    type: "push",
    summary: `${count === 1 ? "1 commit" : `${count} commits`} pushed to main`,
    body: {
      ref: "refs/heads/main",
      after: makeId(random, 34),
      repository: { full_name: "juniper-goods/shop", private: true },
      commits: Array.from({ length: count }, () => ({ id: makeId(random, 34), message: pick(random, commits) })),
    },
  };
}

export function makeChecks(random: Random): Moment {
  const id = Math.floor(random() * 1e9);
  return {
    kind: "github",
    type: "workflow_run.completed",
    summary: "Tests passed on main",
    body: { action: "completed", workflow_run: { id, name: "Tests", head_branch: "main", conclusion: "success" } },
  };
}

export function makeDeployment(random: Random): Moment {
  const id = Math.floor(random() * 1e9);
  return {
    kind: "github",
    type: "deployment_status",
    summary: "Shop deployed to production",
    body: { deployment_status: { id, state: "success", environment: "production" } },
  };
}

export function makeStockChange(random: Random): Moment {
  const { name, sku } = pick(random, products);
  const left = Math.floor(random() * 40);
  return {
    kind: "custom",
    type: "stock.changed",
    summary: left === 0 ? `${name} is out of stock` : `${name}: ${left} left in stock`,
    reference: sku,
    body: { event: "stock.changed", sku, left, shelf: `B${1 + Math.floor(random() * 9)}` },
  };
}
