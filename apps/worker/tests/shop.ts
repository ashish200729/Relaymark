// A project with events to deliver, and apps that really answer.
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import type { TestContext } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { createQueue, saveEvent, schema, type Database } from "@relaymark/db";
import { createSecretBox } from "@relaymark/sending";
import { asc, eq, sql } from "drizzle-orm";

export const SECRETS_KEY = "only-the-tests-use-this-secrets-key";

interface Arrived {
  path: string;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

export type Behaviour = (response: import("node:http").ServerResponse, arrived: Arrived) => void;
export const accept: Behaviour = (response) => void response.end("ok");
export const refuse: Behaviour = (response) => void response.writeHead(500).end("The shop is closed.");
export const ignore: Behaviour = () => {};

// An app that can be told to answer differently from one moment to the next.
export async function startApp(context: TestContext, behaviour: Behaviour = accept) {
  const app = { url: "", behaviour, arrived: [] as Arrived[] };
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const arrived = { path: request.url ?? "", headers: request.headers, body: Buffer.concat(chunks) };
      app.arrived.push(arrived);
      app.behaviour(response, arrived);
    });
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    server.close();
  });
  app.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/webhooks`;
  return app;
}

export async function until<Result>(find: () => Promise<Result | undefined | false>, seconds = 40): Promise<Result> {
  const deadline = Date.now() + seconds * 1_000;
  while (Date.now() < deadline) {
    const found = await find();
    if (found) return found;
    await wait(50);
  }
  throw new Error(`Nothing after ${seconds} seconds`);
}

const only = <Row>([row]: Row[]): Row => {
  if (!row) throw new Error("Nothing was saved");
  return row;
};

export async function createShop(context: TestContext, db: Database, urls: (string | null)[]) {
  const queue = createQueue(db, (error) => console.error(error));
  context.after(() => queue.close());

  const user = only(await db.insert(schema.users).values({ name: "Riya", email: `riya-${randomUUID()}@example.com` }).returning());
  const project = only(await db.insert(schema.projects).values({ ownerId: user.id, name: "Juniper Goods" }).returning());
  const id = randomUUID();
  const secret = createSecretBox(SECRETS_KEY).lock("whsec_made_up", id);
  const source = only(
    await db.insert(schema.sources).values({ id, projectId: project.id, kind: "stripe", token: randomUUID(), secret }).returning(),
  );
  const apps = await db
    .insert(schema.apps)
    .values(urls.map((url, index) => ({ projectId: project.id, name: `App ${index + 1}`, url })))
    .returning();
  await db.insert(schema.routes).values(apps.map((app) => ({ sourceId: source.id, appId: app.id })));

  return {
    db,
    queue,
    source,
    apps,
    async receive(body = Buffer.from('{ "type": "charge.succeeded" }\r\n')) {
      const event = { externalId: randomUUID(), type: "charge.succeeded", headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=old", "user-agent": "Stripe/1.0" } };
      return (await saveEvent(db, queue, source, { ...event, body })).id;
    },
    changeApp: (index: number, changes: Partial<typeof schema.apps.$inferInsert>) =>
      db.update(schema.apps).set(changes).where(eq(schema.apps.id, apps[index]?.id ?? "")),
    readDeliveries: (eventId: string) =>
      db
        .select()
        .from(schema.deliveries)
        .where(eq(schema.deliveries.eventId, eventId))
        .orderBy(sql`array_position(${sql.param(apps.map((app) => app.id))}::uuid[], ${schema.deliveries.appId})`),
    readAttempts: (deliveryId: string) =>
      db
        .select()
        .from(schema.deliveryAttempts)
        .where(eq(schema.deliveryAttempts.deliveryId, deliveryId))
        .orderBy(asc(schema.deliveryAttempts.number)),
  };
}

// Makes the time of a planned attempt come at once.
export async function skipWait(db: Database, deliveryId: string): Promise<void> {
  await db.execute(sql`update pgboss.job set start_after = now() where data ->> 'deliveryId' = ${deliveryId} and state = 'created'`);
  await db.execute(sql`select pg_notify('pgboss_' || left(encode(sha224('pgboss'::bytea), 'hex'), 24), 'deliver')`);
}
