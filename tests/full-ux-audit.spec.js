const { test, expect } = require("@playwright/test");
const { createHash } = require("node:crypto");

const MEMBER_PASSWORD = "test-member-pass";
const RAW_I18N_GUARDS = ["stateSave", "stateExport", "stateImport", "stateReset", "navAuditStart", "loginTitle"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 800 }
];

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function pngSampleBuffer() {
  return Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAoMBgAExxN8AAAAASUVORK5CYII=",
    "base64"
  );
}

async function assertNoHorizontalOverflow(page, context) {
  const noOverflow = await page.evaluate(() => {
    const root = document.scrollingElement || document.documentElement;
    return root.scrollWidth <= root.clientWidth;
  });
  expect(noOverflow, `Wykryto poziomy overflow: ${context}`).toBe(true);
}

async function assertNoRawI18nKeys(page, context) {
  const state = await page.evaluate((guards) => {
    const rawDataI18n = Array.from(document.querySelectorAll("[data-i18n]")).some(element => {
      const key = element.getAttribute("data-i18n");
      return key && element.textContent.trim() === key;
    });
    const rawPlaceholder = Array.from(document.querySelectorAll("[data-i18n-placeholder]")).some(element => {
      const key = element.getAttribute("data-i18n-placeholder");
      return key && element.getAttribute("placeholder") === key;
    });
    const rawTitle = Array.from(document.querySelectorAll("[data-i18n-title]")).some(element => {
      const key = element.getAttribute("data-i18n-title");
      return key && element.getAttribute("title") === key;
    });
    const rawGuardVisible = guards.some(key => document.body.textContent.includes(key));
    return { rawDataI18n, rawPlaceholder, rawTitle, rawGuardVisible };
  }, RAW_I18N_GUARDS);

  expect(state.rawDataI18n, `${context}: surowy data-i18n`).toBe(false);
  expect(state.rawPlaceholder, `${context}: surowy data-i18n-placeholder`).toBe(false);
  expect(state.rawTitle, `${context}: surowy data-i18n-title`).toBe(false);
  expect(state.rawGuardVisible, `${context}: surowy klucz guard`).toBe(false);
}

async function assertNoNaNOrUndefined(page, context) {
  const bodyText = await page.locator("body").innerText();
  expect(bodyText.includes("NaN"), `${context}: znaleziono NaN`).toBe(false);
  expect(bodyText.includes("undefined"), `${context}: znaleziono undefined`).toBe(false);
}

async function prepareAndLogin(page) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect.poll(async () => page.evaluate(() => window.__appReady === true)).toBe(true);
  await page.evaluate(memberHash => {
    appConfig = { ...appConfig, memberPassHash: memberHash };
    window.__appReady = true;
  }, hash(MEMBER_PASSWORD));
  await page.fill("#passInput", MEMBER_PASSWORD);
  await page.click("button[data-i18n='loginBtn']");
  await expect(page.locator("#appScreen")).toBeVisible();
}

async function clickVisibleInputs(page, scope) {
  const controls = page.locator(
    `${scope} input:visible:not([type='hidden']):not([type='file']):not([type='password']), ${scope} select:visible, ${scope} textarea:visible`
  );
  const count = await controls.count();
  for (let i = 0; i < count; i++) {
    const control = controls.nth(i);
    await control.click();
    const tagName = await control.evaluate(el => el.tagName.toLowerCase());
    if (tagName === "select") {
      const options = await control.locator("option").all();
      if (options.length > 1) {
        const value = await options[options.length - 1].getAttribute("value");
        if (value) await control.selectOption(value);
      }
      continue;
    }

    const type = (await control.getAttribute("type")) || "text";
    if (type === "checkbox" || type === "radio") {
      await control.check({ force: true });
      continue;
    }

    if (type === "number" || type === "text" || tagName === "textarea") {
      await control.evaluate(el => {
        if (el.readOnly || el.disabled) return;
        if (el.id === "profileShareUrl") return;
        const min = el.min === "" ? -Infinity : Number(el.min);
        const max = el.max === "" ? Infinity : Number(el.max);
        const current = Number(String(el.value).replace(",", "."));
        let next = Number.isFinite(current) ? current + 1 : 1;
        if (!Number.isFinite(next)) next = 1;
        next = Math.max(min, Math.min(max, next));
        el.value = String(next);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });
    }
  }
}

async function clickQuickAdds(page, scope) {
  const quickButtons = page.locator(`${scope} .quick-increment-chips button:visible`);
  const count = await quickButtons.count();
  for (let i = 0; i < count; i++) await quickButtons.nth(i).click();
}

async function clickVisibleCalcButtons(page, scope) {
  await page.evaluate(scopeSelector => {
    const buttons = Array.from(document.querySelectorAll(`${scopeSelector} button`));
    const isVisible = element => {
      if (!(element instanceof HTMLElement)) return false;
      const style = window.getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") return false;
      return element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0;
    };
    buttons.forEach(button => {
      if (!isVisible(button)) return;
      const onclick = button.getAttribute("onclick") || "";
      if (!onclick) return;
      if (/sharePlayerProfile|copyAuditReport|document\.getElementById\('multiImgInput'\)/.test(onclick)) return;
      button.click();
    });
  }, scope);
}

async function walkTabsAndSubtabs(page, viewport) {
  const navSelector = viewport.width < 768 ? ".mobile-nav-btn" : ".tab";
  const tabButtons = page.locator(`${navSelector}[data-section]`);
  const tabCount = await tabButtons.count();
  for (let i = 0; i < tabCount; i++) {
    const tab = tabButtons.nth(i);
    const section = await tab.getAttribute("data-section");
    await tab.click();
    await expect
      .poll(async () => page.locator(`.sec[data-tab="${section}"]:not(.hidden)`).count())
      .toBeGreaterThan(0);
    await assertNoHorizontalOverflow(page, `tab ${section}`);

    const subtabs = page.locator(`.sec[data-tab="${section}"]:not(.hidden) .subtab:visible`);
    const subCount = await subtabs.count();
    if (subCount === 0) {
      await clickVisibleInputs(page, `.sec[data-tab="${section}"]:not(.hidden)`);
      await clickQuickAdds(page, `.sec[data-tab="${section}"]:not(.hidden)`);
      await clickVisibleCalcButtons(page, `.sec[data-tab="${section}"]:not(.hidden)`);
      await assertNoHorizontalOverflow(page, `tab ${section} (no subtab)`);
      continue;
    }

    for (let j = 0; j < subCount; j++) {
      const subtab = subtabs.nth(j);
      await subtab.click();
      const eventsDayButtons = page.locator("#ev-kvk:not(.hidden) .day-btn:visible");
      const dayCount = await eventsDayButtons.count();
      for (let day = 0; day < dayCount; day++) await eventsDayButtons.nth(day).click();
      await clickVisibleInputs(page, `.sec[data-tab="${section}"]:not(.hidden)`);
      await clickQuickAdds(page, `.sec[data-tab="${section}"]:not(.hidden)`);
      await clickVisibleCalcButtons(page, `.sec[data-tab="${section}"]:not(.hidden)`);
      await assertNoHorizontalOverflow(page, `tab ${section} subtab #${j + 1}`);
    }
  }
}

async function cycleLanguages(page) {
  const options = await page.locator("#langSelect option").all();
  for (const option of options) {
    const value = await option.getAttribute("value");
    if (!value) continue;
    await page.selectOption("#langSelect", value);
    await assertNoRawI18nKeys(page, `język ${value}`);
    await assertNoNaNOrUndefined(page, `język ${value}`);
  }
}

async function verifyStateControls(page) {
  await page.click("#stateSaveBtn");
  await expect(page.locator("#stateStatus")).toBeVisible();

  const downloads = [];
  page.on("download", download => downloads.push(download));
  await page.click("#stateExportBtn");
  await page.click("#stateExportBtn");
  await expect.poll(() => downloads.length).toBe(1);
  expect(downloads).toHaveLength(1);
  expect(downloads[0].suggestedFilename()).toBe("doa-nexus-player-state.json");

  const importedState = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("doa_nexus_player_state_v2"));
    state.fields.audNick.value = "Imported_Warrior";
    return state;
  });
  await page.setInputFiles("#playerStateImportInput", {
    name: "player-state.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(importedState))
  });
  await expect(page.locator("#audNick")).toHaveValue("Imported_Warrior");

  page.once("dialog", dialog => dialog.accept());
  await page.click("#stateResetBtn");
  await expect(page.locator("#audNick")).toHaveValue("DOA_Warrior");
  expect(await page.evaluate(() => localStorage.getItem("doa_nexus_player_state_v2"))).toBeNull();
}

async function verifyOcrFlow(page) {
  await page.evaluate(() => {
    window.Tesseract = {
      createWorker: async () => ({
        recognize: async () => ({
          data: { text: "Power 80.5M VIP 9 Troop Tier T11 Troops 15,000 Wounded 1,500,000" }
        }),
        terminate: async () => {}
      })
    };
  });
  await page.setInputFiles("#multiImgInput", {
    name: "sample-account.png",
    mimeType: "image/png",
    buffer: pngSampleBuffer()
  });
  await expect(page.locator("#audPower")).toHaveValue("80.5");
  await expect(page.locator("#audVip")).toHaveValue("9");
  await expect(page.locator("#audTier")).toHaveValue("T11");
  await expect(page.locator("#trCount")).toHaveValue("15000");
  await expect(page.locator("#wTotal")).toHaveValue("1500000");
  await expect(page.locator("#auditDashboard")).toBeVisible();
  await expect(page.locator("#auditShareText")).toBeVisible();
  await assertNoNaNOrUndefined(page, "po OCR");
}

test.describe("Full UX behavioral audit", () => {
  test("player-driven full audit for mobile and desktop", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "Ten audyt uruchamia scenariusze viewportów wewnątrz jednego projektu.");
    test.setTimeout(180000);

    for (const viewport of VIEWPORTS) {
      const consoleErrors = [];
      const pageErrors = [];
      page.removeAllListeners("console");
      page.removeAllListeners("pageerror");
      page.on("console", message => {
        if (message.type() !== "error") return;
        const text = message.text();
        if (!text.startsWith("X-Frame-Options may only be set via an HTTP header")) consoleErrors.push(text);
      });
      page.on("pageerror", error => pageErrors.push(error.message || String(error)));

      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await prepareAndLogin(page);
      await walkTabsAndSubtabs(page, viewport);
      await cycleLanguages(page);
      await verifyStateControls(page);
      await page.click((viewport.width < 768 ? ".mobile-nav-btn" : ".tab") + "[data-section='audit']");
      await verifyOcrFlow(page);
      await assertNoRawI18nKeys(page, `${viewport.name} final`);
      await assertNoHorizontalOverflow(page, `${viewport.name} final`);
      await assertNoNaNOrUndefined(page, `${viewport.name} final`);
      expect(consoleErrors, `${viewport.name}: console errors`).toEqual([]);
      expect(pageErrors, `${viewport.name}: uncaught page errors`).toEqual([]);
      await page.click("#logoutBtn");
      await expect(page.locator("#loginScreen")).toBeVisible();
      await page.evaluate(() => {
        localStorage.clear();
        sessionStorage.clear();
      });
    }
  });
});
