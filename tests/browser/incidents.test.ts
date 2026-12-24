import type { APIRequestContext } from "@playwright/test";
import type { IncidentPage, Source, TestAppBehaviour } from "@relaymark/shared";
import { makeSampleRequest } from "../../apps/api/src/demo/sample-request.ts";
import { expect, headline, Person, test } from "./person.ts";

async function send(request: APIRequestContext, source: Source, summary: string) {
  const { headers, body } = makeSampleRequest({ kind: "custom", type: "stock.changed", body: { type: "stock.changed", summary } });
  expect((await request.post(source.address, { headers, data: body })).status()).toBe(200);
}

// A project whose only destination is our test app, so a test decides how it answers.
async function openShop(person: Person, behaviour: TestAppBehaviour) {
  await person.finishSetup(["custom"]);
  const custom = (await person.readSource("custom"))!;
  await person.request("DELETE", `destinations/${(await person.readDestination("Shop app"))!.id}`);
  const appId = await person.addTestApp([custom.id], behaviour);
  return { custom, setBehaviour: (next: TestAppBehaviour) => person.request("PATCH", `destinations/${appId}`, { behaviour: next }), appId };
}

const readIncident = async (person: Person) => (await person.request<IncidentPage>("GET", "incidents")).incidents[0];

test("an outage is one incident, and an open page follows it until everything is back", async ({ page, person, request }) => {
  const { custom, setBehaviour } = await openShop(person, "fails");
  await page.goto("/dashboard/incidents");
  await expect(page.getByText("No incidents so far")).toBeVisible();

  for (const name of ["Mug", "Apron", "Kettle"]) await send(request, custom, `${name}: 3 left`);
  // The list is open already, and finds it by itself.
  await expect(headline(page)).toHaveText("1 open incident. Nothing needs you.", { timeout: 15_000 });
  await expect(page.getByRole("region", { name: "Open" })).toContainText("0 of 3 events arrived");
  await page.getByRole("link", { name: "Test app answered 500" }).click();

  await expect(headline(page)).toHaveText("Test app answered 500. 3 events have not arrived.");
  await expect(page.getByRole("main").getByRole("status").filter({ hasText: "Active" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText(/Nothing needs you yet\. Next try at .+ Relaymark keeps trying until .+, and needs you only after that\./);
  // It has nothing to say until something comes back.
  const line = page.getByRole("img", { name: /Events that failed and events that arrived since/ });
  await expect(line).toHaveCount(0);
  await expect(page.getByRole("region", { name: "What happened" })).toContainText("The first event it missed: Mug: 3 left");
  await expect(page.getByRole("region", { name: "What came back" })).toContainText("500 Internal Server Error");
  const events = page.getByRole("region", { name: "Affected events" });
  await expect(events.getByRole("link", { name: /3 left/ })).toHaveCount(3);

  await setBehaviour("works");
  await expect(headline(page)).toHaveText("Test app answered 500. All 3 events have arrived since.", { timeout: 40_000 });
  await expect(page.getByRole("main").getByRole("status").filter({ hasText: "Resolved" })).toBeVisible();
  await expect(page.getByText("Nobody had to do anything.")).toBeVisible();
  await expect(line).toBeVisible();
  await expect(page.getByRole("region", { name: "What happened" })).toContainText("The last event arrived");
  const saved = await readIncident(person);
  expect(saved).toMatchObject({ status: "resolved", affected: 3, recoveredAutomatically: 3, recoveredManually: 0, waiting: 0, needsYou: 0 });

  // An event opens beside the report.
  await events.getByRole("link", { name: "Kettle: 3 left" }).click();
  await expect(page.getByRole("dialog", { name: "Kettle: 3 left" })).toContainText("200 OK");
});

test("a deleted destination closes its incident, and says what never arrived", async ({ page, person, request }) => {
  const { custom, appId } = await openShop(person, "offline");
  await send(request, custom, "Mug: 3 left");
  await expect.poll(async () => (await readIncident(person))?.status, { timeout: 15_000 }).toBe("active");
  await person.request("DELETE", `destinations/${appId}`);

  await page.goto("/dashboard/incidents");
  await expect(headline(page)).toHaveText("No open incidents. Nothing needs you.");
  await page.getByRole("link", { name: "Test app did not answer" }).click();
  await expect(headline(page)).toHaveText("Test app did not answer. 1 event never arrived.");
  await expect(page.getByRole("region", { name: "Affected events" }).getByRole("row", { name: /Mug: 3 left/ })).toContainText("Not sent");
  await expect(page.getByRole("button", { name: /Resend/ })).toHaveCount(0);
});

test("an incident of someone else is not here", async ({ page, person, browser, request }) => {
  const { custom } = await openShop(person, "fails");
  await send(request, custom, "Mug: 3 left");
  await expect.poll(async () => (await readIncident(person))?.id, { timeout: 15_000 }).toBeTruthy();
  const { id = "" } = (await readIncident(person)) ?? {};

  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "198.19.7.7" } });
  const other = await context.newPage();
  await new Person(other).finishSetup(["custom"]);
  await other.goto(`/dashboard/incidents/${id}`);
  await expect(other.getByText("This incident is not here")).toBeVisible();
  await context.close();

  await page.goto(`/dashboard/incidents/${id}`);
  await expect(headline(page)).toContainText("Test app answered 500.");
});

test("on a phone, nothing is wider than the screen", async ({ page, person, request }) => {
  const { custom } = await openShop(person, "fails");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of ["Mug", "Apron"]) await send(request, custom, `${name}: a name that is much too long to fit on the screen of a phone`);
  await expect.poll(async () => (await readIncident(person))?.affected, { timeout: 15_000 }).toBe(2);
  const { id = "" } = (await readIncident(person)) ?? {};
  for (const path of ["/dashboard/incidents", `/dashboard/incidents/${id}`]) {
    await page.goto(path);
    await expect(page.getByRole("main").getByText("Active", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});
