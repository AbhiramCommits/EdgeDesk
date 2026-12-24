import { defineConfig, devices } from "@playwright/test";

const LOCAL_URL = "http://127.0.0.1:8787";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: process.env["BASE_URL"] ?? LOCAL_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  // Set BASE_URL to run the suite against a deployed copy instead of a local one.
  ...(process.env["BASE_URL"]
    ? {}
    : {
        webServer: {
          // Fresh local D1, migrations and seed data, then the Worker serves both the
          // built app and the API, exactly as it does when deployed.
          command: "pnpm build && bash e2e/start-api.sh",
          url: `${LOCAL_URL}/api/health`,
          reuseExistingServer: false,
          timeout: 180_000,
          stdout: "pipe",
          stderr: "pipe",
        },
      }),
});
