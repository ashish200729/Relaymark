import type { Page } from "@playwright/test";
import type { EventDetails, EventPage, PlaygroundProgress } from "@relaymark/shared";
import { expect, test, type Person } from "./person.ts";

const appCard = (page: Page, name: string) =>
  page
    .getByRole("region", { name: "How the apps answer" })
    .getByRole("listitem")
    .filter({ has: page.getByRole("radiogroup", { name: `How ${name} answers` }) });

const scenario = (page: Page, name: string) => page.getByRole("list", { name: "Things to try" }).getByRole("button", { name });
const events = (page: Page) => page.getByRole("region", { name: "What was sent" }).locator("tbody").getByRole("row");
const readSent = (person: Person) => person.request<EventPage>("GET", "events?simulated=1");

async function openPlayground(page: Page, person: Person) {
  await person.finishSetup(["stripe"]);
  await page.goto("/dashboard/playground");
  await expect(page.getByText("Nothing sent yet")).toBeVisible();
}

test("an app goes down and gets everything by itself once it is back, and the other never notices", async ({ page, person }) => {
  await openPlayground(page, person);
  await expect(scenario(page, "Bring it back")).toBeDisabled();

  await scenario(page, "One app goes down").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Test shop is offline, and 10 payments came in." })).toBeVisible();
  await expect(appCard(page, "Test emails")).toContainText("10 delivered");
  await expect(appCard(page, "Test shop")).toContainText("10 retrying");
  await expect(appCard(page, "Test shop")).toContainText(/Nothing is lost\. Next try at .+ Relaymark keeps trying for 1 day, and needs you only after that\./);
  await expect(events(page)).toHaveCount(10);

  await scenario(page, "Bring it back").click();
  await expect(appCard(page, "Test shop")).toContainText("Everything sent to it arrived.", { timeout: 30_000 });
  await expect(appCard(page, "Test shop")).toContainText("10 delivered");

  await test.step("what came back each time is what really happened, and nothing went to a real address", async () => {
    const [sent] = (await readSent(person)).events;
    const { deliveries } = await person.request<EventDetails>("GET", `events/${sent?.id}`);
    expect(deliveries.map(({ app, attempts }) => [app, attempts.map(({ result }) => result)])).toEqual([
      [
        "Test shop",
        [
          { kind: "no-response", reason: "It closed the connection without answering" },
          { kind: "response", status: 200, body: '{"received":true}' },
        ],
      ],
      ["Test emails", [{ kind: "response", status: 200, body: '{"received":true}' }]],
    ]);
  });
});

test("a slow app runs out of time, and nobody waits for it", async ({ page, person }) => {
  await openPlayground(page, person);
  await scenario(page, "A slow app").click();
  await expect(appCard(page, "Test emails")).toContainText("10 delivered");
  await expect(appCard(page, "Test shop")).toContainText("sending");
  await expect(appCard(page, "Test shop")).toContainText("retrying", { timeout: 20_000 });

  await events(page).last().getByRole("link").click();
  await expect(page.getByRole("dialog").getByText("No answer within 10 seconds")).toBeVisible({ timeout: 20_000 });
});

test("a hundred events at once arrive everywhere, one by one", async ({ page, person }) => {
  await openPlayground(page, person);
  await page.getByText("An order is placed").click();
  await page.getByRole("radiogroup", { name: "How many" }).getByText("100").click();
  await page.getByRole("button", { name: "Send 100 events" }).click();
  await expect(page.getByText("100 events sent.")).toBeVisible();
  for (const name of ["Test shop", "Test emails"]) await expect(appCard(page, name)).toContainText("100 delivered", { timeout: 20_000 });
  expect((await readSent(person)).counts).toEqual({ "needs-you": 0, waiting: 0, delivered: 100, "not-sent": 0 });
});

test("JSON of one's own is checked before it is sent, on a phone too", async ({ page, person }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPlayground(page, person);
  await page.getByText("Your own JSON").click();
  const editor = page.getByRole("textbox", { name: "JSON" });
  await editor.fill('{ "type": "till.closed", }');
  await page.getByRole("button", { name: "Send 10 events" }).click();
  await expect(page.getByText("This is not valid JSON.")).toBeVisible();
  await expect(editor).toBeFocused();
  expect((await person.request<PlaygroundProgress>("GET", "playground")).events).toBe(0);

  const payload = '{ "type": "till.closed", "note": "Riya’s till, 18:00" }';
  await editor.fill(payload);
  await page.getByRole("radiogroup", { name: "How many" }).getByText("1", { exact: true }).click();
  await page.getByRole("button", { name: "Send 1 event" }).click();
  await expect(events(page)).toHaveCount(1);
  await expect(events(page)).toContainText("till.closed");
  await expect(events(page)).toContainText("Simulated");
  const [sent] = (await readSent(person)).events;
  expect((await person.request<EventDetails>("GET", `events/${sent?.id}`)).payload).toBe(payload);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("what the playground made is kept apart, and a source that is disabled says so", async ({ page, person }) => {
  await openPlayground(page, person);
  await page.goto("/dashboard/sources");
  const ofPlayground = page.getByRole("list", { name: "From the playground" });
  await expect(ofPlayground.getByRole("link")).toHaveText(["Test Stripe", "Test Shopify", "Test GitHub", "Test JSON"]);
  await expect(page.getByRole("list", { name: "Sources" }).getByRole("link")).toHaveText(["Stripe"]);
  await ofPlayground.getByRole("link", { name: "Test Stripe" }).click();
  // A real address is not offered to it.
  await expect(page.getByRole("list", { name: "Destinations" }).getByRole("switch")).toHaveCount(2);
  await page.getByRole("switch", { name: "Enabled" }).click();
  await expect.poll(async () => (await person.readConnections()).sources.find(({ name }) => name === "Test Stripe")?.isEnabled).toBe(false);

  await page.goto("/dashboard/playground");
  await scenario(page, "Everything works").click();
  await expect(page.getByText("10 events were refused")).toBeVisible();
  await expect(page.getByText("Test Stripe is disabled, so its address takes no events.")).toBeVisible();
  await page.getByText("Someone pushes code").click();
  await page.getByRole("button", { name: "Send 10 events" }).click();
  await expect(page.getByText("10 events were refused")).toHaveCount(0);
  await expect(appCard(page, "Test shop")).toContainText("10 delivered");
});
