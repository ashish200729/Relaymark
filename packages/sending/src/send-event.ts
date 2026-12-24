import { request as requestHttp } from "node:http";
import { request as requestHttps } from "node:https";
import type { AttemptResult } from "@relaymark/shared";
import { createLookup, isPublicAddress, PRIVATE_ADDRESS, refusePrivateNumber, type IsAllowed } from "./public-address.ts";

const TIMEOUT_MS = 10_000;
// Enough to see what went wrong. The rest of a long answer is not read.
const MAX_ANSWER_BYTES = 4 * 1024;

export interface Outgoing {
  headers: Record<string, string>;
  body: Buffer;
}

export interface Sent {
  durationMs: number;
  result: AttemptResult;
  // How long it asked us to wait before trying again.
  retryAfterSeconds?: number;
}

export type SendEvent = (url: string, event: Outgoing) => Promise<Sent>;

// "Retry-After" holds a number of seconds or a date.
function readRetryAfter(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const seconds = /^\d+$/.test(value) ? Number(value) : (Date.parse(value) - Date.now()) / 1_000;
  return seconds > 0 ? Math.ceil(seconds) : undefined;
}

function explain(error: NodeJS.ErrnoException): string {
  const { code = "", name } = error;
  if (name === "AbortError" || name === "TimeoutError") return `No answer within ${TIMEOUT_MS / 1_000} seconds`;
  if (code === PRIVATE_ADDRESS) return "This address leads to a private network";
  if (code === "ENOTFOUND" || code === "ENODATA") return "There is no server with this name";
  if (code === "ECONNREFUSED") return "It refused the connection";
  if (code === "ECONNRESET" || code === "EPIPE") return "It closed the connection without answering";
  if (/CERT|SELF_SIGNED|ISSUER|SSL|TLS/.test(code)) return "Its security certificate is not valid";
  return "Couldn’t connect";
}

interface SendOptions {
  // Only our own test app and the tests, which send to this computer, allow anything else.
  isAllowed?: IsAllowed;
  timeoutMs?: number;
}

// Sends one event and waits for the answer. It never throws: not getting an
// answer is also a result. Redirects are not followed, because a webhook that
// was redirected did not arrive.
export function createSendEvent({ isAllowed = isPublicAddress, timeoutMs = TIMEOUT_MS }: SendOptions = {}): SendEvent {
  const lookup = createLookup(isAllowed);
  return (url, { headers, body }) =>
    new Promise((resolve) => {
      const startedAt = performance.now();
      const finish = (result: AttemptResult, retryAfterSeconds?: number) =>
        resolve({ durationMs: Math.round(performance.now() - startedAt), result, retryAfterSeconds });
      const fail = (error: Error) => finish({ kind: "no-response", reason: explain(error) });

      function send(): void {
        const refusal = refusePrivateNumber(url, isAllowed);
        if (refusal) return fail(refusal);

        // Saved addresses always start with https. Only our test app and the tests use http.
        const request = url.startsWith("https:") ? requestHttps : requestHttp;
        const sending = request(url, {
          method: "POST",
          headers: { ...headers, "content-length": body.length, "user-agent": "Relaymark/1.0" },
          // A new connection each time, so where the name leads is checked each time.
          agent: false,
          lookup,
          signal: AbortSignal.timeout(timeoutMs),
        });
        sending.on("error", fail);
        // An app that wants to talk another way, such as a WebSocket. Node reports
        // that here only, so without this the answer would never come.
        sending.on("upgrade", ({ statusCode = 0 }, socket) => {
          finish({ kind: "response", status: statusCode, body: "" });
          socket.destroy();
        });
        sending.on("response", (response) => {
          const chunks: Buffer[] = [];
          let size = 0;
          const answer = () => {
            // Postgres cannot store the first character there is.
            const text = Buffer.concat(chunks).subarray(0, MAX_ANSWER_BYTES).toString("utf8").replaceAll("\0", "");
            const result: AttemptResult = { kind: "response", status: response.statusCode ?? 0, body: text };
            finish(result, readRetryAfter(response.headers["retry-after"]));
          };
          response.on("data", (chunk: Buffer) => {
            chunks.push(chunk);
            size += chunk.length;
            if (size < MAX_ANSWER_BYTES) return;
            answer();
            response.destroy();
          });
          response.on("end", answer);
          response.on("error", fail);
        });
        sending.end(body);
      }

      // Node throws at once when it cannot even start, for example over a header
      // it does not accept.
      try {
        send();
      } catch (error) {
        fail(error as Error);
      }
    });
}
