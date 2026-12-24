import { randomUUID } from "node:crypto";
import type { APIRequestContext, Page } from "@playwright/test";
import { createDatabase } from "@relaymark/db";
import type { AttentionPage, EventDetails, EventPage, Received, Replay, Source, TestAppBehaviour } from "@relaymark/shared";
import { makeSampleRequest } from "../../apps/api/src/demo/sample-request.ts";
import { expect, headline, test, type Person } from "./person.ts";

// Hundreds of deliveries go through the real worker here.
test.describe.configure({ timeout: 120_000 });

async function send(request: APIRequestContext, source: Source, sku = "MUG-1"): Promise<string> {
  const { headers, body } = makeSampleRequest({ kind: "custom", type: "stock.changed", body: { type: "stock.changed", id: randomUUID(), sku } });
  const response = await request.post(source.address, { headers, data: body });
  return ((await response.json()) as Received).id;
}

// Makes the worker find that the time to keep trying is over. It gives up by itself.
async function endRetries(sourceId: string): Promise<void> {
  const { db, close } = createDatabase({ url: process.env.BROWSER_TEST_DATABASE_URL ?? "", onConnectionError: () => {} });
  const mine = "select d.id from deliveries d join events e on e.id = d.event_id where e.source_id = $1 and d.state = 'retrying'";
  await db.$client.query(`update deliveries set first_attempt_at = now() - interval '4 days' where id in (${mine})`, [sourceId]);
  // Not one that failed only just now: its time is not over yet, so it would get a try too many.
  const isOver = `${mine} and d.first_attempt_at < now() - interval '3 days'`;
  await db.$client.query(`update pgboss.job set start_after = now() where state = 'created' and (data ->> 'deliveryId')::uuid in (${isOver})`, [sourceId]);
  await close();
}

const needsYou = async (person: Person) => (await person.request<AttentionPage>("GET", "attention")).total;

// One app that works, and one that did not take anything until Relaymark gave up.
async function openShop(person: Person, request: APIRequestContext, events: number) {
  await person.finishSetup(["custom"]);
  const custom = (await person.readSource("custom"))!;
  await person.request("DELETE", `destinations/${(await person.readDestination("Shop app"))!.id}`);
  await person.request("POST", "destinations", { name: "Emails", url: null, sourceIds: [custom.id] });
  const appId = await person.addTestApp([custom.id], "fails");
  const ids: string[] = [];
  while (ids.length < events) ids.push(...(await Promise.all(Array.from({ length: Math.min(20, events - ids.length) }, () => send(request, custom)))));
  // Each round ends what has failed by now, so a slow computer only takes longer.
  const giveUp = async () => {
    await endRetries(custom.id);
    return needsYou(person);
  };
  await expect.poll(giveUp, { timeout: 60_000 }).toBe(events);
  const behave = (behaviour: TestAppBehaviour) => person.request("PATCH", `destinations/${appId}`, { behaviour });
  return { custom, appId, ids, behave };
}

const bar = (page: Page) => page.getByRole("region", { name: "Resend events" });
const place = (page: Page, name: string) => page.getByRole("region", { name: "Where it goes" }).getByRole("listitem").filter({ hasText: name }).first();

test("one event is resent from its details, and its history stays", async ({ page, person, request }) => {
  const { ids, behave } = await openShop(person, request, 1);
  await page.goto(`/dashboard/events?event=${ids[0]}`);
  await expect(place(page, "Test app")).toContainText("Gave up after 2 tries. Last answer: 500 Internal Server Error");
  await expect(place(page, "Emails").getByRole("button")).toHaveCount(0);

  await test.step("it fails again, and is retried from the beginning", async () => {
    await page.getByRole("button", { name: "Resend: Test app" }).click();
    await expect(place(page, "Test app")).toContainText(/Next try at .+ Relaymark keeps trying until/);
    await expect(place(page, "Test app")).toContainText("Try 3, resent by hand");
  });

  await test.step("once the app works, nobody has to wait for the next try", async () => {
    await behave("works");
    await page.getByRole("button", { name: "Resend: Test app" }).click();
    await expect(place(page, "Test app")).toContainText("4 tries, answered in");
    await expect(place(page, "Test app").getByRole("button")).toHaveCount(0);
  });

  const { deliveries } = await person.request<EventDetails>("GET", `events/${ids[0]}`);
  expect(deliveries.map(({ app, status, attempts }) => [app, status, attempts.map(({ isManual }) => isManual)])).toEqual([
    ["Emails", "delivered", [false]],
    ["Test app", "delivered", [false, false, true, true]],
  ]);
});

test("many are chosen, counted, confirmed, and followed until they arrive", async ({ page, person, request }) => {
  const { custom, ids, behave } = await openShop(person, request, 70);
  const fresh = await send(request, custom);
  await expect.poll(async () => (await person.request<EventPage>("GET", "events?status=waiting")).events.length, { timeout: 20_000 }).toBe(1);

  await page.goto("/dashboard/events?status=needs-you");
  const rows = page.getByRole("table", { name: "Events" }).locator("tbody").getByRole("row");
  await expect(rows).toHaveCount(60);
  await rows.nth(0).getByRole("checkbox").check();
  await rows.nth(1).getByRole("checkbox").focus();
  await page.keyboard.press("Space");
  await expect(bar(page).getByText("2 events selected")).toBeVisible();

  await test.step("a filter starts the selection again", async () => {
    const statuses = page.getByRole("radiogroup", { name: "Status" });
    await statuses.getByText("Delivered").click();
    await expect(bar(page)).toBeHidden();
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await statuses.getByText("Needs you").click();
  });

  await test.step("the ones that are not loaded can be chosen too", async () => {
    await page.getByRole("checkbox", { name: "Select all events shown" }).check();
    await expect(bar(page).getByText("60 events selected")).toBeVisible();
    await bar(page).getByRole("button", { name: "Select all 70 deliveries" }).click();
    await bar(page).getByRole("button", { name: "Resend", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Resend 70 deliveries?" });
    await expect(dialog.getByRole("listitem")).toHaveText(["Test app70 deliveries"]);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    expect(await needsYou(person)).toBe(70);
  });

  await behave("slow");
  await bar(page).getByRole("button", { name: "Resend", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Resend 70" }).click();
  await expect(bar(page).getByText(/^\d+ of 70 arrived$/)).toBeVisible();
  // Sent twice, it finds nothing.
  const again = await page.request.post("/api/replays", { data: { selection: { filter: { status: "needs-you" } } }, headers: { origin: new URL(page.url()).origin } });
  expect(again.status()).toBe(409);

  await test.step("the progress is still there after a reload, and on another page", async () => {
    await page.reload();
    await expect(bar(page).getByText(/^\d+ of 70 arrived$/)).toBeVisible();
    await page.getByRole("link", { name: "Needs you" }).click();
    await expect(headline(page)).toContainText("Nothing needs you.");
    await expect(bar(page).getByText(/^\d+ of 70 arrived$/)).toBeVisible();
  });
  await behave("works");
  await expect(bar(page).getByText("All 70 arrived")).toBeVisible({ timeout: 40_000 });

  const { replay } = await person.request<{ replay: Replay }>("GET", "replays/latest");
  expect(replay).toMatchObject({ total: 70, delivered: 70, waiting: 0 });
  const one = await person.request<EventDetails>("GET", `events/${ids[0]}`);
  const [emails, app] = one.deliveries;
  expect(emails?.attempts).toHaveLength(1);
  // The slow app ran out of time first, so it took more than one try. Only one was asked for.
  expect(app?.attempts.filter(({ isManual }) => isManual)).toHaveLength(1);
  expect(app?.attempts[0]).toMatchObject({ number: 1, isManual: false });
  expect(app?.attempts.at(-1)?.result).toMatchObject({ status: 200 });
  // It was only being retried, so nobody asked for it.
  const other = await person.request<EventDetails>("GET", `events/${fresh}`);
  expect(other.deliveries.flatMap(({ attempts }) => attempts).some(({ isManual }) => isManual)).toBe(false);
});

test("what needs someone shows its reason, and can be resent one by one or together", async ({ page, person, request }) => {
  const { appId, behave } = await openShop(person, request, 3);
  await page.goto("/dashboard/needs-you");
  await expect(headline(page)).toHaveText("3 deliveries need you.");
  const reasons = page.getByRole("region", { name: "What stopped them" });
  await expect(reasons).toContainText("500 Internal Server Error");
  await expect(reasons).toContainText("Its log for that time says what.");
  await expect(reasons.getByRole("link", { name: "See the incident" })).toHaveAttribute("href", /\/dashboard\/incidents\/[0-9a-f-]{36}$/);

  await behave("works");
  const items = page.getByRole("list", { name: "Deliveries that need you" }).getByRole("listitem");
  await items.first().getByRole("link").click();
  await expect(page.getByRole("dialog", { name: "stock.changed" }).getByRole("region", { name: "Where it goes" })).toContainText("Gave up after 2 tries");
  await page.keyboard.press("Escape");
  await items.first().getByRole("button", { name: "Resend stock.changed to Test app" }).click();
  await expect(items).toHaveCount(2);
  await expect(bar(page).getByText("It arrived")).toBeVisible();

  await test.step("a disabled destination has to be enabled first", async () => {
    await person.request("PATCH", `destinations/${appId}`, { isEnabled: false });
    await expect(reasons).toContainText("Enable it first, then resend.", { timeout: 10_000 });
    await expect(page.getByRole("button", { name: /^Resend/ })).toHaveCount(0);
    await person.request("PATCH", `destinations/${appId}`, { isEnabled: true });
  });

  await page.getByRole("button", { name: "Resend 2 deliveries to Test app" }).click({ timeout: 10_000 });
  await page.getByRole("dialog", { name: "Resend 2 deliveries?" }).getByRole("button", { name: "Resend 2" }).click();
  await expect(headline(page)).toContainText("Nothing needs you.");
  await expect(bar(page).getByText("All 2 arrived")).toBeVisible();
  expect(await needsYou(person)).toBe(0);
});

test("after a resend that fails again, it says how long Relaymark goes on by itself", async ({ page, person, request }) => {
  await openShop(person, request, 3);
  await page.goto("/dashboard/needs-you");
  await page.getByRole("button", { name: "Resend 3 deliveries to Test app" }).click();
  const dialog = page.getByRole("dialog", { name: "Resend 3 deliveries?" });
  await expect(dialog).toContainText("If one fails again, Relaymark keeps trying for 1 day, and needs you only after that.");
  await dialog.getByRole("button", { name: "Resend 3" }).click();
  await expect(bar(page)).toContainText(/All 3 failed again\. Next try at .+ Relaymark keeps trying until .+, and needs you only after that\./);
});

test("events can be narrowed to the hours of an outage, and a link keeps them", async ({ page, person, request }) => {
  await person.finishSetup(["custom"]);
  await send(request, (await person.readSource("custom"))!);
  await page.goto("/dashboard/events");
  const rows = page.getByRole("table", { name: "Events" }).locator("tbody").getByRole("row");
  await expect(rows).toHaveCount(1);
  const when = page.getByRole("button", { name: /^When it arrived/ });
  await when.click();
  await page.getByRole("menuitem", { name: "From and until…" }).click();
  const dialog = page.getByRole("dialog", { name: "When did they arrive?" });
  await dialog.getByLabel("From").fill("2026-01-02T10:00");
  await dialog.getByLabel("Until").fill("2026-01-02T09:00");
  await dialog.getByRole("button", { name: "Show these events" }).click();
  await expect(dialog.getByText("This is not after the start.")).toBeVisible();
  await dialog.getByLabel("Until").fill("2026-01-02T11:30");
  await dialog.getByRole("button", { name: "Show these events" }).click();
  await expect(page.getByText("No event fits these filters.")).toBeVisible();
  await page.reload();
  await expect(when).toContainText("2 Jan, 10:00 to 11:30");
  await when.click();
  await page.getByRole("menuitem", { name: "Last hour" }).click();
  await expect(rows).toHaveCount(1);
  await expect(when).toContainText("Since");
});

test("on a phone, everything needed to get events back fits", async ({ page, person, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { behave } = await openShop(person, request, 3);
  await behave("works");
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  await page.goto("/dashboard/needs-you");
  await expect(headline(page)).toHaveText("3 deliveries need you.");
  expect(await fits()).toBe(true);
  await page.goto("/dashboard/events?status=needs-you");
  await page.getByRole("checkbox", { name: "Select all events shown" }).check();
  await expect(bar(page).getByRole("button", { name: "Resend", exact: true })).toBeInViewport({ ratio: 1 });
  expect(await fits()).toBe(true);
  await bar(page).getByRole("button", { name: "Resend", exact: true }).click();
  await page.getByRole("button", { name: "Resend 3" }).click();
  await expect(bar(page).getByText("All 3 arrived")).toBeVisible();
});
