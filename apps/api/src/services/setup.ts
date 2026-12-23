import {
  changeSources,
  readSetup,
  saveApp,
  saveProject,
  updateSource,
  type Database,
  type SourceChanges,
} from "@relaymark/db";
import {
  checkSecret,
  needsSecret,
  SOURCE_KINDS,
  type App,
  type Setup,
} from "@relaymark/shared";
import { receiveSampleEvent } from "../demo/sample-check.ts";
import { RequestError } from "../lib/request-error.ts";
import type { SecretBox } from "./secret-box.ts";

const noProject = () => new RequestError("not-found", "Create a project first.");
const noSource = () => new RequestError("not-found", "This source does not exist.");

export interface SetupOptions {
  db: Database;
  webUrl: string;
  secretBox: SecretBox;
}

// What someone has set up so far. Every change returns the whole setup, so the
// web app always shows what was really saved.
export function createSetupService({ db, webUrl, secretBox }: SetupOptions) {
  async function read(ownerId: string): Promise<Setup> {
    const { project, sources, app } = await readSetup(db, ownerId);
    const inOrder = sources.toSorted((a, b) => SOURCE_KINDS.indexOf(a.kind) - SOURCE_KINDS.indexOf(b.kind));
    return {
      project: project && { name: project.name },
      sources: inOrder.map(({ id, kind, name, token, secret, connectedAt }) => ({
        id,
        kind,
        name,
        address: new URL(`/in/${token}`, webUrl).href,
        hasSecret: secret !== null,
        isConnected: connectedAt !== null,
      })),
      app: app && { name: app.name, url: app.url },
    };
  }

  async function findSource(ownerId: string, sourceId: string) {
    const { sources } = await read(ownerId);
    const source = sources.find(({ id }) => id === sourceId);
    if (!source) throw noSource();
    return source;
  }

  return {
    read,

    async nameProject(ownerId: string, name: string): Promise<Setup> {
      await saveProject(db, ownerId, name);
      return read(ownerId);
    },

    async changeSources(ownerId: string, changes: SourceChanges): Promise<Setup> {
      if (!(await changeSources(db, ownerId, changes))) throw noProject();
      return read(ownerId);
    },

    async nameSource(ownerId: string, sourceId: string, name: string): Promise<Setup> {
      const { kind } = await findSource(ownerId, sourceId);
      if (kind !== "custom") throw new RequestError("invalid-request", "Only a custom source can be named.");
      if (!(await updateSource(db, ownerId, sourceId, { name }))) throw noSource();
      return read(ownerId);
    },

    // A new secret has not been proved to work, so the source has to be checked again.
    async setSecret(ownerId: string, sourceId: string, secret: string): Promise<Setup> {
      const { kind } = await findSource(ownerId, sourceId);
      const problem = needsSecret(kind) ? checkSecret(kind, secret) : "This source does not use a signing secret.";
      if (problem) throw new RequestError("invalid-request", problem);

      const locked = secretBox.lock(secret, sourceId);
      if (!(await updateSource(db, ownerId, sourceId, { secret: locked, connectedAt: null }))) throw noSource();
      return read(ownerId);
    },

    async checkSource(ownerId: string, sourceId: string): Promise<Setup> {
      const { kind, hasSecret } = await findSource(ownerId, sourceId);
      if (needsSecret(kind) && !hasSecret) throw new RequestError("invalid-request", "Save the signing secret first.");

      const { receivedAt } = await receiveSampleEvent();
      if (!(await updateSource(db, ownerId, sourceId, { connectedAt: receivedAt }))) throw noSource();
      return read(ownerId);
    },

    async setApp(ownerId: string, app: App): Promise<Setup> {
      if (!(await saveApp(db, ownerId, app))) throw noProject();
      return read(ownerId);
    },
  };
}

export type SetupService = ReturnType<typeof createSetupService>;
