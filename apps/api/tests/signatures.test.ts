import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { isSignedBy } from "../src/services/signatures.ts";

const now = new Date("2026-12-24T10:00:00Z");
const seconds = now.getTime() / 1_000;
const secret = "whsec_made_up";
const body = Buffer.from('{"id":"evt_1", "note":"spaces  and é stay as they are"}');

const signForStripe = (time: number, key = secret, of = body) =>
  createHmac("sha256", key).update(`${time}.`).update(of).digest("hex");
const checkStripe = (header: string | undefined, of = body) =>
  isSignedBy("stripe", { secret, headers: { "stripe-signature": header }, body: of, now });

// The example in GitHub's own documentation.
test("GitHub's published example is accepted", () => {
  const signature = "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17";
  const check = (header: string, text = "Hello, World!") =>
    isSignedBy("github", {
      secret: "It's a Secret to Everybody",
      headers: { "x-hub-signature-256": header },
      body: Buffer.from(text),
      now,
    });
  assert.ok(check(signature));
  assert.ok(!check(signature, "Hello, World"));
  assert.ok(!check(signature.replace("sha256", "sha1")));
  assert.ok(!check(signature.slice(0, -2)));
  assert.ok(!check(""));
});

test("a Stripe signature has to match the exact bytes", () => {
  assert.ok(checkStripe(`t=${seconds},v1=${signForStripe(seconds)}`));
  assert.ok(!checkStripe(`t=${seconds},v1=${signForStripe(seconds)}`, Buffer.from(JSON.stringify(JSON.parse(body.toString())))));
  assert.ok(!checkStripe(`t=${seconds},v1=${signForStripe(seconds, "whsec_other")}`));
  assert.ok(!checkStripe(`t=${seconds + 1},v1=${signForStripe(seconds)}`), "the time is signed too");
});

test("a Stripe signature may be five minutes old, and one of two is enough", () => {
  assert.ok(checkStripe(`t=${seconds - 299},v1=${signForStripe(seconds - 299)}`));
  assert.ok(!checkStripe(`t=${seconds - 301},v1=${signForStripe(seconds - 301)}`));
  assert.ok(checkStripe(`t=${seconds},v1=${signForStripe(seconds, "whsec_old")},v1=${signForStripe(seconds)},v0=ignored`));
  assert.ok(!checkStripe(`t=${seconds},v0=${signForStripe(seconds)}`), "v0 is not a real signature");
});

test("a header that makes no sense is refused, not a crash", () => {
  for (const header of [undefined, "", "t=,v1=", "v1=zz", "t=soon,v1=00", "=,=,=", `t=${seconds}`]) {
    assert.ok(!checkStripe(header), header);
  }
});

test("a Shopify signature is base64 of the exact bytes", () => {
  const check = (header: string, of = body) =>
    isSignedBy("shopify", { secret: "shopify-secret", headers: { "x-shopify-hmac-sha256": header }, body: of, now });
  const signature = createHmac("sha256", "shopify-secret").update(body).digest("base64");
  assert.ok(check(signature));
  assert.ok(!check(signature, Buffer.concat([body, Buffer.from("\n")])));
  assert.ok(!check(""));
});
