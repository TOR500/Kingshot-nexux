const { test, expect } = require("@playwright/test");
const { createHash } = require("node:crypto");

const LANGUAGES = ["pl", "en", "de", "fr", "es", "pt", "it", "ru", "tr", "ar", "id", "ko", "ja", "zh"];
const ROLE_PASSWORDS = {
  admin: "test-admin-pass",
  r4: "test-r4-pass",
  member: "test-member-pass"
};
const I18N_KEYS_TO_GUARD = [
  "loginTitle",
  "loginDesc",
  "tabScanner",
  "tabOptimizer",
  "tabTactics",
  "tabTroops",
  "tabEvents"
];

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

async function preparePage(page) {
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", message => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", error => {
    pageErrors.push(error.message || String(error));
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.evaluate(async ({ adminHash, r4Hash, memberHash }) => {
    const waitConfigReady = async () => {
      try {
        await Promise.resolve(configReady);
      } catch (error) {}
    };
    await waitConfigReady();
    await new Promise(resolve => setTimeout(resolve, 0));
    await waitConfigReady();
    appConfig = {
      ...appConfig,
      rolePassHashes: {
        ...appConfig.rolePassHashes,
        admin: adminHash,
        r4: r4Hash,
        member: memberHash
      }
    };
    configReady = Promise.resolve(true);
    window.__appReady = true;
  }, {
    adminHash: hash(ROLE_PASSWORDS.admin),
    r4Hash: hash(ROLE_PASSWORDS.r4),
    memberHash: hash(ROLE_PASSWORDS.member)
  });
  await expect(page.locator("#loginScreen")).toBeVisible();
  await expect(page.locator("#tab-scanner")).toHaveCount(1);
  await expect(page.locator("#tab-events")).toHaveCount(1);
  await expect(page.locator("footer.legal-disclaimer")).toHaveCount(1);
  return { consoleErrors, pageErrors };
}

async function loginAs(page, password) {
  const loginScreen = page.locator("#loginScreen");
  const passInput = loginScreen.locator("#passInput");
  const loginButton = loginScreen.locator("button[data-i18n='loginBtn']").first();

  await expect(loginScreen).toBeVisible();
  await expect(passInput).toBeVisible();
  await expect(passInput).toBeEditable();
  await expect(loginButton).toBeVisible();
  await expect.poll(async () => page.evaluate(() => window.__appReady === true), {
    message: "Aplikacja powinna zakończyć bootstrap przed logowaniem"
  }).toBe(true);
  await passInput.fill(password);
  await loginButton.click();
  await expect(page.locator("#appScreen")).toBeVisible();
}

test.describe("Smoke", () => {
  test("brak błędów konsoli/pageerror przy ładowaniu", async ({ page }) => {
    const errors = await preparePage(page);
    await expect.poll(() => errors.consoleErrors, { message: "console.error nie powinien wystąpić" }).toEqual([]);
    await expect.poll(() => errors.pageErrors, { message: "pageerror nie powinien wystąpić" }).toEqual([]);
  });

  test("logowanie użytkownika i administratora działa przez SHA-256", async ({ page }) => {
    await preparePage(page);
    await loginAs(page, ROLE_PASSWORDS.member);
    await expect(page.locator("#adminTabBtn")).toHaveClass(/hidden/);
    await page.click("#logoutBtn");
    await expect(page.locator("#loginScreen")).toBeVisible();

    await loginAs(page, ROLE_PASSWORDS.r4);
    await expect(page.locator("#adminTabBtn")).not.toHaveClass(/hidden/);
    await page.click("#logoutBtn");
    await expect(page.locator("#loginScreen")).toBeVisible();

    await loginAs(page, ROLE_PASSWORDS.admin);
    await expect(page.locator("#adminTabBtn")).not.toHaveClass(/hidden/);
  });

  test("przełączanie wszystkich 14 języków bez surowych kluczy i i18n-loading", async ({ page }) => {
    await preparePage(page);
    await loginAs(page, ROLE_PASSWORDS.member);

    for (const language of LANGUAGES) {
      await page.selectOption("#langSelect", language);
      await expect(page.locator("html")).not.toHaveClass(/i18n-loading/);

      const state = await page.evaluate((keys) => {
        const i18nRawKeyVisible = Array.from(document.querySelectorAll("[data-i18n]")).some(element => {
          const key = element.getAttribute("data-i18n");
          return key && element.textContent.trim() === key;
        });
        const placeholderRawKeyVisible = Array.from(document.querySelectorAll("[data-i18n-placeholder]")).some(element => {
          const key = element.getAttribute("data-i18n-placeholder");
          return key && element.getAttribute("placeholder") === key;
        });
        const titleRawKeyVisible = Array.from(document.querySelectorAll("[data-i18n-title]")).some(element => {
          const key = element.getAttribute("data-i18n-title");
          return key && element.getAttribute("title") === key;
        });
        const guardKeysVisible = keys.some(key => document.body.textContent.includes(key));
        return {
          i18nRawKeyVisible,
          placeholderRawKeyVisible,
          titleRawKeyVisible,
          guardKeysVisible
        };
      }, I18N_KEYS_TO_GUARD);

      expect(state.i18nRawKeyVisible, `Surowy klucz data-i18n w języku ${language}`).toBe(false);
      expect(state.placeholderRawKeyVisible, `Surowy klucz placeholder w języku ${language}`).toBe(false);
      expect(state.titleRawKeyVisible, `Surowy klucz title w języku ${language}`).toBe(false);
      expect(state.guardKeysVisible, `Widoczny surowy klucz w tekście strony dla ${language}`).toBe(false);
    }
  });

  test("asynchroniczne partiale i dynamiczne locale JSON ładują się poprawnie", async ({ page }) => {
    const localeRequests = new Set();
    page.on("requestfinished", request => {
      const url = request.url();
      const match = /\/locales\/([a-z]{2})\.json/i.exec(url);
      if (match) localeRequests.add(match[1]);
    });

    await preparePage(page);
    await loginAs(page, ROLE_PASSWORDS.member);
    await page.selectOption("#langSelect", "en");
    await page.selectOption("#langSelect", "pl");

    await expect.poll(() => localeRequests.has("en")).toBe(true);
    await expect.poll(() => localeRequests.has("pl")).toBe(true);
    await expect(page.locator("#tab-scanner")).toBeAttached();
    await expect(page.locator("#tab-audit")).toBeAttached();
    await expect(page.locator("#tab-optimizer")).toBeAttached();
    await expect(page.locator("#tab-tactics")).toBeAttached();
    await expect(page.locator("#tab-troops")).toBeAttached();
    await expect(page.locator("#tab-events")).toBeAttached();
    await expect(page.locator("#tab-admin")).toBeAttached();
  });

  test("brak poziomego scrolla we wszystkich viewportach", async ({ page }) => {
    await preparePage(page);
    await loginAs(page, ROLE_PASSWORDS.admin);
    const tabs = ["scanner", "audit", "optimizer", "tactics", "troops", "events", "admin"];
    for (const tab of tabs) {
      await page.locator(`.mobile-nav-btn[data-section=\"${tab}\"], .tab[data-section=\"${tab}\"]`).first().click();
      await expect(page.locator(`#tab-${tab}`)).toBeVisible();
      const noHorizontalScroll = await page.evaluate(() => {
        const root = document.scrollingElement || document.documentElement;
        return root.scrollWidth <= root.clientWidth;
      });
      expect(noHorizontalScroll, `Poziomy scroll wykryty po otwarciu zakładki ${tab}`).toBe(true);
    }
  });

  test("kalkulatory otwierają się poprawnie i brak poziomego scrolla na mobile", async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith("mobile"), "Ten test dotyczy tylko widoku mobilnego.");
    await preparePage(page);
    await loginAs(page, ROLE_PASSWORDS.admin);

    const tabs = ["scanner", "audit", "optimizer", "tactics", "troops", "events", "admin"];
    for (const tab of tabs) {
      await page.locator(`.mobile-nav-btn[data-section="${tab}"]`).click();
      await expect(page.locator(`#tab-${tab}`)).toBeVisible();
      const noHorizontalScroll = await page.evaluate(() => {
        const root = document.scrollingElement || document.documentElement;
        return root.scrollWidth <= root.clientWidth;
      });
      expect(noHorizontalScroll, `Poziomy scroll wykryty po otwarciu zakładki ${tab}`).toBe(true);
    }

    await page.locator(".mobile-nav-btn[data-section='optimizer']").click();
    const optimizerSubtabs = page.locator("#tab-optimizer .subtab");
    for (let i = 0; i < await optimizerSubtabs.count(); i++) {
      await optimizerSubtabs.nth(i).click();
      const noHorizontalScroll = await page.evaluate(() => {
        const root = document.scrollingElement || document.documentElement;
        return root.scrollWidth <= root.clientWidth;
      });
      expect(noHorizontalScroll, `Poziomy scroll wykryty po optimizer subtab #${i + 1}`).toBe(true);
    }

    await page.locator(".mobile-nav-btn[data-section='events']").click();
    const eventSubtabs = page.locator("#tab-events .subtab");
    for (let i = 0; i < await eventSubtabs.count(); i++) {
      await eventSubtabs.nth(i).click();
      const noHorizontalScroll = await page.evaluate(() => {
        const root = document.scrollingElement || document.documentElement;
        return root.scrollWidth <= root.clientWidth;
      });
      expect(noHorizontalScroll, `Poziomy scroll wykryty po events subtab #${i + 1}`).toBe(true);
    }

    await eventSubtabs.first().click();
    await page.locator("#tab-events .day-btn").first().click();
    const dayButtons = page.locator("#tab-events .day-btn");
    for (let i = 0; i < await dayButtons.count(); i++) {
      await dayButtons.nth(i).click();
      const noHorizontalScroll = await page.evaluate(() => {
        const root = document.scrollingElement || document.documentElement;
        return root.scrollWidth <= root.clientWidth;
      });
      expect(noHorizontalScroll, `Poziomy scroll wykryty po przełączeniu dnia KvK #${i + 1}`).toBe(true);
    }
  });

  test("mobile touch targety mają minimum 44px", async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith("mobile"), "Ten test dotyczy tylko widoku mobilnego.");
    await preparePage(page);
    await loginAs(page, ROLE_PASSWORDS.admin);

    const tooSmall = await page.evaluate(() => {
      const selectors = [".mobile-nav-btn", ".btn-sm", ".subtab", ".day-btn", ".eye-btn"];
      const failing = [];
      selectors.forEach(selector => {
        document.querySelectorAll(selector).forEach(el => {
          const style = window.getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden") return;
          const rect = el.getBoundingClientRect();
          if (rect.width < 44 || rect.height < 44) {
            failing.push({
              selector,
              width: Math.round(rect.width * 10) / 10,
              height: Math.round(rect.height * 10) / 10,
              text: (el.textContent || "").trim().slice(0, 40)
            });
          }
        });
      });
      return failing;
    });
    expect(tooSmall, `Wykryto touch targety <44px: ${JSON.stringify(tooSmall)}`).toEqual([]);
  });
});
