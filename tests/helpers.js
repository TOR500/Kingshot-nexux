const { expect } = require("@playwright/test");

const MEMBER_PASSWORD = "test-member-pass";
const MEMBER_PASSWORD_HASH = "020b62ef5e11466a10a8c8aa056c5058817c71bb705e1670acd487ec50c9dfb9";

async function prepareAndLogin(page, { freshProfile = false, onboarding = false } = {}) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect.poll(async () => page.evaluate(() => window.__appReady === true)).toBe(true);
  if (!onboarding) await page.evaluate(() => localStorage.setItem("doa_onboarding_complete_v1", "1"));
  if (freshProfile) {
    await page.selectOption("#langSelect", "en");
    await page.evaluate(() => {
      localStorage.removeItem("doa_nexus_player_state_v2");
      localStorage.removeItem("doa_player_profile_v7");
    });
  }
  await page.evaluate(hash => {
    appConfig = { ...appConfig, memberPassHash: hash };
    window.__appReady = true;
  }, MEMBER_PASSWORD_HASH);
  await page.fill("#passInput", MEMBER_PASSWORD);
  await page.click("button[data-i18n='loginBtn']");
  await expect(page.locator("#appScreen")).toBeVisible();
}

module.exports = { prepareAndLogin };
