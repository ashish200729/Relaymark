import assert from "node:assert/strict";
import { test } from "node:test";
import type { SourceKind } from "@relaymark/shared";
import { createRandom, makeOrder, makePayment, makePlacedOrder, makePush, makeShippedOrder } from "@relaymark/shared/samples";
import { describeEvent } from "../src/services/describe-event.ts";

test("the payloads of real services are put into words", () => {
  const random = createRandom(7);
  const order = makeOrder(random, 4181);
  for (const sample of [makePayment(random, order), makePlacedOrder(random, order), makeShippedOrder(random, order), makePush(random)]) {
    const { summary, customer = null, reference = null } = sample;
    assert.deepEqual(describeEvent(sample.kind, sample.type, sample.body), { summary, customer, reference });
  }
});

test("money follows the way Stripe counts each currency", () => {
  const describe = (amount: number, currency: string) =>
    describeEvent("stripe", "charge.succeeded", { data: { object: { amount, currency, billing_details: { name: "Maya" } } } }).summary;
  assert.equal(describe(8_450, "usd"), "Maya was charged $84.50");
  assert.equal(describe(1_200, "jpy"), "Maya was charged ¥1,200");
  assert.equal(describe(1_500, "nonsense"), "Maya was charged");
});

test("a payload of any shape is safe", () => {
  const odd: unknown[] = [undefined, null, 5, "text", [], {}, { data: [] }, { data: { object: { name: {}, amount: "x", currency: 3 } } }];
  const types: [SourceKind, string][] = [
    ["stripe", "checkout.session.completed"],
    ["shopify", "orders/create"],
    ["shopify", "customers/create"],
    ["github", "pull_request.opened"],
    ["github", "push"],
    ["custom", "constructor"],
    ["stripe", "__proto__"],
    ["github", "toString"],
  ];
  for (const [kind, type] of types) {
    for (const payload of odd) assert.doesNotThrow(() => describeEvent(kind, type, payload), `${type} ${JSON.stringify(payload)}`);
  }
  assert.equal(describeEvent("custom", "x", { summary: "a\u0000b\n c" }).summary, "a b c");
  assert.equal(describeEvent("custom", "x", { summary: "a".repeat(500) }).summary?.length, 200);
});
