import type { Source } from "./setup.ts";

// What came back after sending something to an address.
export type AttemptResult =
  | { kind: "response"; status: number; body: string }
  | { kind: "no-response"; reason: string };

// What our own test app does with an event, so failures can be tried without a server.
export const TEST_APP_BEHAVIOURS = ["works", "slow", "fails", "offline"] as const;
export type TestAppBehaviour = (typeof TEST_APP_BEHAVIOURS)[number];

export const RETRY_HOURS = [1, 24, 72] as const;
export type RetryHours = (typeof RETRY_HOURS)[number];
export const DEFAULT_RETRY_HOURS: RetryHours = 24;

export const MAX_SOURCES = 20;
export const MAX_DESTINATIONS = 10;

export interface TestResult {
  at: string;
  durationMs: number;
  result: AttemptResult;
}

export interface ConnectedSource extends Source {
  isEnabled: boolean;
  // Every event from this source is sent to each of these.
  destinationIds: string[];
}

// Setup calls this an app. Without a URL it is our test app.
export interface Destination {
  id: string;
  name: string;
  url: string | null;
  isEnabled: boolean;
  retryHours: number;
  behaviour: TestAppBehaviour;
  lastTest: TestResult | null;
}

export interface Connections {
  sources: ConnectedSource[];
  destinations: Destination[];
}

// What adding something returns: everything, and which one is new.
export interface Added extends Connections {
  id: string;
}
