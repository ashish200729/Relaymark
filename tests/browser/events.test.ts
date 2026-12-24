import { randomUUID } from "node:crypto";
import type { APIRequestContext } from "@playwright/test";
import type { EventPage, Received, Source } from "@relaymark/shared";
import { makeSampleRequest, type SampleEvent } from "../../apps/api/src/demo/sample-request.ts";
import { expect, headline, test } from "./person.ts";

const SECRET = "whsec_made_up";

const payment = (cents: number, name = "Maya Okafor"): SampleEvent => ({
  kind: "stripe",
  type: "checkout.session.completed",
  body: {
    id: `evt_${randomUUID()}`,
    type: "checkout.session.completed",
    data: { object: { amount_total: cents, currency: "usd", customer_details: { name, email: "maya@example.com" } } },
  },
});

// What Stripe would do: it knows only the address and the secret.
async function send(request: APIRequestContext, source: Source, sample: SampleEvent, secret = SECRET) {
  const { headers, body } = makeSampleRequest(sample, secret);
  const response = await request.post(source.address, { headers, data: body });
  return { status: response.status(), answer: (await response.json()) as Received };
}

test("an event arrives, is saved once, and can be read in full", async ({ page, person, request }) => {
  await person.finishSetup(["stripe", "custom"]);
  const stripe = (await person.readSource("stripe"))!;
  await person.addTestApp([stripe.id]);
  await person.request("PATCH", `sources/${stripe.id}`, { secret: SECRET });
  await page.goto("/dashboard/events");
  await expect(page.getByText("No events yet")).toBeVisible();

  const sample = payment(8_400);
  await test.step("it shows on an open page by itself", async () => {
    expect((await send(request, stripe, sample)).status).toBe(200);
    await expect(page.getByRole("link", { name: "Maya Okafor paid $84.00" })).toBeVisible({ timeout: 10_000 });
  });

  await test.step("sent again, it is the same event", async () => {
    const { status, answer } = await send(request, stripe, sample);
    expect(status).toBe(200);
    expect(answer.duplicate).toBe(true);
    expect((await person.request<EventPage>("GET", "events")).events).toHaveLength(1);
  });

  await test.step("it shows how each destination did", async () => {
    await page.getByRole("link", { name: "Maya Okafor paid $84.00" }).click();
    const places = page.getByRole("region", { name: "Where it goes" }).getByRole("listitem");
    // This address does not exist, and our test app works.
    await expect(places.filter({ hasText: "Shop app" })).toContainText("There is no server with this name", { timeout: 10_000 });
    await expect(places.filter({ hasText: "Shop app" })).toContainText("Retrying");
    await expect(places.filter({ hasText: "Test app" })).toContainText("1 try, answered in");
  });

  await test.step("the back button closes it, and stays on the list", async () => {
    await page.goBack();
    await expect(page.getByRole("region", { name: "Where it goes" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Maya Okafor paid $84.00" })).toBeVisible();
    await page.goForward();
  });

  await test.step("its data and headers are shown, without the signature", async () => {
    const received = page.getByRole("region", { name: "What arrived" });
    await expect(received.getByText('"maya@example.com"')).toBeVisible();
    await received.getByText("Headers", { exact: true }).click();
    await expect(received.getByText("content-type")).toBeVisible();
    await expect(received.getByText(/signature/i)).toHaveCount(0);
  });
});

test("events can be searched and filtered, and a link keeps the filters", async ({ page, person, request }) => {
  await person.finishSetup(["stripe", "custom"]);
  const [stripe, custom] = [(await person.readSource("stripe"))!, (await person.readSource("custom"))!];
  await person.request("PATCH", `sources/${stripe.id}`, { secret: SECRET });
  await send(request, stripe, payment(8_400));
  await send(request, stripe, payment(1_250, "Jonas Weber"));
  await send(request, custom, { kind: "custom", type: "stock.changed", body: { type: "stock.changed", sku: "MUG-1" } });

  await page.goto("/dashboard/events");
  const rows = page.getByRole("table", { name: "Events" }).locator("tbody").getByRole("row");
  await expect(rows).toHaveCount(3);
  await page.getByRole("searchbox", { name: "Search events" }).filter({ visible: true }).fill("jonas");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Jonas Weber paid $12.50");
  await page.reload();
  await expect(rows).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Search events" }).filter({ visible: true }).fill("nobody");
  await page.getByRole("button", { name: "Show all events" }).click();
  await expect(rows).toHaveCount(3);

  await page.goto(`/dashboard/events?source=${custom.id}`);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("stock.changed");

  await page.goto("/dashboard");
  await expect(headline(page)).toHaveText("Shop app did not accept 3 deliveries. Nothing needs you yet.");
});

test("an app that is down gets its events by itself once it is back", async ({ page, person, request }) => {
  await person.finishSetup(["custom"]);
  const custom = (await person.readSource("custom"))!;
  await person.request("DELETE", `destinations/${(await person.readDestination("Shop app"))!.id}`);
  const appId = await person.addTestApp([custom.id], "offline");
  const { answer } = await send(request, custom, { kind: "custom", type: "stock.changed", body: { type: "stock.changed", sku: "MUG-1" } });

  await page.goto(`/dashboard/events?event=${answer.id}`);
  const place = page.getByRole("region", { name: "Where it goes" }).getByRole("listitem").first();
  await expect(place).toContainText(/Next try at .+ Relaymark keeps trying until .+, and needs you only after that\./, { timeout: 10_000 });
  await expect(place).toContainText("The first try");
  await expect(place).toContainText("It closed the connection without answering");

  // Only the app changes. The page stays open, and nobody sends anything again.
  await person.request("PATCH", `destinations/${appId}`, { behaviour: "works" });
  await expect(place).toContainText("2 tries, answered in", { timeout: 25_000 });
  await expect(place).toContainText("200 OK");
  await expect(place).toContainText("Delivered");
  await page.goto("/dashboard");
  await expect(headline(page)).toHaveText("Everything arrived. Nothing needs you.");
});

test("a disabled destination keeps what was on its way, and says so", async ({ page, person, request }) => {
  await person.finishSetup(["custom"]);
  const custom = (await person.readSource("custom"))!;
  await person.request("DELETE", `destinations/${(await person.readDestination("Shop app"))!.id}`);
  const appId = await person.addTestApp([custom.id], "fails");
  const { answer } = await send(request, custom, { kind: "custom", type: "stock.changed", body: { type: "stock.changed", sku: "MUG-1" } });
  await page.goto(`/dashboard/events?event=${answer.id}`);
  const place = page.getByRole("region", { name: "Where it goes" }).getByRole("listitem").first();
  await expect(place).toContainText("500 Internal Server Error", { timeout: 10_000 });

  await person.request("PATCH", `destinations/${appId}`, { isEnabled: false, behaviour: "works" });
  await expect(place).toContainText("Paused, because this destination is disabled", { timeout: 10_000 });
  await expect(place).not.toContainText("Next try");
  await person.request("PATCH", `destinations/${appId}`, { isEnabled: true });
  await expect(place).toContainText("Delivered", { timeout: 30_000 });
});

test("a wrong secret is explained, and saving the right one fixes it", async ({ page, person, request }) => {
  await person.finishSetup(["stripe"]);
  const stripe = (await person.readSource("stripe"))!;
  await person.request("PATCH", `sources/${stripe.id}`, { secret: "whsec_old" });
  await page.goto(`/dashboard/sources/${stripe.id}`);
  await expect(page.getByText("Waiting for the first event.")).toBeVisible();

  expect((await send(request, stripe, payment(8_400))).status).toBe(401);
  await expect(page.getByText("its signature does not match this secret")).toBeVisible({ timeout: 10_000 });

  await page.getByRole("region", { name: "Signing secret" }).getByRole("textbox").fill(SECRET);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Waiting for the first event.")).toBeVisible();
  expect((await send(request, stripe, payment(8_400))).status).toBe(200);
  await expect(page.getByText("Events are arriving.")).toBeVisible({ timeout: 10_000 });
});

test("events outlive the source and destination they came through", async ({ page, person, request }) => {
  await person.finishSetup(["stripe"]);
  const stripe = (await person.readSource("stripe"))!;
  await person.request("PATCH", `sources/${stripe.id}`, { secret: SECRET });
  await send(request, stripe, payment(8_400));

  await person.request("PATCH", `sources/${stripe.id}`, { isEnabled: false });
  expect((await send(request, stripe, payment(900))).status).toBe(403);
  await person.request("DELETE", `sources/${stripe.id}`);
  expect((await send(request, stripe, payment(900))).status).toBe(404);
  const app = (await person.readDestination("Shop app"))!;
  await person.request("DELETE", `destinations/${app.id}`);

  await page.goto("/dashboard/events");
  await page.getByRole("link", { name: "Maya Okafor paid $84.00" }).click();
  const place = page.getByRole("region", { name: "Where it goes" }).getByRole("listitem").first();
  await expect(place).toContainText("Shop app");
  await expect(place).toContainText("Not sent");
  await expect(place).not.toContainText("Next try");
});
