const { test, expect } = require("@playwright/test");
const { prepareAndLogin } = require("./helpers");

async function mountHub(page) {
  await prepareAndLogin(page, { freshProfile: true });
  await expect(page.locator("#knowledgeHubMount > #knowledgeHub")).toBeVisible();
}

test("knowledge hub translates every entry and fits the viewport", async ({ page }) => {
  await mountHub(page);
  const languages = ["ar", "de", "en", "es", "fr", "id", "it", "ja", "ko", "pl", "pt", "ru", "tr", "zh"];
  for (const language of languages) {
    const result = await page.evaluate(async lang => {
      await setLang(lang);
      const pack = await (await fetch(`locales/${lang}.json`)).json();
      const entries = [...document.querySelectorAll("#knowledgeHub [data-i18n]")];
      return {
        missing: entries.filter(el => typeof pack[el.dataset.i18n] !== "string" ||
          !pack[el.dataset.i18n].trim() || el.textContent !== pack[el.dataset.i18n])
          .map(el => el.dataset.i18n),
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
      };
    }, language);
    expect(result.missing, language).toEqual([]);
    expect(result.overflow, language).toBe(false);
  }
});

test("each knowledge action opens the relevant existing calculator", async ({ page }) => {
  await mountHub(page);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const cases = [
    ["advisorProOpenFormation", "tactics", "marchOut", null],
    ["advisorProOpenBear", "tactics", "bearOut", null],
    ["advisorProOpenHealing", "tactics", "healOut", null],
    ["advisorProOpenGear", "optimizer", "govOut", "opt-charms"],
    ["advisorProOpenTruegold", "events", "tgOut", "ev-tg"],
    ["advisorProOpenEvents", "events", "kvkOut", "ev-kvk"]
  ];
  for (const [key, tab, target, subtab] of cases) {
    await page.evaluate(() => openTab("audit"));
    const button = page.locator(`#knowledgeHub button[data-i18n="${key}"]`);
    const details = button.locator("xpath=..");
    await details.locator("summary").click();
    const bounds = await button.boundingBox();
    expect(bounds.width, key).toBeGreaterThanOrEqual(44);
    expect(bounds.height, key).toBeGreaterThanOrEqual(44);
    await button.click();
    await expect(page.locator(`.sec[data-tab="${tab}"]`)).toBeVisible();
    if (subtab) await expect(page.locator(`#${subtab}`)).toBeVisible();
    const card = page.locator(`#${target}`).locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' card ')]");
    await expect(card).toBeVisible();
    await expect.poll(() => card.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return rect.top < window.innerHeight && rect.bottom > 0;
    })).toBe(true);
  }
  expect(errors).toEqual([]);
});

test("knowledge details reveal the localized reference and collapse again", async ({ page }) => {
  await mountHub(page);
  const details = page.locator("#knowledgeHub details").first();
  const text = details.locator("[data-i18n='advisorFormation']");
  await expect(details).not.toHaveAttribute("open", "");
  await expect(text).toBeHidden();
  await details.locator("summary").click();
  await expect(details).toHaveAttribute("open", "");
  await expect(text).toBeVisible();
  await expect(text).toHaveText(/10\/10\/80/);
  await details.locator("summary").click();
  await expect(text).toBeHidden();
});
