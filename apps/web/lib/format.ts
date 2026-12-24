const number = new Intl.NumberFormat("en");

export const formatNumber = (value: number) => number.format(value);

export function formatCount(count: number, singular: string, plural = `${singular}s`): string {
  return `${formatNumber(count)} ${count === 1 ? singular : plural}`;
}

const list = new Intl.ListFormat("en");
const MAX_NAMED = 3;

// "Stripe and GitHub", or "5 sources" when there are too many to name.
export const formatNames = (names: string[], singular: string) =>
  names.length > MAX_NAMED ? formatCount(names.length, singular) : list.format(names);

export function formatDuration(ms: number): string {
  if (ms < 1) return "under 1 ms";
  if (ms < 1_000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1_000).toFixed(1)} s`;
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
}

export const formatHours = (hours: number) => (hours < 24 ? formatCount(hours, "hour") : formatCount(hours / 24, "day"));

export function formatWait(seconds: number): string {
  return seconds < 60 ? formatCount(seconds, "second") : formatCount(Math.ceil(seconds / 60), "minute");
}

export function formatBytes(bytes: number): string {
  if (bytes < 1_024) return `${bytes} B`;
  const inKb = bytes / 1_024;
  return inKb < 1_024 ? `${Number(inKb.toFixed(1))} KB` : `${Number((inKb / 1_024).toFixed(1))} MB`;
}
