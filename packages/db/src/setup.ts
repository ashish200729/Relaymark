import { randomBytes } from "node:crypto";
import type { SourceKind } from "@relaymark/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Database } from "./client.ts";
import { apps, projects, sources } from "./schema.ts";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

const newToken = () => randomBytes(24).toString("base64url");

export async function readSetup(db: Database, ownerId: string) {
  const [project] = await db.select().from(projects).where(eq(projects.ownerId, ownerId));
  if (!project) return { project: null, sources: [], app: null };

  const [sourceRows, [app]] = await Promise.all([
    db.select().from(sources).where(eq(sources.projectId, project.id)),
    db.select().from(apps).where(eq(apps.projectId, project.id)).orderBy(asc(apps.createdAt)).limit(1),
  ]);
  return { project, sources: sourceRows, app: app ?? null };
}

export async function saveProject(db: Database, ownerId: string, name: string): Promise<void> {
  await db.insert(projects).values({ ownerId, name }).onConflictDoUpdate({ target: projects.ownerId, set: { name } });
}

// Locks the project, so a double click or a second tab waits its turn instead of
// adding everything twice. Returns false when there is no project yet.
function changeProject(db: Database, ownerId: string, change: (tx: Transaction, projectId: string) => Promise<void>) {
  return db.transaction(async (tx) => {
    const [project] = await tx.select().from(projects).where(eq(projects.ownerId, ownerId)).for("update");
    if (!project) return false;
    await change(tx, project.id);
    return true;
  });
}

export interface SourceChanges {
  add: SourceKind[];
  remove: SourceKind[];
}

// Takes changes instead of the whole list, so a tab that was opened earlier
// cannot remove a source it does not know about. Adding one that is already
// there does nothing, so its address keeps working.
export function changeSources(db: Database, ownerId: string, { add, remove }: SourceChanges): Promise<boolean> {
  return changeProject(db, ownerId, async (tx, projectId) => {
    await tx.delete(sources).where(and(eq(sources.projectId, projectId), inArray(sources.kind, remove)));
    const kept = await tx.select({ kind: sources.kind }).from(sources).where(eq(sources.projectId, projectId));
    const added = add.filter((kind) => !kept.some((source) => source.kind === kind));
    if (added.length > 0) {
      await tx.insert(sources).values(added.map((kind) => ({ projectId, kind, token: newToken() })));
    }
  });
}

// Every change to one source goes through here, so nobody can reach a source in
// someone else's project. Returns false when it is not theirs, or is gone.
export async function updateSource(
  db: Database,
  ownerId: string,
  sourceId: string,
  changes: Partial<Pick<typeof sources.$inferSelect, "name" | "secret" | "connectedAt">>,
): Promise<boolean> {
  const owned = db.select({ id: projects.id }).from(projects).where(eq(projects.ownerId, ownerId));
  const updated = await db
    .update(sources)
    .set(changes)
    .where(and(eq(sources.id, sourceId), inArray(sources.projectId, owned)))
    .returning({ id: sources.id });
  return updated.length > 0;
}

// Setup has one app. Saving again corrects it instead of adding another.
export function saveApp(db: Database, ownerId: string, app: { name: string; url: string | null }): Promise<boolean> {
  return changeProject(db, ownerId, async (tx, projectId) => {
    const [existing] = await tx.select().from(apps).where(eq(apps.projectId, projectId)).orderBy(asc(apps.createdAt)).limit(1);
    if (existing) await tx.update(apps).set(app).where(eq(apps.id, existing.id));
    else await tx.insert(apps).values({ projectId, ...app });
  });
}
