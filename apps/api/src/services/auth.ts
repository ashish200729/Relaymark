import { countAttempt, schema, type Database } from "@relaymark/db";
import { CLIENT_IP_HEADER, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@relaymark/shared";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware } from "better-auth/api";
import type { FastifyBaseLogger } from "fastify";
import { RequestError } from "../lib/request-error.ts";

const SESSION_SECONDS = 30 * 24 * 60 * 60;

// Better Auth already limits each address to 3 tries in 10 seconds. These also
// limit each account: from one address, and from all of them for someone who keeps
// changing it. The second is higher, so a stranger who knows an email cannot easily
// lock its owner out.
const SIGN_IN_LIMIT = { max: 20, windowSeconds: 15 * 60 };
const SIGN_IN_LIMIT_ANYWHERE = { max: 200, windowSeconds: 15 * 60 };

interface Credentials {
  email: string;
  password: string;
}

export interface AuthOptions {
  db: Database;
  secret: string;
  webUrl: string;
  isBreachedPassword: (password: string) => Promise<boolean>;
  log: FastifyBaseLogger;
}

export function createAuth({ db, secret, webUrl, isBreachedPassword, log }: AuthOptions) {
  return betterAuth({
    baseURL: webUrl,
    secret,
    database: drizzleAdapter(db, { provider: "pg", schema, usePlural: true, transaction: true }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
    },
    // A fixed length. Extending it would need a new cookie from the API, and
    // pages read the session on the web server, which cannot pass one on.
    session: { expiresIn: SESSION_SECONDS, disableSessionRefresh: true },
    rateLimit: {
      enabled: true,
      // Enough for an office, and too few to make accounts by the hundred.
      customRules: { "/sign-up/email": { window: 60 * 60, max: 20 } },
      customStorage: {
        async consume(key, { max, window }) {
          const { allowed, retryAfterSeconds } = await countAttempt(db, key, { max, windowSeconds: window });
          return { allowed, retryAfter: retryAfterSeconds };
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async ({ path, body, headers }) => {
        if (path === "/sign-in/email") {
          const { email } = body as Credentials;
          const account = `sign-in:${email.toLowerCase()}`;
          const here = await countAttempt(db, `${account}:${headers?.get(CLIENT_IP_HEADER) ?? ""}`, SIGN_IN_LIMIT);
          const anywhere = here.allowed ? await countAttempt(db, account, SIGN_IN_LIMIT_ANYWHERE) : here;
          if (!anywhere.allowed) {
            throw new RequestError("too-many-tries", "Too many tries for this account.", { retryAfterSeconds: anywhere.retryAfterSeconds });
          }
        }
        if (path === "/sign-up/email") {
          const { password } = body as Credentials;
          if (password.length >= PASSWORD_MIN_LENGTH && (await isBreachedPassword(password))) {
            throw new RequestError("leaked-password", "This password has appeared in a data breach.");
          }
        }
      }),
    },
    advanced: {
      cookiePrefix: "relaymark",
      database: { generateId: "uuid" },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
    logger: {
      log: (level, message, ...details) => {
        log[level]({ err: details.find((detail) => detail instanceof Error) }, message);
      },
    },
    // Anything that is not Better Auth's own error reaches plugins/errors.ts,
    // instead of being printed to the console.
    onAPIError: { throw: true },
  });
}

export type Auth = ReturnType<typeof createAuth>;

export async function readUser(auth: Auth, headers: Headers): Promise<{ id: string; email: string } | null> {
  const session = await auth.api.getSession({ headers });
  return session && { id: session.user.id, email: session.user.email };
}
