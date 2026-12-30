const { test, expect } = require("@playwright/test");
const { createHash } = require("node:crypto");
const en = require("../locales/en.json");
const pl = require("../locales/pl.json");

test("player enters data, explores a demo, calculates and copies a result", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async text => { window.__journeyCopied = text; } }
    });
  });
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => window.__appReady === true)).toBe(true);
  await page.evaluate(() => localStorage.setItem("doa_onboarding_complete_v1", "1"));
  const hash = createHash("sha256").update("test-member-pass").digest("hex");
  await page.evaluate(memberPassHash => {
    appConfig = { ...appConfig, memberPassHash };
  }, hash);
  await page.fill("#passInput", "test-member-pass");
  await page.click("button[data-i18n='loginBtn']");
  await expect(page.locator("#appScreen")).toBeVisible();

  await page.selectOption("#langSelect", "en");
  await expect(page.locator(".primary-nav [data-section='events']")).toHaveText(en.navEvents);
  await page.click("#manualProfileShortcut");
  await page.fill("#audNick", "Journey Player");
  await page.fill("#audPower", "42");
  await expect(page.locator("#audPower")).toHaveValue("42");
  await page.selectOption("#langSelect", "pl");
  await expect(page.locator(".primary-nav [data-section='events']")).toHaveText(pl.navEvents);
  await expect(page.locator("#audNick")).toHaveValue("Journey Player");
  await expect(page.locator("#audPower")).toHaveValue("42");

  await page.click(".primary-nav [data-section='events']");
  await page.click("#tab-events .subtab[onclick*='ev-bag']");
  await page.fill("#sp5m", "3");
  await page.fill("#sp1h", "2");
  const previousKvkSpeed = await page.locator("#kSpeed").inputValue();
  await page.click("#ev-bag .card:has(#bagOut) [data-calc-action='demo']");
  await expect(page.locator("#bagOut [data-calc-demo-label]")).toBeVisible();
  const demo = page.locator("#ev-bag [data-calc-demo-panel]");
  await expect(demo).toBeVisible();
  const demoFields = demo.locator("[data-calc-demo-field]");
  await expect(demoFields).toHaveCount(6);
  for (const [field, value] of Object.entries({ m1: "10", m5: "5", h1: "2", h3: "0", h8: "0", h24: "0" })) {
    await expect(demo.locator(`[data-calc-demo-field='${field}']`)).toHaveValue(value);
  }
  await demo.locator("[data-calc-demo-field='m1']").fill("15");
  await expect(page.locator("#bagOut")).toContainText("160");
  await expect(page.locator("#sp5m")).toHaveValue("3");
  await expect(page.locator("#sp1h")).toHaveValue("2");
  await expect(page.locator("#kSpeed")).toHaveValue(previousKvkSpeed);

  await page.click("#ev-bag [data-calc-action='reset']");
  await expect(demo).toBeHidden();
  for (let i = 0; i < 6; i++) await expect(demoFields.nth(i)).toHaveValue("");
  await expect(page.locator("#bagOut")).toBeHidden();
  await expect(page.locator("#sp5m")).toHaveValue("3");
  await expect(page.locator("#sp1h")).toHaveValue("2");

  await page.click("#ev-bag button[onclick='calcBag()']");
  const output = page.locator("#bagOut");
  await expect(output).toBeVisible();
  await expect(output.locator("[data-calc-demo-label]")).toHaveCount(0);
  await expect(output).toContainText("135");
  await expect(output).toContainText(/4[,. \s]?050/);
  await expect(page.locator("#kSpeed")).toHaveValue("135");
  await page.click("#bagOut + .calc-copy-row [data-calc-action='copy']");
  const copiedResult = () => page.evaluate(() => window.__journeyCopied);
  await expect.poll(copiedResult).toContain(pl.bagSpeedupsTotal);
  await expect.poll(copiedResult).toContain(pl.bagKvkPoints);
  await expect.poll(copiedResult).toContain("135");
  await expect.poll(copiedResult).toContain("4,050");
  await expect.poll(copiedResult).not.toMatch(/🎒\n|🏆\n/u);
});
