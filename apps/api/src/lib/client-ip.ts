import { timingSafeEqual } from "node:crypto";
import { CLIENT_IP_HEADER, WEB_SECRET_HEADER } from "@relaymark/shared";
import type { FastifyRequest } from "fastify";

function isSame(a: string, b: string): boolean {
  const [left, right] = [Buffer.from(a), Buffer.from(b)];
  return left.length === right.length && timingSafeEqual(left, right);
}

// Behind the web app, every request arrives from the web app's own address. It
// says who the visitor was, and is believed only if it knows the secret.
// Otherwise anyone could pick a new address for each try and avoid the limits.
export function readClientIp({ headers, ip }: FastifyRequest, webSecret: string): string {
  const secret = headers[WEB_SECRET_HEADER];
  const visitor = headers[CLIENT_IP_HEADER];
  if (typeof secret !== "string" || typeof visitor !== "string") return ip;
  return isSame(secret, webSecret) ? visitor : ip;
}
