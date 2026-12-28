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
    command: `npm run start -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
