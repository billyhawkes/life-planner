import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl || testDatabaseUrl === process.env.DATABASE_URL) {
  throw new Error(
    "Set TEST_DATABASE_URL to a separate PostgreSQL database for Playwright.",
  );
}

const baseURL = "http://localhost:3013";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./tmp/playwright",
  use: { baseURL, serviceWorkers: "block", trace: "retain-on-failure" },
  webServer: {
    command: "bun run start",
    url: `${baseURL}/api/health/ready`,
    env: {
      PORT: "3013",
      SITE_URL: baseURL,
      DATABASE_URL: testDatabaseUrl,
      TZ: "America/New_York",
    },
    reuseExistingServer: false,
  },
});
