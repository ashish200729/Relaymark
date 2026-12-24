import type { Refusal } from "./events.ts";

export const SOURCE_KINDS = ["stripe", "shopify", "github", "custom"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

// A service that sends webhooks, and the address it sends them to.
export interface Source {
  id: string;
  kind: SourceKind;
  // What someone called a custom source.
  name: string | null;
  address: string;
  // The signing secret itself never leaves the API.
  hasSecret: boolean;
  // An event has arrived, so the address and the secret are right.
  isConnected: boolean;
  // Made by the playground, and only for it.
  isSimulated: boolean;
  // The last event we refused, until one is accepted.
  lastRefusal: Refusal | null;
}

// Where events are delivered. Without an address of its own, it is our test app.
export interface App {
  name: string;
  url: string | null;
}

export interface Setup {
  project: { name: string } | null;
  sources: Source[];
  app: App | null;
  isFinished: boolean;
}

export type SetupPage = "project" | "sources" | "connect" | "app";
export type SetupStep = Exclude<SetupPage, "app"> | "done";

// Worked out from what is saved, so there is no separate record of progress
// that could disagree with it. Having finished is the one thing that is saved:
// someone who later deletes every source still belongs on the dashboard.
export function getSetupStep({ project, sources, isFinished }: Setup): SetupStep {
  if (isFinished) return "done";
  if (!project) return "project";
  return sources.length === 0 ? "sources" : "connect";
}

// The setup pages that make sense at each step. After setup, everything is
// changed on the dashboard.
export const openPages: Record<SetupStep, readonly SetupPage[]> = {
  project: ["project"],
  sources: ["project", "sources"],
  connect: ["project", "sources", "connect", "app"],
  done: [],
};

// The rules for what people type. The web app uses them to help, and the API to
// refuse. Each returns what is wrong, or nothing.
const NAME_MAX_LENGTH = 60;
const SECRET_MAX_LENGTH = 256;
const URL_MAX_LENGTH = 2_048;

export function checkName(name: string): string | undefined {
  if (!name) return "Enter a name.";
  if (name.length > NAME_MAX_LENGTH) return `Use ${NAME_MAX_LENGTH} characters or fewer.`;
  if (/\p{Cc}/u.test(name)) return "Use only letters, numbers and symbols.";
}

// A custom source has nothing to sign with, so its address is what is private.
export const needsSecret = (kind: SourceKind) => kind !== "custom";

// Nothing is left to do here before its events are accepted.
export const isReady = ({ kind, name, hasSecret }: Pick<Source, "kind" | "name" | "hasSecret">) =>
  needsSecret(kind) ? hasSecret : name !== null;

export function checkSecret(kind: SourceKind, secret: string): string | undefined {
  if (!secret) return "Paste the signing secret.";
  if (kind === "stripe" && !secret.startsWith("whsec_")) return "A Stripe signing secret starts with whsec_.";
  if (/\s/.test(secret)) return "Remove the spaces from the secret.";
  if (secret.length > SECRET_MAX_LENGTH) return "That is too long to be a signing secret.";
}

export function checkAppUrl(url: string): string | undefined {
  if (!url) return "Enter the address events should go to.";
  if (url.length > URL_MAX_LENGTH) return `Use ${URL_MAX_LENGTH} characters or fewer.`;
  if (/\s/.test(url)) return "Remove the space from the address.";
  const parsed = URL.canParse(url) ? new URL(url) : undefined;
  if (parsed?.protocol !== "https:") return "Start with https://, so events are sent securely.";
  if (parsed.username || parsed.password) return "Remove the username and password from the address.";
  // Only for a helpful message. The worker must still check where a name leads
  // before it connects.
  const host = parsed.hostname.replace(/\.$/, "");
  if (!host.includes(".") || /\.(local|localhost|internal)$/.test(host)) {
    return "Use an address that is open to the internet.";
  }
  if (/^[\d.]+$/.test(host)) return "Use a domain name instead of an IP address.";
}
