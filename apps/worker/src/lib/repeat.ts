import { setTimeout as sleep } from "node:timers/promises";

export interface RepeatOptions {
  intervalMs: number;
  signal: AbortSignal;
  onError: (error: unknown) => void;
}

// Runs a job over and over until the signal aborts. A failed run is reported
// and tried again, so a short database outage never stops the worker. An abort
// lets the current run finish.
export async function repeat(job: () => Promise<void>, options: RepeatOptions): Promise<void> {
  const { intervalMs, signal, onError } = options;
  while (!signal.aborted) {
    try {
      await job();
    } catch (error) {
      onError(error);
    }
    await sleep(intervalMs, undefined, { signal }).catch(() => {});
  }
}
