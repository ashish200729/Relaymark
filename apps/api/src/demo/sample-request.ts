import { createHmac, randomUUID } from "node:crypto";
import type { SourceKind } from "@relaymark/shared";

export interface SampleEvent {
  kind: SourceKind;
  type: string;
  body: object;
}

export interface SampleRequest {
  headers: Record<string, string>;
  body: string;
}

// Writes a sample event the way the real service would send it, signed with the
// secret of a source. For the demo project, the load test and the tests.
export function makeSampleRequest(
  { kind, type, body: data }: SampleEvent,
  secret = "",
  now = new Date(),
  body = JSON.stringify(data),
): SampleRequest {
  const sign = (text: string) => createHmac("sha256", secret).update(text);
  const time = Math.floor(now.getTime() / 1_000);

  const headers: Record<SourceKind, () => Record<string, string>> = {
    stripe: () => ({
      "user-agent": "Stripe/1.0 (+https://stripe.com/docs/webhooks)",
      "stripe-signature": `t=${time},v1=${sign(`${time}.${body}`).digest("hex")}`,
    }),
    shopify: () => ({
      "user-agent": "Shopify-Captain-Hook",
      "x-shopify-topic": type,
      "x-shopify-shop-domain": "juniper-goods.myshopify.com",
      "x-shopify-webhook-id": randomUUID(),
      "x-shopify-hmac-sha256": sign(body).digest("base64"),
    }),
    github: () => ({
      "user-agent": "GitHub-Hookshot/4f1c2ab",
      "x-github-event": type.split(".")[0] ?? type,
      "x-github-delivery": randomUUID(),
      "x-hub-signature-256": `sha256=${sign(body).digest("hex")}`,
    }),
    custom: () => ({ "user-agent": "warehouse-scanner/2.3", "webhook-id": randomUUID() }),
  };
  return { headers: { "content-type": "application/json", ...headers[kind]() }, body };
}
