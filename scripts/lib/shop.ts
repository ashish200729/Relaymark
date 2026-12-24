// A made-up shop on a running copy of Relaymark. It signs up, sets up and sends
// events through the same addresses as everybody else, so it proves that they work.
import { randomBytes, randomUUID } from "node:crypto";
import type { Connections, Received, SourceKind } from "@relaymark/shared";
import { makeOrder, makePayment, makePlacedOrder, makePush, makeShippedOrder, makeStockChange, type Moment, type Random } from "@relaymark/shared/samples";
import { makeSampleRequest, type SampleRequest } from "../../apps/api/src/demo/sample-request.ts";

const KINDS: SourceKind[] = ["stripe", "shopify", "github", "custom"];

export async function openShop(webUrl: string) {
  const email = `riya-${randomUUID().slice(0, 8)}@example.com`;
  const password = randomBytes(15).toString("base64url");
  let cookie = "";

  async function request<Answer>(method: "GET" | "POST" | "PUT" | "PATCH", path: string, body?: object): Promise<Answer> {
    const response = await fetch(new URL(`/api/${path}`, webUrl), {
      method,
      headers: { origin: new URL(webUrl).origin, cookie, ...(body && { "content-type": "application/json" }) },
      body: body && JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${method} /api/${path} answered ${response.status}: ${await response.text()}`);
    const cookies = response.headers.getSetCookie().map((each) => each.split(";")[0]);
    if (cookies.length > 0) cookie = cookies.join("; ");
    return (await response.json()) as Answer;
  }

  await request("POST", "auth/sign-up/email", { email, password });
  await request("PUT", "setup/project", { name: "Juniper Goods" });
  await request("PATCH", "setup/sources", { add: KINDS, remove: [] });
  await request("PUT", "setup/app", { name: "Shop app", url: null });

  const { sources } = await request<Connections>("GET", "connections");
  const secrets = new Map<SourceKind, string>();
  for (const { id, kind } of sources) {
    if (kind === "custom") {
      await request("PATCH", `sources/${id}`, { name: "Warehouse scanner" });
      continue;
    }
    const secret = `whsec_${randomBytes(24).toString("hex")}`;
    secrets.set(kind, secret);
    await request("PATCH", `sources/${id}`, { secret });
  }
  const sourceIds = sources.filter(({ kind }) => kind !== "github").map(({ id }) => id);
  await request("POST", "destinations", { name: "Emails", url: null, sourceIds });

  return {
    email,
    password,
    request,
    addresses: new Map(sources.map(({ kind, address }) => [kind, address])),
    sign: (moment: Moment) => makeSampleRequest(moment, secrets.get(moment.kind)),
    async send(kind: SourceKind, { headers, body }: SampleRequest): Promise<Received | undefined> {
      const address = sources.find((source) => source.kind === kind)?.address;
      if (!address) throw new Error(`There is no ${kind} source`);
      const response = await fetch(address, { method: "POST", headers, body });
      return response.ok ? ((await response.json()) as Received) : undefined;
    },
  };
}

// What such a shop would send, in the order it happens.
export function makeMoments(random: Random, amount: number): Moment[] {
  const moments: Moment[] = [];
  for (let number = 4_181; moments.length < amount; number += 1) {
    const order = makeOrder(random, number);
    moments.push(makePayment(random, order), makePlacedOrder(random, order));
    if (random() < 0.6) moments.push(makeShippedOrder(random, order));
    if (random() < 0.4) moments.push(makeStockChange(random));
    if (random() < 0.2) moments.push(makePush(random));
  }
  return moments.slice(0, amount);
}
