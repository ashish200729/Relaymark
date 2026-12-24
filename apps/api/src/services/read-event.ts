import type { IncomingHttpHeaders } from "node:http";
import type { SourceKind } from "@relaymark/shared";
import { RequestError } from "../lib/request-error.ts";

export interface ReadEvent {
  type: string;
  // The same for every copy of one event. Null when the service has no such thing.
  externalId: string | null;
  // Undefined when the body is not JSON, which only a custom source may send.
  payload: unknown;
}

const ID_MAX_LENGTH = 255;
const TYPE_MAX_LENGTH = 200;
// An empty list is two characters, and 50 times that once it is parsed. No service
// sends this many lists and objects, but a few such events would use up the memory.
const MAX_JSON_PARTS = 200_000;

const malformed = (message: string) => new RequestError("invalid-request", message);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

// Only short, printable text is useful as a name or an ID.
function readText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text && text.length <= maxLength && !/\p{Cc}/u.test(text) ? text : undefined;
}

function hasTooManyParts(text: string): boolean {
  let parts = 0;
  for (let index = 0; index < text.length && parts <= MAX_JSON_PARTS; index += 1) {
    const character = text[index];
    if (character === "[" || character === "{") parts += 1;
  }
  return parts > MAX_JSON_PARTS;
}

function parseJson(text: string): unknown {
  if (hasTooManyParts(text)) throw malformed("The JSON has too many parts.");
  try {
    return JSON.parse(text);
  } catch {
    throw malformed("The body is not valid JSON.");
  }
}

function readPayload(kind: SourceKind, headers: IncomingHttpHeaders, body: Buffer): unknown {
  const contentType = headers["content-type"]?.toLowerCase() ?? "";
  const text = body.toString("utf8");
  if (kind === "github" && contentType.startsWith("application/x-www-form-urlencoded")) {
    // What GitHub sends unless someone chooses JSON. The event is one of its fields.
    return parseJson(new URLSearchParams(text).get("payload") ?? "");
  }
  if (kind !== "custom" || /[/+]json\b/.test(contentType)) return parseJson(text);
  try {
    return parseJson(text);
  } catch {
    return undefined;
  }
}

const readers: Record<SourceKind, (payload: unknown, headers: IncomingHttpHeaders) => Partial<ReadEvent>> = {
  stripe(payload) {
    const { id, type } = isRecord(payload) ? payload : {};
    return { type: readText(type, TYPE_MAX_LENGTH), externalId: readText(id, ID_MAX_LENGTH) };
  },
  // Shopify and GitHub put both in the headers. Shopify's webhook ID stays the
  // same when it retries, and so does GitHub's delivery ID when someone redelivers.
  shopify: (_payload, headers) => ({
    type: readText(headers["x-shopify-topic"], TYPE_MAX_LENGTH),
    externalId: readText(headers["x-shopify-webhook-id"], ID_MAX_LENGTH),
  }),
  github(payload, headers) {
    const name = readText(headers["x-github-event"], TYPE_MAX_LENGTH);
    const action = readText(isRecord(payload) ? payload.action : undefined, TYPE_MAX_LENGTH - (name?.length ?? 0) - 1);
    return { type: action ? name && `${name}.${action}` : name, externalId: readText(headers["x-github-delivery"], ID_MAX_LENGTH) };
  },
  // Nobody agreed on a format, so this looks where most services put them. An ID
  // is only trusted under the two names that promise one event keeps one ID.
  custom(payload, headers) {
    const { type, event } = isRecord(payload) ? payload : {};
    return {
      type: readText(type, TYPE_MAX_LENGTH) ?? readText(event, TYPE_MAX_LENGTH) ?? "event",
      externalId:
        readText(headers["webhook-id"], ID_MAX_LENGTH) ?? readText(headers["idempotency-key"], ID_MAX_LENGTH) ?? null,
    };
  },
};

// What kind of event this is, and how to know it again. Refuses what the service
// itself would never send. Check the signature first.
export function readEvent(kind: SourceKind, headers: IncomingHttpHeaders, body: Buffer): ReadEvent {
  if (body.length === 0) throw malformed("The body is empty.");
  const payload = readPayload(kind, headers, body);
  const { type, externalId } = readers[kind](payload, headers);
  if (!type) throw malformed("This does not say what kind of event it is.");
  if (externalId === undefined) throw malformed("This event has no ID.");
  return { type, externalId, payload };
}
