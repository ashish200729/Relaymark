import type { SourceRow } from "@relaymark/db";
import { checkSecret, needsSecret, SOURCE_KINDS, type Source } from "@relaymark/shared";
import { RequestError } from "../lib/request-error.ts";
import type { SecretBox } from "./secret-box.ts";

// What the web app may know about a source. The secret is not part of it.
export const describeSource = ({ id, kind, name, token, secret, connectedAt }: SourceRow, webUrl: string): Source => ({
  id,
  kind,
  name,
  address: new URL(`/in/${token}`, webUrl).href,
  hasSecret: secret !== null,
  isConnected: connectedAt !== null,
});

// The ones picked together during setup were saved at the same moment, so they go
// in the order they were listed there.
export const sortSources = (sources: SourceRow[]) =>
  sources.toSorted(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || SOURCE_KINDS.indexOf(a.kind) - SOURCE_KINDS.indexOf(b.kind),
  );

export function lockSecret(secretBox: SecretBox, { id, kind }: Pick<SourceRow, "id" | "kind">, secret: string): string {
  const problem = needsSecret(kind) ? checkSecret(kind, secret) : "This source does not use a signing secret.";
  if (problem) throw new RequestError("invalid-request", problem);
  return secretBox.lock(secret, id);
}
