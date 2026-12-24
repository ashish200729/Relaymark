import { createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import type { SourceKind } from "@relaymark/shared";

// How old a Stripe signature may be. Stripe signs again each time it retries, so
// only a copy of an old request is refused.
const STRIPE_TOLERANCE_SECONDS = 5 * 60;

export interface Signed {
  secret: string;
  headers: IncomingHttpHeaders;
  // Exactly what arrived. Parsing it and writing it again would change it.
  body: Buffer;
  now: Date;
}

const sign = (secret: string, ...parts: (string | Buffer)[]) =>
  parts.reduce((hmac, part) => hmac.update(part), createHmac("sha256", secret)).digest();

// Takes as long for a wrong signature as for a right one, so the time it takes
// says nothing about how close a guess was.
function isSame(expected: Buffer, given: string, encoding: "hex" | "base64"): boolean {
  const bytes = Buffer.from(given, encoding);
  return bytes.length === expected.length && timingSafeEqual(bytes, expected);
}

const readHeader = (headers: IncomingHttpHeaders, name: string) => {
  const value = headers[name];
  return typeof value === "string" ? value : "";
};

function isSignedByStripe({ secret, headers, body, now }: Signed): boolean {
  const parts = readHeader(headers, "stripe-signature").split(",").map((part) => part.trim().split("="));
  const find = (name: string) => parts.filter(([key]) => key === name).map(([, value]) => value ?? "");
  const [time = ""] = find("t");
  if (!/^\d+$/.test(time) || now.getTime() / 1_000 - Number(time) > STRIPE_TOLERANCE_SECONDS) return false;
  // There are two while a secret is being replaced. One of them has to match.
  const expected = sign(secret, `${time}.`, body);
  return find("v1").some((signature) => isSame(expected, signature, "hex"));
}

const checks: Record<Exclude<SourceKind, "custom">, (signed: Signed) => boolean> = {
  stripe: isSignedByStripe,
  shopify: ({ secret, headers, body }) => isSame(sign(secret, body), readHeader(headers, "x-shopify-hmac-sha256"), "base64"),
  github({ secret, headers, body }) {
    const [scheme, signature = ""] = readHeader(headers, "x-hub-signature-256").split("=");
    return scheme === "sha256" && isSame(sign(secret, body), signature, "hex");
  },
};

// Whether the service that knows the secret really sent this.
export const isSignedBy = (kind: keyof typeof checks, signed: Signed) => checks[kind](signed);
