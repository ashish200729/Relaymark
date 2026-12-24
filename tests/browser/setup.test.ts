import { isReady } from "@relaymark/shared";
import { expect, newEmail, PASSWORD, test } from "./person.ts";

test("someone signs up, sets up a project and lands on the dashboard", async ({ page, person }) => {
  await test.step("sign up", async () => {
    await page.goto("/sign-up");
    await page.getByLabel("Email").fill(newEmail());
    await page.locator("input[autocomplete=new-password]").fill(PASSWORD);
    await page.keyboard.press("Enter");
    await page.waitForURL("**/setup/project");
  });

  await test.step("name the project and choose three sources", async () => {
    await page.getByRole("textbox", { name: "Project name" }).fill("Juniper Goods");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("**/setup/sources");
    for (const name of [/^Stripe/, /^GitHub/, /^Custom/]) await page.getByRole("checkbox", { name }).check({ force: true });
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("**/setup/connect");
  });

  await test.step("connect each source", async () => {
    const secret = page.getByRole("textbox", { name: "Signing secret" });
    await secret.fill("nope");
    await page.keyboard.press("Enter");
    await expect(page.getByText("A Stripe signing secret starts with whsec_.")).toBeVisible();
    await secret.fill("whsec_made_up");
    await page.keyboard.press("Enter");

    await page.getByRole("button", { name: "Generate" }).click();
    await expect(secret).toHaveValue(/^[0-9a-f]{64}$/);
    await page.getByRole("button", { name: "Save", exact: true }).click();

    await page.getByRole("textbox", { name: "Name" }).fill("Till");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await person.readConnections()).sources.every(isReady)).toBe(true);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("**/setup/app");
  });

  await test.step("add the app", async () => {
    await page.getByRole("button", { name: "Save and finish" }).click();
    await expect(page.getByText("Enter a name.")).toBeVisible();
    await page.getByRole("textbox", { name: "App name" }).fill("Shop app");
    await page.getByRole("textbox", { name: "Address" }).fill("https://shop.example.com/webhooks");
    await page.keyboard.press("Enter");
    await page.waitForURL("**/dashboard");
  });

  const { sources, destinations } = await person.readConnections();
  expect(sources.map(({ kind }) => kind)).toEqual(["stripe", "github", "custom"]);
  expect(sources.at(-1)?.name).toBe("Till");
  for (const source of sources) expect(source.destinationIds).toEqual([destinations[0]?.id]);

  await page.goto("/setup/sources");
  await page.waitForURL("**/dashboard");
});

test("a signed-out visitor is sent to sign in", async ({ page }) => {
  await page.goto("/dashboard/sources");
  await page.waitForURL("**/sign-in");
});
