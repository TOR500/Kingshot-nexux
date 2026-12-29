const { expect } = require("@playwright/test");
const { createHash } = require("node:crypto");

const MEMBER_PASSWORD = "test-member-pass";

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
  const memberHash = createHash("sha256").update(MEMBER_PASSWORD).digest("hex");
  await page.evaluate(hash => {
    appConfig = { ...appConfig, memberPassHash: hash };
    window.__appReady = true;
  }, memberHash);
  await page.fill("#passInput", MEMBER_PASSWORD);
  await page.click("button[data-i18n='loginBtn']");
  await expect(page.locator("#appScreen")).toBeVisible();
}

module.exports = { prepareAndLogin };
