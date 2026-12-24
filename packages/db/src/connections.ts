import type { SourceKind, TestResult } from "@relaymark/shared";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "./client.ts";
import { isOfPlayground, PLAYGROUND_APPS } from "./playground.ts";
import { apps, projects, routes, sources } from "./schema.ts";
import { changeProject, newToken } from "./setup.ts";

export type SourceRow = typeof sources.$inferSelect;
export type AppRow = typeof apps.$inferSelect;

export async function readConnections(db: Database, ownerId: string) {
  const mine = eq(projects.ownerId, ownerId);
  const [sourceRows, appRows, routeRows] = await Promise.all([
    db.select({ source: sources }).from(sources).innerJoin(projects, eq(projects.id, sources.projectId)).where(mine),
    db
      .select({ app: apps })
      .from(apps)
      .innerJoin(projects, eq(projects.id, apps.projectId))
      .where(mine)
      .orderBy(asc(apps.createdAt), asc(apps.id)),
    db
      .select({ sourceId: routes.sourceId, appId: routes.appId })
      .from(routes)
      .innerJoin(sources, eq(sources.id, routes.sourceId))
      .innerJoin(projects, eq(projects.id, sources.projectId))
      .where(mine),
  ]);
  return { sources: sourceRows.map(({ source }) => source), apps: appRows.map(({ app }) => app), routes: routeRows };
}

// "limit" when the project already has as many as it can. What the playground made
// for itself takes nobody's place.
type AddResult = { id: string } | "limit" | undefined;

// The playground makes up events, and nobody's real app should ever get those.
const REFUSED = "not-a-test-app";

interface NewSource {
  kind: SourceKind;
  name: string;
  appIds: string[];
}

export function addSource(db: Database, ownerId: string, { kind, name, appIds }: NewSource, max: number): Promise<AddResult> {
  return changeProject(db, ownerId, async (tx, { id: projectId }) => {
    const [existing] = await tx
      .select({ amount: count() })
      .from(sources)
      .where(and(eq(sources.projectId, projectId), eq(sources.isSimulated, false)));
    if (existing && existing.amount >= max) return "limit";

    const [source] = await tx.insert(sources).values({ projectId, kind, name, token: newToken() }).returning({ id: sources.id });
    if (!source) throw new Error("The source was not saved");
    // Skips an app that is gone, or was never theirs.
    const to = await tx.select({ id: apps.id }).from(apps).where(and(eq(apps.projectId, projectId), inArray(apps.id, appIds)));
    if (to.length > 0) await tx.insert(routes).values(to.map(({ id }) => ({ sourceId: source.id, appId: id })));
    return source;
  });
}

interface NewApp {
  name: string;
  url: string | null;
  sourceIds: string[];
}

export function addApp(db: Database, ownerId: string, { name, url, sourceIds }: NewApp, max: number): Promise<AddResult | typeof REFUSED> {
  return changeProject(db, ownerId, async (tx, { id: projectId }) => {
    const existing = await tx.select({ isOfPlayground }).from(apps).where(eq(apps.projectId, projectId));
    const ofPlayground = existing.filter((app) => app.isOfPlayground).length;
    if (existing.length - Math.min(ofPlayground, PLAYGROUND_APPS.length) >= max) return "limit";

    const from = await tx
      .select({ id: sources.id, isSimulated: sources.isSimulated })
      .from(sources)
      .where(and(eq(sources.projectId, projectId), inArray(sources.id, sourceIds)));
    if (url !== null && from.some(({ isSimulated }) => isSimulated)) return REFUSED;
    const [app] = await tx.insert(apps).values({ projectId, name, url }).returning({ id: apps.id });
    if (!app) throw new Error("The app was not saved");
    if (from.length > 0) await tx.insert(routes).values(from.map(({ id }) => ({ sourceId: id, appId: app.id })));
    return app;
  });
}

// The next functions return false when what they change is not theirs, or is gone.
export async function deleteSource(db: Database, ownerId: string, sourceId: string): Promise<boolean> {
  const isDeleted = await changeProject(db, ownerId, async (tx, { id: projectId }) => {
    const deleted = await tx
      .delete(sources)
      .where(and(eq(sources.id, sourceId), eq(sources.projectId, projectId)))
      .returning({ id: sources.id });
    return deleted.length > 0;
  });
  return isDeleted ?? false;
}

export async function updateApp(
  db: Database,
  ownerId: string,
  appId: string,
  changes: Partial<Pick<AppRow, "name" | "url" | "isEnabled" | "retryHours" | "behaviour" | "lastTest">>,
): Promise<boolean> {
  const owned = db.select({ id: projects.id }).from(projects).where(eq(projects.ownerId, ownerId));
  const updated = await db
    .update(apps)
    .set(changes)
    .where(and(eq(apps.id, appId), inArray(apps.projectId, owned)))
    .returning({ id: apps.id });
  return updated.length > 0;
}

export async function deleteApp(db: Database, ownerId: string, appId: string): Promise<boolean> {
  const isDeleted = await changeProject(db, ownerId, async (tx, { id: projectId }) => {
    const deleted = await tx
      .delete(apps)
      .where(and(eq(apps.id, appId), eq(apps.projectId, projectId)))
      .returning({ id: apps.id });
    return deleted.length > 0;
  });
  return isDeleted ?? false;
}

// A test can take a while. Its answer is dropped when the app was changed in the
// meantime, because it says nothing about the new address.
export async function saveTest(db: Database, tested: AppRow, lastTest: TestResult): Promise<void> {
  await db
    .update(apps)
    .set({ lastTest })
    .where(and(eq(apps.id, tested.id), sql`${apps.url} is not distinct from ${tested.url}`, eq(apps.behaviour, tested.behaviour)));
}

// Starts or stops sending the events of one source to one app. Changes one pair
// at a time, so two quick changes cannot undo each other.
export async function setRoute(
  db: Database,
  ownerId: string,
  sourceId: string,
  appId: string,
  isConnected: boolean,
): Promise<boolean | typeof REFUSED> {
  const isChanged = await changeProject(db, ownerId, async (tx, { id: projectId }) => {
    const [pair] = await tx
      .select({ sourceId: sources.id, appId: apps.id, isRefused: sql<boolean>`${sources.isSimulated} and ${apps.url} is not null` })
      .from(sources)
      .innerJoin(apps, eq(apps.projectId, sources.projectId))
      .where(and(eq(sources.projectId, projectId), eq(sources.id, sourceId), eq(apps.id, appId)));
    if (!pair) return false;
    if (isConnected && pair.isRefused) return REFUSED;
    if (isConnected) await tx.insert(routes).values({ sourceId, appId }).onConflictDoNothing();
    else await tx.delete(routes).where(and(eq(routes.sourceId, sourceId), eq(routes.appId, appId)));
    return true;
  });
  return isChanged ?? false;
}
