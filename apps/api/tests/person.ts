import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Connections, ErrorResponse, Setup, SourceKind, User } from "@relaymark/shared";
import { WEB_URL, type buildTestApp } from "./build-test-app.ts";

type Method = "PUT" | "PATCH" | "POST" | "DELETE";

let visitors = 0;

// Someone who has just signed up, and the requests they can make.
export async function createPerson(app: ReturnType<typeof buildTestApp>) {
  const signUp = await app.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    headers: { origin: WEB_URL },
    remoteAddress: `203.0.113.${++visitors}`,
    body: { email: `riya-${randomUUID()}@example.com`, password: "violet kettle under the stairs" },
  });
  assert.equal(signUp.statusCode, 200, signUp.body);
  const cookie = signUp.cookies.map(({ name, value }) => `${name}=${encodeURIComponent(value)}`).join("; ");

  const request = (method: Method, path: string, body: object = {}, headers = {}) =>
    app.inject({ method, url: `/api/${path}`, headers: { origin: WEB_URL, cookie, ...headers }, body });
  // For requests that should work.
  async function change<Answer = Connections>(method: Method, path: string, body?: object): Promise<Answer> {
    const response = await request(method, path, body);
    assert.ok(response.statusCode < 300, response.body);
    return response.json<Answer>();
  }

  // A path below /api, for a request that only reads.
  const get = (path: string) => app.inject({ url: `/api/${path}`, headers: { cookie } });
  async function load<Answer>(path: string): Promise<Answer> {
    const response = await get(path);
    assert.equal(response.statusCode, 200, response.body);
    return response.json<Answer>();
  }

  const send = (method: Method, path: string, body?: object, headers?: object) => request(method, `setup/${path}`, body, headers);
  const save = (method: Method, path: string, body?: object) => change<Setup>(method, `setup/${path}`, body);
  const read = async () => (await app.inject({ url: "/api/setup", headers: { cookie } })).json<Setup>();
  const readStep = async () => (await app.inject({ url: "/api/me", headers: { cookie } })).json<User>().setupStep;
  const readConnections = async () =>
    (await app.inject({ url: "/api/connections", headers: { cookie } })).json<Connections>();
  async function finishSetup(kinds: SourceKind[]) {
    await save("PUT", "project", { name: "Juniper Goods" });
    await save("PATCH", "sources", { add: kinds, remove: [] });
    await save("PUT", "app", { name: "Shop app", url: "https://shop.example.com/webhooks" });
  }
  return { request, change, get, load, send, save, read, readStep, readConnections, finishSetup };
}

export type Person = Awaited<ReturnType<typeof createPerson>>;

export async function assertRefused(response: ReturnType<Person["request"]>, statusCode: number): Promise<void> {
  const { statusCode: actual, body } = await response;
  assert.equal(actual, statusCode, body);
  assert.ok((JSON.parse(body) as ErrorResponse).error.message);
}
