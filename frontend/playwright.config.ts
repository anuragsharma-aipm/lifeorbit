import { defineConfig, devices } from "@playwright/test";

/** Runs against a LifeOrbit that is already running, with an empty database: E2E_URL, or http://127.0.0.1:3000. */
export default defineConfig({
  testDir: "e2e",
  workers: 1, // the journeys build on one another: the first one sets up the server
  retries: 0,
  timeout: 60_000,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_URL ?? "http://127.0.0.1:3000",
    timezoneId: "Europe/London",
    locale: "en-GB",
    actionTimeout: 10_000,
    trace: "retain-on-failure",
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testMatch: /journeys/ },
    { name: "pages", use: { ...devices["Desktop Chrome"] }, testMatch: /pages/, dependencies: ["desktop"] },
  ],
});
