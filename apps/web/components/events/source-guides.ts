import type { SourceKind } from "@relaymark/shared";

// Where the address goes, and the one thing we need back, in each service's own
// words. A custom source has no secret to give, so it gives a name.
export const sourceGuides: Record<SourceKind, { address: string; label: string; hint: string }> = {
  stripe: {
    address: "In Stripe, open Workbench, then Webhooks, and create an event destination with this address.",
    label: "Signing secret",
    hint: "Press “Reveal secret” on the destination’s page.",
  },
  shopify: {
    address: "In Shopify, create a webhook with this address, in the JSON format.",
    label: "Signing secret",
    hint: "For webhooks made by an app, this is its client secret.",
  },
  github: {
    address: "In your repository’s settings, add a webhook with this Payload URL and the type application/json.",
    label: "Signing secret",
    hint: "Make one here, then enter it on GitHub too.",
  },
  custom: {
    address: "Send webhooks to this address. Keep it private, because anyone who has it can send you events.",
    label: "Name",
    hint: "Shown next to its events.",
  },
};
