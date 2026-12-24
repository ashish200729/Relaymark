import {
  addApp,
  addSource,
  countAttempt,
  deleteApp,
  deleteSource,
  readConnections,
  saveTest,
  setRoute,
  updateApp,
  updateSource,
  type AppRow,
  type Database,
} from "@relaymark/db";
import type { SecretBox, SendEvent, SendToTestApp } from "@relaymark/sending";
import {
  MAX_DESTINATIONS,
  MAX_SOURCES,
  type Added,
  type Connections,
  type Destination,
  type RetryHours,
  type SourceKind,
  type TestAppBehaviour,
  type TestResult,
} from "@relaymark/shared";
import { RequestError } from "../lib/request-error.ts";
import { describeSource, replaceSecret, sortSources } from "./sources.ts";

const TEST_LIMIT = { max: 20, windowSeconds: 60 };

const noProject = () => new RequestError("not-found", "Create a project first.");
const noSource = () => new RequestError("not-found", "This source does not exist.");
const notATestApp = () => new RequestError("invalid-request", "Simulated events only go to a test app.");
const noDestination = () => new RequestError("not-found", "This destination does not exist.");

const describeApp = ({ id, name, url, isEnabled, retryHours, behaviour, lastTest }: AppRow): Destination => ({
  id,
  name,
  url,
  isEnabled,
  retryHours,
  behaviour,
  lastTest,
});

interface ConnectionsOptions {
  db: Database;
  webUrl: string;
  secretBox: SecretBox;
  sendEvent: SendEvent;
  sendToTestApp: SendToTestApp;
}

// The sources and destinations of a project, and which goes to which. Every
// change returns all of them, so the web app always shows what was really saved.
export function createConnectionsService({ db, webUrl, secretBox, sendEvent, sendToTestApp }: ConnectionsOptions) {
  async function read(ownerId: string): Promise<Connections> {
    const { sources, apps, routes } = await readConnections(db, ownerId);
    return {
      sources: sortSources(sources).map((source) => ({
        ...describeSource(source, webUrl),
        isEnabled: source.isEnabled,
        destinationIds: routes.filter(({ sourceId }) => sourceId === source.id).map(({ appId }) => appId),
      })),
      destinations: apps.map(describeApp),
    };
  }

  async function readAdded(ownerId: string, added: Awaited<ReturnType<typeof addApp>>, limit: string): Promise<Added> {
    if (!added) throw noProject();
    if (added === "not-a-test-app") throw notATestApp();
    if (added === "limit") throw new RequestError("limit-reached", limit);
    return { id: added.id, ...(await read(ownerId)) };
  }

  async function findApp(ownerId: string, appId: string): Promise<AppRow> {
    const { apps } = await readConnections(db, ownerId);
    const app = apps.find(({ id }) => id === appId);
    if (!app) throw noDestination();
    return app;
  }

  return {
    read,

    async addSource(
      ownerId: string,
      { destinationIds, ...source }: { kind: SourceKind; name: string; destinationIds: string[] },
    ): Promise<Added> {
      const added = await addSource(db, ownerId, { ...source, appIds: destinationIds }, MAX_SOURCES);
      return readAdded(ownerId, added, `A project can have ${MAX_SOURCES} sources.`);
    },

    async changeSource(
      ownerId: string,
      sourceId: string,
      { secret, ...changes }: { name?: string; isEnabled?: boolean; secret?: string },
    ): Promise<Connections> {
      const source = (await read(ownerId)).sources.find(({ id }) => id === sourceId);
      if (!source) throw noSource();
      const replaced = secret === undefined ? {} : replaceSecret(secretBox, source, secret);
      if (!(await updateSource(db, ownerId, sourceId, { ...changes, ...replaced }))) throw noSource();
      return read(ownerId);
    },

    async deleteSource(ownerId: string, sourceId: string): Promise<Connections> {
      if (!(await deleteSource(db, ownerId, sourceId))) throw noSource();
      return read(ownerId);
    },

    async addDestination(
      ownerId: string,
      destination: { name: string; url: string | null; sourceIds: string[] },
    ): Promise<Added> {
      const added = await addApp(db, ownerId, destination, MAX_DESTINATIONS);
      return readAdded(ownerId, added, `A project can have ${MAX_DESTINATIONS} destinations.`);
    },

    async changeDestination(
      ownerId: string,
      appId: string,
      changes: { name?: string; url?: string; isEnabled?: boolean; retryHours?: RetryHours; behaviour?: TestAppBehaviour },
    ): Promise<Connections> {
      const app = await findApp(ownerId, appId);
      const isTestApp = app.url === null;
      if (isTestApp && changes.url !== undefined) throw new RequestError("invalid-request", "The test app has no address.");
      if (!isTestApp && changes.behaviour) {
        throw new RequestError("invalid-request", "Only the test app can be told how to answer.");
      }
      // The last test says nothing about a new address or a new way to answer.
      const isDifferent =
        (changes.url !== undefined && changes.url !== app.url) ||
        (changes.behaviour !== undefined && changes.behaviour !== app.behaviour);
      if (!(await updateApp(db, ownerId, appId, { ...changes, ...(isDifferent && { lastTest: null }) }))) throw noDestination();
      return read(ownerId);
    },

    async deleteDestination(ownerId: string, appId: string): Promise<Connections> {
      if (!(await deleteApp(db, ownerId, appId))) throw noDestination();
      return read(ownerId);
    },

    async connect(ownerId: string, sourceId: string, appId: string, isConnected: boolean): Promise<Connections> {
      const result = await setRoute(db, ownerId, sourceId, appId, isConnected);
      if (result === "not-a-test-app") throw notATestApp();
      if (!result) throw new RequestError("not-found", "This source or destination does not exist.");
      return read(ownerId);
    },

    // Really sends something, so this also says whether the address works.
    async testDestination(ownerId: string, appId: string): Promise<TestResult> {
      const app = await findApp(ownerId, appId);
      const { allowed, retryAfterSeconds } = await countAttempt(db, `test:${ownerId}`, TEST_LIMIT);
      if (!allowed) throw new RequestError("too-many-tries", "Too many tests in a minute.", { retryAfterSeconds });

      const at = new Date().toISOString();
      const event = { type: "relaymark.test", sentAt: at, message: "A test from Relaymark. Nothing happened, so there is nothing to do." };
      const outgoing = { headers: { "content-type": "application/json" }, body: Buffer.from(JSON.stringify(event)) };
      const sent = app.url === null ? await sendToTestApp(app.id, outgoing) : await sendEvent(app.url, outgoing);
      const test = { at, durationMs: sent.durationMs, result: sent.result };
      await saveTest(db, app, test);
      return test;
    },
  };
}

export type ConnectionsService = ReturnType<typeof createConnectionsService>;
