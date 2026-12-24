import { expect, headline, test } from "./person.ts";

test("one source goes to several destinations, and each can be switched off", async ({ page, person }) => {
  await person.finishSetup(["stripe", "github"]);
  await page.goto("/dashboard/destinations");

  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "Add destination" }).click();
  await dialog.getByRole("textbox", { name: "Name" }).fill("Warehouse");
  await dialog.getByRole("textbox", { name: "Address" }).fill("https://warehouse.example.com/hooks");
  await dialog.getByRole("checkbox", { name: "GitHub" }).uncheck();
  await dialog.getByRole("button", { name: "Add destination" }).click();
  await expect(headline(page)).toHaveText("Warehouse gets events from Stripe.");
  expect((await person.readSource("stripe"))?.destinationIds).toHaveLength(2);
  expect((await person.readSource("github"))?.destinationIds).toHaveLength(1);

  await test.step("two quick changes are both kept", async () => {
    await page.getByRole("switch", { name: /^Stripe/ }).click();
    await page.getByRole("switch", { name: /^GitHub/ }).click();
    await expect(headline(page)).toHaveText("Warehouse gets events from GitHub.");
    await expect.poll(async () => (await person.readSource("stripe"))?.destinationIds.length).toBe(1);
    await expect.poll(async () => (await person.readSource("github"))?.destinationIds.length).toBe(2);
  });

  await test.step("the same connection shows on the source", async () => {
    const stripe = await person.readSource("stripe");
    await page.goto(`/dashboard/sources/${stripe?.id}`);
    await expect(page.getByRole("switch", { name: /^Shop app/ })).toBeChecked();
    await expect(page.getByRole("switch", { name: /^Warehouse/ })).not.toBeChecked();
  });
});

test("a test shows what the destination answered", async ({ page, person }) => {
  await person.finishSetup(["stripe"]);
  const id = await person.addTestApp([]);
  await page.goto(`/dashboard/destinations/${id}`);

  await page.getByRole("button", { name: "Send test" }).click();
  await expect(page.getByText("It works. Events can go here.")).toBeVisible();

  await page.getByRole("region", { name: "How it answers" }).getByText("Fails").click();
  await expect(page.getByText("Not tested yet. Send a test")).toBeVisible();
  await page.getByRole("button", { name: "Send test" }).click();
  await expect(page.getByText("500 Internal Server Error")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Last test failed")).toBeVisible();
});

test("an address must be open to the internet, and a test really tries it", async ({ page, person }) => {
  await person.finishSetup(["stripe"]);
  const shop = await person.readDestination("Shop app");
  await page.goto(`/dashboard/destinations/${shop?.id}`);
  const address = page.getByRole("region", { name: "Address" }).getByRole("textbox");

  for (const [typed, problem] of [
    ["http://shop.example.com", "Start with https://"],
    ["https://localhost/hooks", "Use an address that is open to the internet."],
    ["https://192.168.1.10/hooks", "Use a domain name instead of an IP address."],
  ] as const) {
    await address.fill(typed);
    await page.keyboard.press("Enter");
    await expect(page.getByText(problem)).toBeVisible();
  }
  expect((await person.readDestination("Shop app"))?.url).toBe("https://shop.example.com/webhooks");

  // Names under .example never lead anywhere, so nobody receives this.
  await address.fill("https://no-such-name.example/hooks");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await person.readDestination("Shop app"))?.url).toBe("https://no-such-name.example/hooks");
  await page.getByRole("button", { name: "Send test" }).click();
  await expect(page.getByText("Last test failed")).toBeVisible();
});

test("how long to keep trying is saved for each destination", async ({ page, person }) => {
  await person.finishSetup(["stripe"]);
  const id = await person.addTestApp([]);
  await page.goto(`/dashboard/destinations/${id}`);
  await expect(page.getByRole("radio", { name: "1 day" })).toBeChecked();
  const recovery = page.getByRole("region", { name: "Recovery" });
  await expect(recovery).toContainText("About 20 tries");

  await recovery.getByText("3 days").click();
  await expect(recovery).toContainText("About 44 tries");
  await expect.poll(async () => (await person.readDestination("Test app"))?.retryHours).toBe(72);
  await page.reload();
  await expect(page.getByRole("radio", { name: "3 days" })).toBeChecked();
  expect((await person.readDestination("Shop app"))?.retryHours).toBe(24);
});

test("a destination is disabled with the keyboard, and a failed save is undone", async ({ page, person }) => {
  await person.finishSetup(["stripe"]);
  await page.goto("/dashboard/destinations");
  const more = page.getByRole("button", { name: "More for Shop app" });

  await more.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Disabled", { exact: true }).filter({ visible: true })).toHaveCount(1);
  await expect.poll(async () => (await person.readDestination("Shop app"))?.isEnabled).toBe(false);

  await page.route("**/api/destinations/*", (route) => route.abort());
  await more.click();
  await page.getByRole("menuitem", { name: "Enable" }).click();
  await expect(page.getByText("We couldn’t reach Relaymark").first()).toBeVisible();
  await expect(page.getByText("Disabled", { exact: true }).filter({ visible: true })).toHaveCount(1);
  await page.unroute("**/api/destinations/*");

  await more.click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No destinations yet")).toBeVisible();
});
