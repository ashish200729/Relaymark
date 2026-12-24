import { defineConfig, devices } from "@playwright/test";
import { WEB_URL } from "./tests/browser/start-product.ts";

export default defineConfig({
  testDir: "tests/browser",
  globalSetup: "./tests/browser/start-product.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  workers: 4,
  reporter: "list",
  use: { baseURL: WEB_URL, trace: "retain-on-failure" },
  projects: [
    { name: "chrome", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "safari", use: devices["Desktop Safari"] },
  ],
});
