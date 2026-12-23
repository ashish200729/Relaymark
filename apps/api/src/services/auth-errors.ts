import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@relaymark/shared";
import { RequestError } from "../lib/request-error.ts";

const passwordLength = `Use ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters for the password.`;

const knownErrors: Record<string, () => RequestError> = {
  INVALID_EMAIL_OR_PASSWORD: () => new RequestError("wrong-credentials", "The email or password is incorrect."),
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: () => new RequestError("email-taken", "This email already has an account."),
  PASSWORD_TOO_SHORT: () => new RequestError("invalid-request", passwordLength),
  PASSWORD_TOO_LONG: () => new RequestError("invalid-request", passwordLength),
};

// Better Auth has its own way of reporting errors. This turns it into ours.
export async function readAuthError(response: Response): Promise<Error> {
  if (response.status === 429) {
    const retryAfterSeconds = Number(response.headers.get("x-retry-after"));
    return new RequestError("too-many-tries", "Too many tries from this address.", { retryAfterSeconds });
  }
  if (response.status === 403) return new RequestError("forbidden", "This request came from another website.");

  const { code = "" } = (await response.json()) as { code?: string };
  // One we do not know is a surprise, so it is logged like any other fault.
  return knownErrors[code]?.() ?? new Error(`Better Auth answered ${response.status} ${code}`);
}
