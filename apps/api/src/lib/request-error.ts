import type { ErrorCode } from "@relaymark/shared";

const statusCodes: Record<ErrorCode, number> = {
  "invalid-request": 400,
  "wrong-credentials": 401,
  "bad-signature": 401,
  "not-signed-in": 401,
  forbidden: 403,
  "source-disabled": 403,
  "secret-missing": 403,
  "not-found": 404,
  "email-taken": 409,
  "limit-reached": 409,
  "nothing-to-send": 409,
  "destination-disabled": 409,
  "leaked-password": 422,
  "too-many-tries": 429,
  "server-error": 500,
};

// Throw this from anywhere to refuse a request. plugins/errors.ts answers it.
export class RequestError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly retryAfterSeconds?: number;

  constructor(code: ErrorCode, message: string, details: { statusCode?: number; retryAfterSeconds?: number } = {}) {
    super(message);
    this.code = code;
    this.statusCode = details.statusCode ?? statusCodes[code];
    this.retryAfterSeconds = details.retryAfterSeconds;
  }
}
