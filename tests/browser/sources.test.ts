import { expect, headline, test } from "./person.ts";

test("a source is added, gets an address and a secret, and is renamed", async ({ page, person, context, browserName }) => {
  await person.finishSetup(["stripe", "github"]);
  await page.goto("/dashboard/sources");
  const dialog = page.getByRole("dialog");

  await test.step("a name is required, and a second Stripe is offered one", async () => {
    await page.getByRole("button", { name: "Add source" }).click();
    await dialog.getByText("Custom", { exact: true }).click();
    await dialog.getByRole("button", { name: "Add source" }).click();
    await expect(dialog.getByText("Enter a name.")).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: "Name" })).toBeFocused();
    await dialog.getByText("Stripe", { exact: true }).click();
    await expect(dialog.getByRole("textbox", { name: "Name" })).toHaveValue("Stripe 2");
  });

  await dialog.getByRole("textbox", { name: "Name" }).fill("Stripe EU");
  await page.keyboard.press("Enter");
  await expect(headline(page)).toHaveText("Stripe EU needs its signing secret.");

  await test.step("its address can be copied, and is its own", async () => {
    // Only Chrome lets a test read the clipboard.
    if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "Copy URL" }).click();
    await expect(page.getByText("Copied").first()).toBeVisible();
    const { sources } = await person.readConnections();
    expect(new Set(sources.map(({ address }) => address)).size).toBe(3);
    if (browserName !== "chromium") return;
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe(sources.find(({ name }) => name === "Stripe EU")?.address);
  });

  await test.step("its secret is checked, saved and never shown again", async () => {
    const secret = page.getByRole("region", { name: "Signing secret" }).getByRole("textbox");
    await secret.fill("sk_live_oops");
    await page.keyboard.press("Enter");
    await expect(page.getByText("A Stripe signing secret starts with whsec_.")).toBeVisible();
    await secret.fill("whsec_made_up");
    await page.keyboard.press("Enter");
    await expect(headline(page)).toHaveText("Stripe EU goes to Shop app.");
    await expect(secret).toHaveValue("");
    await page.reload();
    await expect(headline(page)).toHaveText("Stripe EU goes to Shop app.");
    expect(await page.content()).not.toContain("whsec_made_up");
  });

  await page.getByRole("region", { name: "Name" }).getByRole("textbox").fill("Payments EU");
  await page.keyboard.press("Enter");
  await expect(headline(page)).toHaveText("Payments EU goes to Shop app.");
});

test("a source is disabled, enabled and deleted", async ({ page, person }) => {
  await person.finishSetup(["github", "custom"]);
  await page.goto("/dashboard/sources");
  const names = page.getByRole("list", { name: "Sources" }).getByRole("link");
  await names.filter({ hasText: "Custom" }).click();
  await expect(headline(page)).toHaveText("Custom goes to Shop app.");

  for (const isEnabled of [false, true]) {
    await page.getByRole("switch", { name: "Enabled" }).click();
    await expect(headline(page)).toHaveText(isEnabled ? "Custom goes to Shop app." : "Custom is disabled.");
    await expect.poll(async () => (await person.readSource("custom"))?.isEnabled).toBe(isEnabled);
  }

  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "Delete source" }).click();
  await dialog.getByRole("button", { name: "Keep it" }).click();
  await expect(dialog).toBeHidden();
  expect(await person.readSource("custom")).toBeDefined();

  await page.getByRole("button", { name: "Delete source" }).click();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await page.waitForURL("**/dashboard/sources");
  await expect(names).toHaveText(["GitHub"]);
});

test("with everything deleted, the pages say what to do next and setup stays closed", async ({ page, person }) => {
  await person.finishSetup(["stripe"]);
  const { sources, destinations } = await person.readConnections();
  for (const { id } of sources) await person.request("DELETE", `sources/${id}`);
  for (const { id } of destinations) await person.request("DELETE", `destinations/${id}`);

  await page.goto("/dashboard");
  await expect(headline(page)).toHaveText("Add your first source.");
  await page.goto("/dashboard/sources");
  await expect(page.getByText("No sources yet")).toBeVisible();
  await page.goto("/dashboard/destinations");
  await expect(page.getByText("No destinations yet")).toBeVisible();
  await page.goto("/setup/connect");
  await page.waitForURL("**/dashboard");
});
