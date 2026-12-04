import { defineConfig, devices } from "@playwright/test";

const CI = Boolean(process.env.CI);

/**
 * End-to-end against the real stack: Postgres, the Hono API and Next.js.
 * Start Postgres first (`docker compose up -d`). Locally this reuses servers
 * started with `pnpm dev`; in CI it runs the production build.
 */
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  reporter: CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
    viewport: { width: 1440, height: 900 },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: [
    {
      command: "pnpm --filter @ledgerly/api start",
      cwd: "../..",
      url: "http://localhost:4000/api/health",
      reuseExistingServer: !CI,
      timeout: 60_000,
    },
    {
      command: CI ? "pnpm start" : "pnpm dev",
      url: "http://localhost:3000/sign-in",
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
  ],
});
