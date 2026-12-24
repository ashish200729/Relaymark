import type { ErrorCode, ErrorResponse } from "@relaymark/shared";
import { formatWait } from "./format";

export interface RequestFailure {
  // The API's own codes, plus one for when no answer came back at all.
  code: ErrorCode | "unreachable";
  retryAfterSeconds?: number;
}

export type RequestResult<Data> = { data: Data; failure?: undefined } | { failure: RequestFailure };

// The one way the browser asks the API to do something. It never throws: it
// returns either the answer or what went wrong.
export async function sendRequest<Data = unknown>(
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: `/api/${string}`,
  body: object = {},
): Promise<RequestResult<Data>> {
  try {
    const response = await fetch(path, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    // When the API is down, the answer comes from a server in front of it and is
    // not in our format.
    const answer: unknown = await response.json().catch(() => undefined);
    if (response.ok) return { data: answer as Data };
    return { failure: (answer as Partial<ErrorResponse> | undefined)?.error ?? { code: "server-error" } };
  } catch {
    return { failure: { code: "unreachable" } };
  }
}

// Words for the failures that can happen anywhere. A page adds its own only for
// the ones it can say something better about.
export function explainFailure({ code, retryAfterSeconds }: RequestFailure): { title: string; advice: string } {
  switch (code) {
    case "unreachable":
      return { title: "We couldn’t reach Relaymark", advice: "Check your connection, then try again." };
    case "too-many-tries":
      return {
        title: "Too many tries",
        advice: `Wait ${retryAfterSeconds ? formatWait(retryAfterSeconds) : "a moment"}, then try again.`,
      };
    case "not-signed-in":
      return { title: "You are signed out", advice: "Reload the page to sign in again." };
    case "not-found":
      return { title: "This was changed somewhere else", advice: "Reload the page to see the latest." };
    case "limit-reached":
      return { title: "This project is full", advice: "Delete one you no longer use, then add this one." };
    default:
      return { title: "Something went wrong on our side", advice: "Try again in a moment." };
  }
}
