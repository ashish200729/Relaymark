import {
  changeSources,
  readSetup,
  saveApp,
  saveProject,
  updateSource,
  type Database,
  type SourceChanges,
} from "@relaymark/db";
import type { SecretBox } from "@relaymark/sending";
import { SOURCE_KINDS, type App, type Setup } from "@relaymark/shared";
import { RequestError } from "../lib/request-error.ts";
import { describeSource, replaceSecret } from "./sources.ts";

const outOfOrder = () => new RequestError("not-found", "This step of setup is not open.");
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
      sources: inOrder.map((source) => describeSource(source, webUrl)),
      app: app && { name: app.name, url: app.url },
      isFinished: Boolean(project?.setupFinishedAt),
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
      if (!(await changeSources(db, ownerId, changes))) throw outOfOrder();
      return read(ownerId);
    },

    async nameSource(ownerId: string, sourceId: string, name: string): Promise<Setup> {
      const { kind } = await findSource(ownerId, sourceId);
      if (kind !== "custom") throw new RequestError("invalid-request", "Only a custom source can be named.");
      if (!(await updateSource(db, ownerId, sourceId, { name }))) throw noSource();
      return read(ownerId);
    },

    async setSecret(ownerId: string, sourceId: string, secret: string): Promise<Setup> {
      const { kind } = await findSource(ownerId, sourceId);
      const replaced = replaceSecret(secretBox, { id: sourceId, kind }, secret);
      if (!(await updateSource(db, ownerId, sourceId, replaced))) throw noSource();
      return read(ownerId);
    },

    async setApp(ownerId: string, app: App): Promise<Setup> {
      if (!(await saveApp(db, ownerId, app))) throw outOfOrder();
      return read(ownerId);
    },
  };
}

export type SetupService = ReturnType<typeof createSetupService>;
