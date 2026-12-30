const { expect } = require("@playwright/test");

async function prepareAndLogin(page, { freshProfile = false, onboarding = false } = {}) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect.poll(async () => page.evaluate(() => window.__appReady === true)).toBe(true);
  if (!onboarding) {
    await page.evaluate(() => {
      localStorage.setItem("doa_onboarding_complete_v1", "1");
      document.getElementById("onboardingDialog")?.close();
    });
  }
  if (freshProfile) {
    await page.selectOption("#langSelect", "en");
    await page.evaluate(() => resetPlayerState());
  }
  await expect(page.locator("#appScreen")).toBeVisible();
}

module.exports = { prepareAndLogin };
