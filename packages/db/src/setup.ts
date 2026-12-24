import { randomBytes } from "node:crypto";
import type { SourceKind } from "@relaymark/shared";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "./client.ts";
import { apps, projects, routes, sources } from "./schema.ts";

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type Project = typeof projects.$inferSelect;

export const newToken = () => randomBytes(24).toString("base64url");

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
// adding everything twice. Events can still arrive while it is locked: they only
// need the project to exist. Returns undefined when there is no project yet.
export function changeProject<Result>(
  db: Database,
  ownerId: string,
  change: (tx: Transaction, project: Project) => Promise<Result>,
): Promise<Result | undefined> {
  return db.transaction(async (tx) => {
    const [project] = await tx.select().from(projects).where(eq(projects.ownerId, ownerId)).for("no key update");
    return project && change(tx, project);
  });
}

export interface SourceChanges {
  add: SourceKind[];
  remove: SourceKind[];
}

// Takes changes instead of the whole list, so a tab that was opened earlier
// cannot remove a source it does not know about. Adding one that is already
// there does nothing, so its address keeps working. Once setup is finished,
// sources are added and deleted one at a time, so this returns false.
export async function changeSources(db: Database, ownerId: string, { add, remove }: SourceChanges): Promise<boolean> {
  const isChanged = await changeProject(db, ownerId, async (tx, { id: projectId, setupFinishedAt }) => {
    if (setupFinishedAt) return false;
    await tx.delete(sources).where(and(eq(sources.projectId, projectId), inArray(sources.kind, remove)));
    const kept = await tx.select({ kind: sources.kind }).from(sources).where(eq(sources.projectId, projectId));
    const added = add.filter((kind) => !kept.some((source) => source.kind === kind));
    if (added.length > 0) {
      await tx.insert(sources).values(added.map((kind) => ({ projectId, kind, token: newToken() })));
    }
    return true;
  });
  return isChanged ?? false;
}

// Every change to one source goes through here, so nobody can reach a source in
// someone else's project. Returns false when it is not theirs, or is gone.
export async function updateSource(
  db: Database,
  ownerId: string,
  sourceId: string,
  changes: Partial<Pick<typeof sources.$inferSelect, "name" | "secret" | "connectedAt" | "lastRefusal" | "isEnabled">>,
): Promise<boolean> {
  const owned = db.select({ id: projects.id }).from(projects).where(eq(projects.ownerId, ownerId));
  const updated = await db
    .update(sources)
    .set(changes)
    .where(and(eq(sources.id, sourceId), inArray(sources.projectId, owned)))
    .returning({ id: sources.id });
  return updated.length > 0;
}

// Setup has one app, which gets the events of every source. Saving again
// corrects it instead of adding another. This is the last step of setup.
export async function saveApp(db: Database, ownerId: string, app: { name: string; url: string | null }): Promise<boolean> {
  const isSaved = await changeProject(db, ownerId, async (tx, { id: projectId, setupFinishedAt }) => {
    const chosen = await tx.select({ id: sources.id }).from(sources).where(eq(sources.projectId, projectId));
    if (chosen.length === 0) return false;

    const [existing] = await tx.select().from(apps).where(eq(apps.projectId, projectId)).orderBy(asc(apps.createdAt)).limit(1);
    // From then on it is changed on the dashboard, where a test app never gets an address.
    if (existing && setupFinishedAt && existing.url !== app.url) return false;
    if (existing) {
      await tx.update(apps).set(app).where(eq(apps.id, existing.id));
    } else {
      const [added] = await tx.insert(apps).values({ projectId, ...app }).returning({ id: apps.id });
      if (!added) throw new Error("The app was not saved");
      await tx.insert(routes).values(chosen.map(({ id }) => ({ sourceId: id, appId: added.id })));
    }
    await tx
      .update(projects)
      .set({ setupFinishedAt: sql`coalesce(${projects.setupFinishedAt}, now())` })
      .where(eq(projects.id, projectId));
    return true;
  });
  return isSaved ?? false;
}
