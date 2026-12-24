import assert from "node:assert/strict";
import type { Received } from "@relaymark/shared";
import type { SampleRequest } from "../src/demo/sample-request.ts";
import type { buildTestApp } from "./build-test-app.ts";

// Sends something to the address of a source, the way another service does.
export const sendEventTo = (
  app: ReturnType<typeof buildTestApp>,
  address: string,
  { headers, body }: { headers: Record<string, string>; body: string | Buffer } | SampleRequest,
) => app.inject({ method: "POST", url: new URL(address).pathname, headers, body });

export async function assertAccepted(response: ReturnType<typeof sendEventTo>): Promise<Received> {
  const { statusCode, body } = await response;
  assert.equal(statusCode, 200, body);
  return JSON.parse(body) as Received;
}
