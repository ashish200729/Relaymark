import {
  listAttention,
  previewReplay,
  readReplay,
  startReplay,
  type AttentionRow,
  type Database,
  type DeliveryFilter,
  type DeliverySelection,
  type Queue,
  type ReplayRow,
} from "@relaymark/db";
import type { AttentionGroup, AttentionItem, AttentionPage, Replay, ReplayPreview } from "@relaymark/shared";
import { RequestError } from "../lib/request-error.ts";
import { describeResult, describeTries, kindNames } from "./events.ts";

const describeReplay = ({ at, nextAttemptAt, triesUntil, ...replay }: ReplayRow): Replay => ({
  ...replay,
  ...describeTries({ nextAttemptAt, triesUntil }),
  at: at.toISOString(),
});

function describeItem({ sourceName, receivedAt, lastAttemptAt, finishedAt, responseStatus, responseBody, error, ...item }: AttentionRow): AttentionItem {
  return {
    ...item,
    source: sourceName ?? kindNames[item.kind],
    receivedAt: receivedAt.toISOString(),
    lastAttemptAt: lastAttemptAt?.toISOString() ?? null,
    gaveUpAt: (finishedAt ?? lastAttemptAt ?? receivedAt).toISOString(),
    result: describeResult(responseStatus, responseBody, error),
  };
}

type ReasonRow = Awaited<ReturnType<typeof listAttention>>["reasons"][number];

// One group for each destination, from a row for each different answer.
function groupReasons(rows: ReasonRow[]): AttentionGroup[] {
  const groups = new Map<string, AttentionGroup>();
  for (const { deliveries, incidentIds, responseStatus, error, ...destination } of rows) {
    const group = groups.get(destination.destinationId) ?? { ...destination, deliveries: 0, reasons: [], incidentIds: [] };
    const result = describeResult(responseStatus, null, error);
    group.deliveries += deliveries;
    group.incidentIds = [...new Set([...group.incidentIds, ...incidentIds])];
    if (result) group.reasons.push({ result, deliveries });
    groups.set(destination.destinationId, group);
  }
  return [...groups.values()].sort((one, other) => other.deliveries - one.deliveries);
}

// Sending again what did not arrive. Everything here belongs to the person who asks.
export function createReplaysService({ db, queue }: { db: Database; queue: Queue }) {
  async function preview(ownerId: string, selection: DeliverySelection): Promise<ReplayPreview> {
    const { destinations, events } = await previewReplay(db, ownerId, selection);
    const add = (rows: typeof destinations) => rows.reduce((sum, { deliveries }) => sum + deliveries, 0);
    const enabled = destinations.filter(({ isEnabled }) => isEnabled);
    return {
      deliveries: add(enabled),
      events,
      destinations: enabled.map(({ id, name, deliveries }) => ({ id, name, deliveries })),
      disabled: add(destinations.filter(({ isEnabled }) => !isEnabled)),
    };
  }

  async function read(ownerId: string, replayId: string): Promise<Replay> {
    const replay = await readReplay(db, ownerId, replayId);
    if (!replay) throw new RequestError("not-found", "This replay does not exist.");
    return describeReplay(replay);
  }

  return {
    preview,
    read,

    async start(ownerId: string, selection: DeliverySelection): Promise<Replay> {
      const id = await startReplay(db, queue, ownerId, selection);
      if (id) return read(ownerId, id);
      const { disabled } = await preview(ownerId, selection);
      if (disabled > 0) throw new RequestError("destination-disabled", "The destination is disabled. Enable it, then send this again.");
      throw new RequestError("nothing-to-send", "There is nothing left to send: it arrived, or is already on its way.");
    },

    // The last time someone sent several again, so a page that is opened later can
    // still show how far it is.
    async readLatest(ownerId: string): Promise<{ replay: Replay | null }> {
      const replay = await readReplay(db, ownerId);
      return { replay: replay ? describeReplay(replay) : null };
    },

    async listAttention(ownerId: string, filter: Omit<DeliveryFilter, "status">, limit: number): Promise<AttentionPage> {
      const { items, reasons } = await listAttention(db, ownerId, filter, limit);
      const groups = groupReasons(reasons);
      const total = groups.reduce((sum, { deliveries }) => sum + deliveries, 0);
      return { items: items.map(describeItem), groups, total, hasMore: total > items.length };
    },
  };
}

export type ReplaysService = ReturnType<typeof createReplaysService>;
