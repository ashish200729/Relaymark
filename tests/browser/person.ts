import { randomInt, randomUUID } from "node:crypto";
import { test as base, expect, type Page } from "@playwright/test";
import type { Connections, SourceKind, TestAppBehaviour } from "@relaymark/shared";
import { WEB_URL } from "./start-product.ts";

export { expect };

export const PASSWORD = "violet kettle under the stairs";
export const newEmail = () => `riya-${randomUUID()}@example.com`;

type Method = "GET" | "PUT" | "PATCH" | "POST" | "DELETE";

// The requests a signed-in person's browser would make, to get somewhere quickly
// and to check what was really saved.
export class Person {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async request<Answer>(method: Method, path: string, data?: object): Promise<Answer> {
    const response = await this.page.request.fetch(`/api/${path}`, { method, data, headers: { origin: WEB_URL } });
    if (!response.ok()) throw new Error(`${method} ${path} answered ${response.status()}: ${await response.text()}`);
    return (await response.json()) as Answer;
  }

  readConnections = () => this.request<Connections>("GET", "connections");

  // By its kind, because one that nobody has renamed has no name of its own.
  readSource = async (kind: SourceKind) => (await this.readConnections()).sources.find((source) => source.kind === kind);

  readDestination = async (name: string) =>
    (await this.readConnections()).destinations.find((destination) => destination.name === name);

  async finishSetup(kinds: SourceKind[]): Promise<void> {
    await this.request("POST", "auth/sign-up/email", { email: newEmail(), password: PASSWORD });
    await this.request("PUT", "setup/project", { name: "Juniper Goods" });
    await this.request("PATCH", "setup/sources", { add: kinds, remove: [] });
    await this.request("PUT", "setup/app", { name: "Shop app", url: "https://shop.example.com/webhooks" });
  }

  async addTestApp(sourceIds: string[], behaviour: TestAppBehaviour = "works"): Promise<string> {
    const { id } = await this.request<{ id: string }>("POST", "destinations", { name: "Test app", url: null, sourceIds });
    await this.request("PATCH", `destinations/${id}`, { behaviour });
    return id;
  }
}

// What a browser prints when a test cuts the connection on purpose.
const CUT_CONNECTION = /ERR_FAILED|NetworkError|Load failed|access control/;

export const test = base.extend<{ person: Person }>({
  // Each test is a visitor of their own, so they do not share the sign-up limit.
  extraHTTPHeaders: async ({}, use) => {
    await use({ "x-forwarded-for": `198.18.${randomInt(256)}.${randomInt(256)}` });
  },
  // An error in the console fails a test, even when the page looks right.
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", ({ message }) => errors.push(message));
    page.on("console", (message) => {
      if (message.type() === "error" && !CUT_CONNECTION.test(message.text())) errors.push(message.text());
    });
    await use(page);
    expect(errors).toEqual([]);
  },
  person: async ({ page }, use) => {
    await use(new Person(page));
  },
});

// The sentence that opens a page. Pages left behind stay in the document, hidden,
// and are not matched because a role is only found on what can be seen.
export const headline = (page: Page) => page.getByRole("main").getByRole("heading", { level: 2 }).first();
