import "server-only";
import { WEB_SECRET_HEADER, type Connections, type Setup, type User } from "@relaymark/shared";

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

// Reads something private. The API checks the cookie against the database every
// time, so signing out takes effect at once. Returns null when it is not valid.
async function fetchPrivate<Data>(path: string, cookie: string | null): Promise<Data | null> {
  if (!hasSessionCookie(cookie)) return null;

  const response = await fetch(getApiUrl(path), {
    headers: { cookie },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`The API answered ${response.status}`);
  return (await response.json()) as Data;
}

export const fetchUser = (cookie: string | null) => fetchPrivate<User>("/api/me", cookie);
export const fetchConnections = (cookie: string | null) => fetchPrivate<Connections>("/api/connections", cookie);
export const fetchSetup = (cookie: string | null) => fetchPrivate<Setup>("/api/setup", cookie);
