import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
// Playwright ships no Chromium for some distributions (Ubuntu 20.04), so local
// runs use the installed Google Chrome. CI uses the bundled browser.
const channel = process.env.CI ? undefined : "chrome";

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], channel } }],
  webServer: {
    // Tests the production build, so run `npm run build` first.
    // With a throwaway database, so that accounts can be tested.
    command: `node scripts/e2e-server.mjs ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
  },
});
