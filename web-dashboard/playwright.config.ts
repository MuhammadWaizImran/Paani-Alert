import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  timeout: 180000,
  workers: 1,
  expect: { timeout: 30000 },
  use: {
    baseURL: "http://localhost:3000",
    channel: "chrome",
    viewport: { width: 1440, height: 900 },
    trace: "off",
    actionTimeout: 30000,
    navigationTimeout: 90000,
  },
});
