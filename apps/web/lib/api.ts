import "server-only";
import { WEB_SECRET_HEADER, type User } from "@relaymark/shared";

const TIMEOUT_MS = 5_000;

function readEnv(name: "API_URL" | "WEB_SECRET"): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export const getApiUrl = (path: string) => new URL(path, readEnv("API_URL"));

export const getWebSecretHeader = () => [WEB_SECRET_HEADER, readEnv("WEB_SECRET")] as const;

export const hasSessionCookie = (cookie: string | null): cookie is string =>
  cookie?.includes("relaymark.session_token=") ?? false;

// Who a cookie belongs to. The API checks it against the database every time,
// so signing out takes effect at once.
export async function fetchUser(cookie: string | null): Promise<User | null> {
  if (!hasSessionCookie(cookie)) return null;

  const response = await fetch(getApiUrl("/api/me"), {
    headers: { cookie },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`The API answered ${response.status}`);
  return (await response.json()) as User;
}
