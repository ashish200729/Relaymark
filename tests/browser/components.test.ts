import { expect, test } from "./person.ts";

// Every component with sample data. A component that starts to need more than its
// props breaks here first.
test("the page with every component opens, and its dialogs too", async ({ page }) => {
  await page.goto("/components");
  await expect(page.getByRole("heading", { level: 1, name: "Components" })).toBeVisible();
  await page.getByRole("button", { name: "Resend many" }).click();
  await expect(page.getByRole("dialog", { name: "Resend 1,214 deliveries?" })).toBeVisible();
});
