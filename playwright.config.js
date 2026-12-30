const { defineConfig } = require("@playwright/test");
const systemChromiumPath = process.env.PLAYWRIGHT_CHROMIUM_PATH || "/usr/bin/google-chrome";

module.exports = defineConfig({
  testDir: "./tests",
  timeout: 30000,
  globalTimeout: Number(process.env.PLAYWRIGHT_GLOBAL_TIMEOUT_MS || 0),
  fullyParallel: !process.env.LIVE_SITE_URL,
  workers: process.env.LIVE_SITE_URL ? 1 : 4,
  expect: {
    timeout: 10000
  },
  use: {
    baseURL: "http://127.0.0.1:4173",
    launchOptions: {
      executablePath: systemChromiumPath
    }
  },
  webServer: {
    command: "python3 -m http.server 4173 --bind 127.0.0.1",
    port: 4173,
    reuseExistingServer: true
  },
  projects: [
    {
      name: "chromium",
      use: {
        browserName: "chromium",
        viewport: { width: 1280, height: 800 }
      }
    },
    {
      name: "mobile-small",
      use: {
        browserName: "chromium",
        viewport: { width: 375, height: 812 }
      }
    },
    {
      name: "mobile",
      use: {
        browserName: "chromium",
        viewport: { width: 390, height: 844 }
      }
    },
    {
      name: "mobile-large",
      use: {
        browserName: "chromium",
        viewport: { width: 412, height: 915 }
      }
    },
    {
      name: "tablet",
      use: {
        browserName: "chromium",
        viewport: { width: 768, height: 1024 }
      }
    },
    {
      name: "desktop",
      use: {
        browserName: "chromium",
        viewport: { width: 1280, height: 800 }
      }
    }
  ]
});
