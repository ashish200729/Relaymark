export type ErrorCode =
  | "invalid-request"
  | "wrong-credentials"
  | "not-signed-in"
  | "forbidden"
  | "not-found"
  | "email-taken"
  | "leaked-password"
  | "too-many-tries"
  | "limit-reached"
  | "bad-signature"
  | "source-disabled"
  | "secret-missing"
  | "nothing-to-send"
  | "destination-disabled"
  | "server-error";

// What the API answers whenever a request fails, whatever the reason. The code
// is for programs. The message is for a developer reading the answer; the web
// app has its own words for each code.
export interface ErrorResponse {
  error: {
    code: ErrorCode;
    message: string;
    retryAfterSeconds?: number;
  };
}

// How errors are written to the log. A failed query lists every value it was
// given, such as a password hash. Its cause says what went wrong without them.
export function describeError(error: Error) {
  const { name, message, stack = "", code } = (error.cause instanceof Error ? error.cause : error) as Error & {
    code?: unknown;
  };
  return { type: name, message, stack, code };
}
