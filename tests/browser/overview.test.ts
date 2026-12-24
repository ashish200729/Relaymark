import { createDatabase } from "@relaymark/db";
import type { APIRequestContext, Page } from "@playwright/test";
import type { EventDetails, Notifications, Received, Source, TestAppBehaviour } from "@relaymark/shared";
import { expect, headline, test, type Person } from "./person.ts";

const sidebar = (page: Page) => page.getByRole("complementary").filter({ visible: true });
const bell = (page: Page) => page.getByRole("button", { name: /^Notifications/ }).filter({ visible: true });
const list = (page: Page) => page.getByRole("dialog", { name: "Notifications" });
const figure = (page: Page, label: string) =>
  page.getByRole("main").locator("dl").first().locator("div").filter({ hasText: label });

async function send(request: APIRequestContext, source: Source, body: object = { type: "stock.changed" }): Promise<string> {
  const response = await request.post(source.address, { headers: { "content-type": "application/json" }, data: JSON.stringify(body) });
  expect(response.status()).toBe(200);
  return ((await response.json()) as Received).id;
}

// A project with one source and our test app, which answers as told.
async function openShop(person: Person, behaviour: TestAppBehaviour) {
  await person.finishSetup(["custom"]);
  await person.request("DELETE", `destinations/${(await person.readDestination("Shop app"))!.id}`);
  const custom = (await person.readSource("custom"))!;
  return { custom, appId: await person.addTestApp([custom.id], behaviour) };
}

// Nine days pass for a delivery, so its next failure is the last one.
async function runOutOfTime(eventId: string): Promise<void> {
  const { db, close } = createDatabase({ url: process.env.BROWSER_TEST_DATABASE_URL ?? "", onConnectionError: console.error });
  await db.$client.query("update deliveries set first_attempt_at = now() - interval '9 days' where event_id = $1", [eventId]);
  await close();
}

test("an outage is told while it happens, and so is its end", async ({ page, person, request }) => {
  test.slow();
  const { custom, appId } = await openShop(person, "fails");
  await page.goto("/dashboard");
  await expect(headline(page)).toHaveText("Ready for the first event.");
  await expect(bell(page)).toHaveAccessibleName("Notifications");

  // Two test apps that nothing is sent to.
  await person.request("PUT", "playground", {});
  for (let left = 3; left > 0; left -= 1) await send(request, custom);
  await test.step("the overview tells deliveries from events, and names what holds them up", async () => {
    await expect(headline(page)).toHaveText("Test app did not accept 3 deliveries. Nothing needs you yet.", { timeout: 15_000 });
    await expect(figure(page, "Retrying")).toContainText("3 deliveries");
    await expect(figure(page, "Received in 24 hours")).toContainText("3 events");
    const incidents = page.getByRole("list", { name: "Open incidents" });
    await expect(incidents.getByRole("link", { name: "Test app answered 500" })).toBeVisible();
    await expect(incidents).toContainText(/3 events\. Next try at .+ Relaymark keeps trying until .+, and needs you only after that\./);
    const health = page.getByRole("table", { name: "Destination health" });
    await expect(health.getByRole("row", { name: /Test app/ })).toContainText("500 Internal Server Error");
    await expect(health.locator("tbody").getByRole("row")).toHaveCount(1);
  });

  await test.step("one message says it, and the sidebar counts it", async () => {
    await expect(page.getByRole("region", { name: "Notifications" })).toContainText("Test app stopped accepting events");
    await expect(bell(page)).toHaveAccessibleName(/1 unread/);
    await expect(sidebar(page).getByRole("link", { name: /Incidents/ })).toHaveAccessibleName(/1 open/);
    await expect(sidebar(page).getByRole("link", { name: /Needs you/ })).toHaveAccessibleName("Needs you");
  });

  await test.step("opened with the keyboard, it counts as read and stays read", async () => {
    await bell(page).focus();
    await page.keyboard.press("Enter");
    await expect(list(page)).toContainText("Test app stopped accepting events");
    await expect(list(page)).toContainText("New:");
    await expect.poll(async () => (await person.request<Notifications>("GET", "notifications")).unread).toBe(0);
    await page.keyboard.press("Escape");
    await expect(list(page)).toBeHidden();
    await expect(bell(page)).toBeFocused();
    await expect(bell(page)).toHaveAccessibleName("Notifications");
    await page.reload();
    await expect(sidebar(page).getByRole("link", { name: /1 open/ })).toBeVisible();
    await expect(bell(page)).toHaveAccessibleName("Notifications");
  });

  await test.step("once it works again, everything arrives by itself and that is told too", async () => {
    await person.request("PATCH", `destinations/${appId}`, { behaviour: "works" });
    await expect(headline(page)).toHaveText("Everything arrived. Nothing needs you.", { timeout: 60_000 });
    await expect(page.getByRole("list", { name: "Open incidents" })).toHaveCount(0);
    await bell(page).click();
    await expect(list(page).getByRole("listitem").first()).toContainText("Test app got everything it missed");
    await expect(list(page).getByRole("listitem").first()).toContainText("All 3 events arrived after all.");
  });
});

test("what Relaymark gave up on comes first, and leads to where it can be fixed", async ({ page, person, request }) => {
  test.slow();
  const { custom } = await openShop(person, "offline");
  const id = await send(request, custom);
  await expect.poll(async () => (await person.request<EventDetails>("GET", `events/${id}`)).deliveries[0]?.attempts.length, { timeout: 10_000 }).toBeGreaterThan(0);
  await runOutOfTime(id);

  await page.goto("/dashboard");
  await expect(headline(page)).toHaveText("1 delivery needs you.", { timeout: 40_000 });
  await expect(figure(page, "Needs you")).toContainText("1 delivery");
  await expect(sidebar(page).getByRole("link", { name: /Needs you/ })).toHaveAccessibleName(/1 delivery/);
  await bell(page).click();
  await expect(list(page)).toContainText("Relaymark stopped trying some events for Test app");
  await expect(list(page)).toContainText("1 event needs you.");
  await expect(list(page)).toBeFocused();
  // Not with Tab, because Safari skips links unless someone asks for them.
  await list(page).getByRole("link", { name: /stopped trying/ }).focus();
  await page.keyboard.press("Enter");
  await page.waitForURL("**/dashboard/incidents/*");
  await expect(list(page)).toBeHidden();
  await expect(headline(page)).toHaveText("Test app did not answer. 1 event has not arrived.");

  await page.goto("/dashboard");
  await page.getByRole("link", { name: "See what needs you" }).click();
  await page.waitForURL("**/dashboard/needs-you");

  await page.goto("/dashboard/destinations");
  await expect(page.getByRole("list", { name: "Destinations" }).getByText("1 needs you").filter({ visible: true })).toBeVisible();
  await page.getByRole("link", { name: "Test app" }).click();
  await expect(page.getByRole("region", { name: "Last 24 hours" })).toContainText("It closed the connection without answering");
});

test("on a phone the bell is on every page, and nothing is wider than the screen", async ({ page, person, request }) => {
  const { custom } = await openShop(person, "fails");
  await page.setViewportSize({ width: 390, height: 844 });
  for (let left = 3; left > 0; left -= 1) await send(request, custom);
  await page.goto("/dashboard");
  await expect(bell(page)).toHaveAccessibleName(/1 unread/, { timeout: 15_000 });
  await bell(page).click();
  await expect(list(page)).toContainText("Test app stopped accepting events");
  await list(page).getByRole("button", { name: "Close" }).click();
  await expect(list(page)).toBeHidden();

  for (const path of ["", "/destinations", `/destinations/${(await person.readDestination("Test app"))!.id}`, "/events"]) {
    await page.goto(`/dashboard${path}`);
    await expect(bell(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
});

test("a new project and one that cannot be read each say what to do", async ({ page, person }) => {
  await person.finishSetup(["custom"]);
  await page.goto("/dashboard");
  await expect(headline(page)).toHaveText("Ready for the first event.");
  await expect(page.getByRole("table")).toHaveCount(0);
  await bell(page).click();
  await expect(list(page)).toContainText("No notifications yet");

  await page.route("**/api/{overview,notifications}", (route) => route.abort());
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("We couldn’t reach Relaymark");
  await bell(page).click();
  await expect(list(page).getByRole("alert")).toContainText("We couldn’t reach Relaymark");
  await page.unroute("**/api/{overview,notifications}");
  await list(page).getByRole("button", { name: "Try again" }).click();
  await expect(list(page)).toContainText("No notifications yet");
  await page.keyboard.press("Escape");
  await expect(headline(page)).toHaveText("Ready for the first event.", { timeout: 10_000 });
});

test("a payload of one enormous line does not fill the page", async ({ page, person, request }) => {
  const { custom } = await openShop(person, "works");
  const id = await send(request, custom, { type: "photo.taken", image: "QUJD".repeat(120_000) });
  await page.goto(`/dashboard/events?event=${id}`);
  const received = page.getByRole("region", { name: "What arrived" });
  await expect(received).toContainText("more characters");
  expect((await received.boundingBox())?.height).toBeLessThan(600);
  await received.getByRole("button", { name: "Show more" }).click();
  await expect(received).toContainText("Copy takes all of it.");
  expect((await received.boundingBox())?.height).toBeLessThan(700);
});

test("a section that is new since someone sorted the sidebar takes the place it has by default", async ({ page, person, context, baseURL }) => {
  await person.finishSetup(["custom"]);
  const names = () => sidebar(page).getByRole("list", { name: "Sections" }).getByRole("link").allTextContents();
  // Sorted before there was a page for what needs someone.
  await context.addCookies([{ name: "section-order", value: "overview.incidents.events.sources.destinations.playground", url: `${baseURL}/dashboard` }]);
  await page.goto("/dashboard");
  await expect(headline(page)).toHaveText("Ready for the first event.");
  expect(await names()).toEqual(["Overview", "Incidents", "Needs you", "Events", "Sources", "Destinations", "Playground"]);
});
