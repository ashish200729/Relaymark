import { createHmac } from "node:crypto";

// What Stripe writes in "stripe-signature". The time is part of what is signed,
// and Stripe's own libraries refuse a signature that is more than 5 minutes old.
export function signForStripe(secret: string, body: string | Buffer, now: Date): string {
  const time = Math.floor(now.getTime() / 1_000);
  const signature = createHmac("sha256", secret).update(`${time}.`).update(body).digest("hex");
  return `t=${time},v1=${signature}`;
}
