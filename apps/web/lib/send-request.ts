import type { ErrorCode, ErrorResponse } from "@relaymark/shared";
import { formatWait } from "./format";

export interface RequestFailure {
  // The API's own codes, plus one for when no answer came back at all.
  code: ErrorCode | "unreachable";
  retryAfterSeconds?: number;
}

// The one way the browser asks the API to do something. It never throws:
// it returns what went wrong, or nothing when it worked.
export async function sendRequest(path: `/api/${string}`, body: object = {}): Promise<RequestFailure | undefined> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { code: "unreachable" };
  }
  if (response.ok) return;

  // When the API is down, the answer comes from a server in front of it and is
  // not in our format.
  const answer = (await response.json().catch(() => undefined)) as Partial<ErrorResponse> | undefined;
  return answer?.error ?? { code: "server-error" };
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
      return { title: "You are signed out", advice: "Sign in again to continue." };
    default:
      return { title: "Something went wrong on our side", advice: "Try again in a moment." };
  }
}
