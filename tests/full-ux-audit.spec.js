const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { prepareAndLogin } = require("./helpers");

const RAW_I18N_GUARDS = ["stateSave", "stateExport", "stateImport", "stateReset", "navAuditStart", "loginTitle", "demoProfileLoad"];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 800 }
];

test("initial scripts do not block parsing and prelaunch defaults closed", async () => {
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  expect(html).toMatch(/<html\b[^>]*class="[^"]*\bprelaunch-locked\b/);
  const scripts = html.match(/<script\b[^>]*\bsrc="[^"]+"[^>]*>/g) || [];
  expect(scripts.length).toBeGreaterThan(0);
  expect(scripts.every(script => /\bdefer\b/.test(script))).toBe(true);
});

test("new visitors start in English and a manually selected language persists", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "language", { configurable: true, value: "pl-PL" }));
  await page.goto("/?lang=pl");
  await expect.poll(() => page.evaluate(() => window.__appReady)).toBe(true);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("#langSelect")).toHaveValue("en");
  await expect(page.locator("#prelaunchLanguage")).toHaveValue("en");
  expect(await page.evaluate(() => localStorage.getItem("doa_lang"))).toBe("en");
  await page.selectOption("#langSelect", "pl");
  await expect(page.locator("#prelaunchLanguage")).toHaveValue("pl");
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__appReady)).toBe(true);
  await expect(page.locator("html")).toHaveAttribute("lang", "pl");
});

test("prelaunch lock supports languages, preview, and session persistence", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => window.__appReady)).toBe(true);
  await expect(page.locator("#prelaunchScreen")).toBeVisible();
  await expect(page.locator("#prelaunchTitle")).toHaveText("Available Soon — Updates in Progress");
  await expect(page.locator(".container")).toHaveJSProperty("inert", true);
  for (const language of ["en", "pl", "de", "fr", "es", "pt", "it", "ru", "tr", "ar", "id", "ko", "ja", "zh"]) {
    await page.selectOption("#prelaunchLanguage", language);
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await expect(page.locator("#prelaunchTitle")).not.toBeEmpty();
    await assertNoHorizontalOverflow(page, `prelaunch ${language}`);
  }
  await page.selectOption("#prelaunchLanguage", "pl");
  await expect(page.locator("#prelaunchTitle")).toHaveText("Strona będzie dostępna wkrótce — trwają aktualizacje");
  await page.goto("/?preview=1");
  await expect.poll(() => page.evaluate(() => window.__appReady)).toBe(true);
  expect(await page.evaluate(() => sessionStorage.getItem("titan_preview_mode"))).toBe("1");
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => window.__appReady)).toBe(true);
  await expect(page.locator("#prelaunchScreen")).toBeHidden();
  const onboarding = page.locator("#onboardingDialog");
  if (await onboarding.isVisible()) await page.evaluate(() => finishOnboarding());
  await page.locator("#prelaunchPreviewToggle").click();
  await expect(page.locator("#prelaunchScreen")).toBeVisible();
  await page.locator("#prelaunchReturn").click();
  await expect(page.locator("#prelaunchScreen")).toBeHidden();
  await expect(page.locator(".container")).toHaveJSProperty("inert", false);
});

test.describe("prelaunch launch flag", () => {
  test.use({ serviceWorkers: "block" });

  test("prelaunch lock bypasses webdriver and respects the launch flag", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#prelaunchScreen")).toBeHidden();
    await expect(page.locator("#prelaunchPreviewToggle")).toBeHidden();
    await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
    await page.route("**/js/site-config.js?*", async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace("prelaunchLock: true", "prelaunchLock: false");
      await route.fulfill({ response, body });
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    expect(await page.evaluate(() => window.SITE_CONFIG.prelaunchLock)).toBe(false);
    await expect(page.locator("#prelaunchScreen")).toBeHidden();
  });
});

test("OCR matches whole hero names and rejects out-of-range equipment levels", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  const result = await page.evaluate(() => {
    detectedHeroes = [];
    const unrelated = "Generic amazing equipment";
    collectDetectedHeroes(unrelated);
    const falseMatches = detectedHeroes.slice();
    const falseCategories = classifyScreenshot(unrelated);
    collectDetectedHeroes("Jabel 5 stars Hero Gear Lv 100 Exclusive Weapon +10; Chenko 4 stars Hero Gear Lv 999 Exclusive Weapon +99");
    const heroes = detectedHeroes.map(hero => ({ ...hero }));
    collectDetectedHeroes("Jabel Hero Gear Lv 999 Exclusive Weapon +99");
    return { falseMatches, falseCategories, heroes, preserved: detectedHeroes[0] };
  });
  expect(result.falseMatches).toEqual([]);
  expect(result.falseCategories).not.toContain("heroes");
  expect(result.heroes).toEqual([
    { name: "Jabel", stars: "5", gear: "100", weapon: "10" },
    { name: "Chenko", stars: "4", gear: "", weapon: "" }
  ]);
  expect(result.preserved).toEqual(result.heroes[0]);
});

test("OCR visual chief slots require a profile screen", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  const result = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 390;
    canvas.height = 844;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ddaa22";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    const item = { file: blob, name: "screen.png" };
    const scan = async text => {
      detectedData = {};
      detectedConfidence = {};
      parseKingshotScreenshot(text, item);
      await enrichVisualDetections(item, text);
      return { ...detectedData };
    };
    return {
      overview: await scan("Bonus Overview\nChief Gear\nCavalry Defense 478.8%"),
      mention: await scan("Power 80M Chief Gear Slot 1 Gold"),
      profile: await scan("Chief Profile\nChief Gear")
    };
  });
  expect(result.overview.CavalryDefense).toBe(478.8);
  expect(result.overview.ch_cav_6).toBeUndefined();
  expect(result.mention.ch_cav_6).toBeUndefined();
  expect(result.profile.ch_cav_6).toBeDefined();
});

test("OCR parses abbreviated backpack quantities without changing decimal combat stats", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  const result = await page.evaluate(() => {
    detectedData = {};
    detectedStats = {};
    parseKingshotScreenshot("Forge Hammers 1.5K Mithril 2M Satyna 3B Zdrowie Piechoty 362,2%", {});
    return { ...detectedData };
  });
  expect(result.budHam).toBe(1500);
  expect(result.budMit).toBe(2000000);
  expect(result.ggSatin).toBe(3000000000);
  expect(result.InfantryHealth).toBe(362.2);
});

test("OCR recognizes Polish and English tactical stat labels and decimal separators", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  const result = await page.evaluate(() => {
    detectedData = {};
    detectedStats = {};
    parseKingshotScreenshot([
      "Atak Piechoty 362,2%", "Obrona Piechoty 101.1%", "Zdrowie Piechoty 102,2%", "Zabójczość Piechoty 103.3%",
      "Atak Kawalerii 104,4%", "Obrona Kawalerii 105.5%", "Zdrowie Kawalerii 106,6%", "Zabójczość Kawalerii 107.7%",
      "Atak Łuczników 108,8%", "Obrona Łuczników 109.9%", "Zdrowie Łuczników 110,1%", "Zabójczość Łuczników 111.2%",
      "Atak drużyny 112,3%", "Obrona drużyny 113.4%", "Zabójczość drużyny 114,5%",
      "Prędkość leczenia 115.6%", "Prędkość szkolenia 116,7%", "Maks. liczba szkoleń 12000", "Przyspieszenie marszu 118.9%"
    ].join("\n"), {});
    const polish = { ...detectedData };
    detectedData = {};
    detectedStats = {};
    parseKingshotScreenshot("Team Defense 24.5% Team Lethality 25,6% Maximum Training Capacity 1,200 March Speed 26.7% Marksman Attack 33,3% Płyn polerski 1.5K Stop 250 Projekty konstrukcyjne 12", {});
    return { polish, english: { ...detectedData } };
  });
  expect(result.polish).toMatchObject({
    InfantryAttack: 362.2, InfantryDefense: 101.1, InfantryHealth: 102.2, InfantryLethality: 103.3,
    CavalryAttack: 104.4, CavalryDefense: 105.5, CavalryHealth: 106.6, CavalryLethality: 107.7,
    ArcherAttack: 108.8, ArcherDefense: 109.9, ArcherHealth: 110.1, ArcherLethality: 111.2,
    TeamAttack: 112.3, TeamDefense: 113.4, TeamLethality: 114.5,
    HealingSpeed: 115.6, TrainingSpeed: 116.7, TrainingCapacity: 12000, MarchSpeed: 118.9
  });
  expect(result.english).toMatchObject({
    TeamDefense: 24.5, TeamLethality: 25.6, TrainingCapacity: 1200, MarchSpeed: 26.7,
    ArcherAttack: 33.3, inventoryPolish: 1500, inventoryAlloy: 250, inventoryDesignPlans: 12
  });
  expect(result.english.cDesigns).toBeUndefined();
});

test("OCR follows the selected interface language and accepts a manual model override", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  const scannerOptions = page.locator(".scanner-options");
  if (!(await scannerOptions.getAttribute("open"))) await scannerOptions.locator("summary").click();
  await expect(page.locator("#ocrLanguage option")).toHaveCount(14);
  await page.selectOption("#langSelect", "de");
  await expect.poll(() => page.locator("html").getAttribute("lang")).toBe("de");
  await expect(page.locator("#ocrLanguage")).toHaveValue("deu");
  const germanStat = await page.evaluate(() => {
    detectedData = {};
    detectedStats = {};
    parseKingshotScreenshot("Infanterie-Angriff 362,2%", {});
    return detectedData.InfantryAttack;
  });
  expect(germanStat).toBe(362.2);
  await page.selectOption("#ocrLanguage", "fra");
  await page.selectOption("#langSelect", "pl");
  await expect.poll(() => page.locator("html").getAttribute("lang")).toBe("pl");
  await expect(page.locator("#ocrLanguage")).toHaveValue("fra");
});

test("OCR only applies standalone suffixes to training capacity", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  const values = await page.evaluate(() => [
    "Maximum Training Capacity 1,200 March Speed 26.7%",
    "Maximum Training Capacity 1,200 marksman attack 33%",
    "Maximum Training Capacity 1,200K March Speed 26.7%",
    "Maximum Training Capacity 1,200 M March Speed 26.7%",
    "Maximum Training Capacity 1,200B March Speed 26.7%"
  ].map(text => {
    detectedData = {};
    detectedStats = {};
    parseKingshotScreenshot(text, {});
    return detectedData.TrainingCapacity;
  }));
  expect(values).toEqual([1200, 1200, 1200000, 1200000000, 1200000000000]);
});

test("OCR recognizes Latin-script combat labels and preserves mixed numeric formats", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  const result = await page.evaluate(() => {
    detectedData = {};
    detectedStats = {};
    [
      "Infanterie Angriff 362,2%",
      "Attaque Infanterie 363.3%",
      "Caballería Ataque 364,4%",
      "Defesa Cavalaria 365.5%",
      "Salute Fanteria 366,6%",
      "Piyade Sağlık 367.7%",
      "Serangan Kavaleri 368,8%"
    ].forEach(line => parseKingshotScreenshot(line, {}));
    return {
      stats: { ...detectedData },
      tokens: extractOcrNumericTokens("362,2% 1.25K 2,5M ３,５B ٣٦٢,٢%")
        .map(token => ({ raw: token.raw, value: token.value, percent: token.percent })),
      nonLatinFallback: (() => {
        const item = {};
        parseKingshotScreenshot("전투력 ٣٦٢,٢%", item);
        return { shown: item.showNumericTokens, value: item.numericTokens[0]?.value };
      })(),
      unlabelledFallback: (() => {
        const item = {};
        parseKingshotScreenshot("Unknown screen value 42", item);
        return item.showNumericTokens;
      })()
    };
  });
  expect(result.stats).toMatchObject({
    InfantryAttack: 363.3,
    CavalryAttack: 368.8,
    CavalryDefense: 365.5,
    InfantryHealth: 367.7
  });
  expect(result.tokens.map(token => token.value)).toEqual([362.2, 1250, 2500000, 3500000000, 362.2]);
  expect(result.tokens[0].percent).toBe(true);
  expect(result.nonLatinFallback).toEqual({ shown: true, value: 362.2 });
  expect(result.unlabelledFallback).toBe(true);
});

test("unlabelled screenshot number chips assign values without bypassing review", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(() => {
    detectedData = {};
    detectedStats = {};
    scannerHasDraft = false;
    scanQueue = [{
      name: "combat.png",
      url: "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=",
      showNumericTokens: true,
      numericTokens: extractOcrNumericTokens("전투력 ٣٦٢,٢%")
    }];
    renderScanGallery();
  });
  await page.locator("#scanGallery .scan-fallback-values select").selectOption("InfantryAttack");
  await page.locator("#scanGallery .scan-value-chip").click();
  expect(await page.evaluate(() => detectedData.InfantryAttack)).toBe(362.2);
  expect(await page.evaluate(() => scannerHasDraft)).toBe(true);
  await expect(page.locator("#scanSummaryBox")).toBeVisible();
  await expect(page.locator("#scanGallery .scan-value-chip")).toBeDisabled();
});

test("OCR preprocessing bounds tall portrait screenshots", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  const size = await page.evaluate(async () => {
    const original = loadImageFromBlob;
    const image = document.createElement("canvas");
    image.width = 100;
    image.height = 2400;
    loadImageFromBlob = async () => image;
    try {
      const result = await preprocessImageForOCR({});
      return [result.width, result.height];
    } finally {
      loadImageFromBlob = original;
    }
  });
  expect(size).toEqual([50, 1200]);
});

test("scanner keeps secondary coverage and action modules collapsed by default", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  for (const selector of ["#scanCoverageTitle", "#tacticalSquadTitle", "#backpackAllocatorTitle", "#scanRadarTitle", "#combatReadinessTitle"]) {
    await expect(page.locator(selector)).toBeVisible();
    await expect(page.locator(selector).locator("xpath=..")).toHaveJSProperty("open", false);
  }
  await page.locator("#backpackAllocatorTitle").click();
  await expect(page.locator("#backpackAllocator")).toHaveJSProperty("open", true);
  const guide = page.locator(".scanner-quick-guide");
  await expect(guide).toHaveJSProperty("open", false);
  await guide.locator(":scope > summary").click();
  await expect(guide.locator(".scanner-guide-frames > details")).toHaveCount(3);
  await expect(guide.locator(".scanner-guide-frames svg")).toHaveCount(3);
  await guide.locator(".scanner-guide-frames > details").first().locator("summary").click();
  await expect(guide).toContainText("Combat Stats");
  await expect(guide).toContainText("Backpack");
  await expect(page.locator("#primaryBattleCopy")).toBeDisabled();
  await expect(page.locator("#primaryBattleDiscord")).toBeDisabled();
  await expect(page.locator("#primaryBattleDiscord")).toBeHidden();
});

test("scanner footer and reserved regions remain usable at mobile and desktop widths", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium");
  await prepareAndLogin(page, { freshProfile: true });
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const footer = page.locator(".scanner-thumb-actions");
    for (const selector of ["#scanThumbUpload", "#scanApplyVerified", "[data-i18n='commanderPng']"]) {
      const control = footer.locator(selector);
      await expect(control).toBeVisible();
      const box = await control.boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await expect(page.locator("#dropZone")).toBeVisible();
    const safeCrop = page.locator("#ocrSafeCrop");
    await expect(safeCrop).toBeVisible();
    await expect(safeCrop.locator("xpath=ancestor::details")).toHaveCount(0);
    await expect(safeCrop).toBeChecked();
    const cropBox = await safeCrop.boundingBox();
    expect(cropBox.width).toBeGreaterThanOrEqual(44);
    expect(cropBox.height).toBeGreaterThanOrEqual(44);
    await safeCrop.click({ position: { x: 2, y: 2 } });
    await expect(safeCrop).not.toBeChecked();
    await safeCrop.check();
    await page.evaluate(() => {
      window.__cropRescanOriginal = runMultiOCR;
      window.__cropQueueOriginal = scanQueue;
      window.__cropRescanCalls = 0;
      scanQueue = [{}];
      runMultiOCR = async () => { window.__cropRescanCalls++; };
    });
    try {
      await safeCrop.uncheck();
      await expect.poll(() => page.evaluate(() => window.__cropRescanCalls)).toBe(1);
      await safeCrop.check();
      await expect.poll(() => page.evaluate(() => window.__cropRescanCalls)).toBe(2);
    } finally {
      await page.evaluate(() => {
        runMultiOCR = window.__cropRescanOriginal;
        scanQueue = window.__cropQueueOriginal;
        delete window.__cropRescanOriginal;
        delete window.__cropQueueOriginal;
        delete window.__cropRescanCalls;
      });
    }
    await expect(page.locator("#scanHeroRoster")).toBeVisible();
    await expect(page.locator("#scanHeroRoster").locator("xpath=ancestor::details")).toHaveCount(0);
    for (const [selector, minimum] of [["#scanGallery", 160], ["#tacticalReadiness", 96],
      ["#unifiedBriefing", 360], ["#unifiedMiniBriefing", 360]]) {
      expect(await page.locator(selector).evaluate(node => parseFloat(getComputedStyle(node).minHeight))).toBeGreaterThanOrEqual(minimum);
    }
    await assertNoHorizontalOverflow(page, `scanner footer ${viewport.name}`);
  }
});

test("roster edits immediately update draft squad and what-if without saving unverified data", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  const roster = page.locator("#scanHeroRoster");
  await expect(roster).toBeVisible();
  await expect(roster.locator("xpath=ancestor::details")).toHaveCount(0);
  await page.locator('[data-tactical-mode="solo"]').click();
  await page.locator("#scanHeroRoster").getByRole("button", { name: "Zoe", exact: true }).click();
  await page.locator("#roster-Zoe-stars").selectOption("2");
  await page.locator("#roster-Zoe-weapon").selectOption("0");
  await expect(page.locator("#tacticalSquadRecommendation")).toContainText("Zoe");
  await expect(page.locator("#tacticalSquadRecommendation")).toContainText("draft");
  await expect(page.locator("#tacticalWhatIfHero")).toHaveValue("Zoe");
  await expect(page.locator("#scanBottleneckRadar [data-radar-coverage='heroes']")).toContainText("1");
  expect(await page.evaluate(() => localStorage.getItem("doa_tactical_snapshot_v16a"))).toBeNull();
  await page.locator("#tacticalWhatIfRun").evaluate(button => button.click());
  await expect(page.locator("#tacticalWhatIfResult")).toContainText("Zoe: 2 → 3");
  await page.locator("#roster-Zoe-stars").selectOption("3");
  await expect(page.locator("#tacticalWhatIfResult")).toContainText("Zoe: 3 → 4");
  await page.locator("#scanHeroRoster").getByRole("button", { name: "Zoe", exact: true }).click();
  await expect(page.locator("#tacticalSquadRecommendation")).not.toContainText("Zoe");
  await expect(page.locator("#scanHeroRoster").getByRole("button", { name: "Saul", exact: true })).toBeVisible();
});

test("OCR initialization timeout leaves screenshots and manual entry available", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(() => {
    window.Tesseract = { createWorker: () => new Promise(resolve => {
      window.__finishOcrWorker = () => resolve({ terminate: () => { window.__staleWorkerTerminated = true; } });
    }) };
  });
  await page.setInputFiles("#multiImgInput", {
    name: "blocked.png", mimeType: "image/png", buffer: pngSampleBuffer()
  });
  await expect(page.locator("#ocrStatusText")).toContainText("Could not connect", { timeout: 10000 });
  await expect(page.locator("#scanGallery img")).toBeVisible();
  await expect(page.locator("#manualProfileEditor")).toBeVisible();
  await expect(page.locator("#ocrProgressWrap button")).toBeVisible();
  await page.evaluate(() => window.__finishOcrWorker());
  await expect.poll(() => page.evaluate(() => window.__staleWorkerTerminated)).toBe(true);
});

test("TITAN advisor shares role, saved scenarios and reference formation", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await expect(page.locator(".brand h1")).toHaveText("TITAN NEXUS");
  await expect(page.locator("#playerView")).toHaveValue("global");
  await page.selectOption("#mainPlaystyle", "garrison");
  await expect(page.locator("#miniPlaystyle")).toHaveValue("garrison");
  await expect(page.locator("#wargameProfile")).toHaveValue("garrison");
  expect(await page.evaluate(() => localStorage.getItem("titan_playstyle_v1"))).toBe("garrison");
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__appReady)).toBe(true);
  await expect(page.locator("#mainPlaystyle")).toHaveValue("garrison");

  await page.evaluate(() => openAdvisorCalculator("buildOut"));
  const card = page.locator("#buildOut").locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' card ')][1]");
  await card.locator("[data-calc-action='demo']").click();
  await card.locator("[data-calc-scenario-capture='A']").click();
  await card.locator("[data-calc-scenario-capture='B']").click();
  await page.evaluate(() => openTab("audit"));
  await page.locator("#titanScenarios summary").click();
  await page.selectOption("#titanScenarioCalculator", "buildOut");
  await expect(page.locator("#titanScenarioResults")).toContainText("A");
  await expect(page.locator("#titanScenarioResults")).toContainText("B");
  await expect(page.locator("#titanScenarioResults")).toContainText("DEMO");

  await page.locator("#titanTactics summary").click();
  await page.selectOption("#titanOpponent", "rally");
  await expect(page.locator("#titanTacticsResult")).toContainText("60/20/20");
  const capacity = await page.locator("#mCap").inputValue();
  await page.locator("#titanApplyFormation").click();
  await expect(page.locator("#mMode")).toHaveValue("def");
  await expect(page.locator("#mCap")).toHaveValue(capacity);
  await page.evaluate(() => resetPlayerState());
  expect(await page.evaluate(() => localStorage.getItem("titan_playstyle_v1"))).toBeNull();
  await expect(page.locator("#mainPlaystyle")).toHaveValue("f2p");
});

test("calculator favorites and recent results survive reload and navigate without restoring fields", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(() => openAdvisorCalculator("tgOut"));
  const card = page.locator("#tgOut").locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' card ')][1]");
  const favorite = card.locator("[data-favorite-toggle='tgOut']");
  await favorite.click();
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#calculatorFavorites [data-favorite-link='tgOut']")).toBeVisible();
  for (let index = 0; index < 11; index++) {
    await card.locator("[data-calc-action='demo']").click();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("doa_calc_history_v1") || "[]").length)).toBe(Math.min(index + 1, 10));
  }
  const entries = await page.evaluate(() => JSON.parse(localStorage.getItem("doa_calc_history_v1")));
  expect(entries).toHaveLength(10);
  expect(entries.every(entry => entry.id === "tgOut" && entry.demo && entry.result && typeof entry.time === "number")).toBe(true);
  expect(entries.every(entry => entry.inputs.tgCur && Object.values(entry.outputs).every(Number.isFinite) && !("html" in entry))).toBe(true);
  const englishTitle = await page.locator("#calculatorFavorites [data-favorite-link='tgOut']").textContent();
  await page.selectOption("#langSelect", "pl");
  await expect(page.locator("#calculatorFavorites [data-favorite-link='tgOut']")).not.toHaveText(englishTitle);
  await expect(page.locator("#calculatorFavorites [data-favorite-link='tgOut']")).toHaveText(await card.locator("h2").innerText());
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__appReady)).toBe(true);
  await expect(page.locator("#calculatorFavorites [data-favorite-link='tgOut']")).toBeVisible();
  await page.locator("#calculatorHistorySection > summary").click();
  await expect(page.locator("#calculatorHistory [data-history-link='tgOut']")).toHaveCount(10);
  await page.locator("#tgOwned").evaluate(input => { input.value = "42"; });
  await page.locator("#calculatorHistory [data-history-link='tgOut']").first().click();
  await expect(card).toBeVisible();
  await expect(page.locator("#tgOwned")).toHaveValue("42");
  await page.evaluate(() => resetPlayerState());
  await expect(page.locator("#calculatorFavoritesSection")).toBeHidden();
  await expect(page.locator("#calculatorHistory [data-history-link]")).toHaveCount(0);
});

test("player formation examples set march and battle ratios in one tap", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(() => openAdvisorCalculator("marchOut"));
  const march = page.locator("#mMode").locator("..").locator(".formation-presets");
  for (const [name, values] of [["bear", ["50", "20", "30"]], ["rally", ["60", "20", "20"]], ["garrison", ["50", "30", "20"]], ["f2p", ["50", "20", "30"]]]) {
    await march.locator(`[data-formation-preset='${name}']`).click();
    await expect(page.locator("#mMode")).toHaveValue("custom");
    for (const [index, id] of ["custInf", "custCav", "custArc"].entries()) {
      await expect(page.locator(`#${id}`)).toHaveValue(values[index]);
    }
    await expect(page.locator("#marchOut")).not.toContainText(/NaN|Infinity|undefined/);
  }
  for (const id of ["simAttForm", "simDefForm"]) {
    await page.locator(`#${id}`).evaluate(select => {
      for (let parent = select.parentElement; parent; parent = parent.parentElement) {
        if (parent.tagName === "DETAILS") parent.open = true;
      }
    });
    const group = page.locator(`#${id}`).locator("..").locator(".formation-presets");
    await group.locator("[data-formation-preset='garrison']").click();
    await expect(page.locator(`#${id}`)).toHaveValue("50,30,20");
  }
  await expect(page.locator("#mMode").locator("..").locator("[data-i18n='calcPresetGuide']")).toContainText("not verified");
});

test("advisor event guide opens existing calculators", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  const targets = ["bearOut", "kvkOut", "simOut", "kvkOut", "kvkOut"];
  for (let index = 0; index < targets.length; index++) {
    await page.locator("#advisorToggle").click();
    const guide = page.locator("#advisorEventSchedule");
    if (!await guide.evaluate(node => node.open)) await guide.locator("summary").click();
    await guide.locator("[data-advisor-event-target]").nth(index).click();
    await expect(page.locator(`#${targets[index]}`).locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' card ')][1]")).toBeVisible();
    if (targets[index] === "kvkOut") {
      await expect(page.locator("#kMode")).toHaveValue(index === 3 ? "mobilization" : "kvk");
    }
    await expect(page.locator("#miniAndrzej")).toBeHidden();
  }
});

test("V13 advisor shares empty, demo, and live profile state between main and mini views", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium");
  await prepareAndLogin(page, { freshProfile: true });
  const main = page.locator("#unifiedBriefing");
  const mini = page.locator("#unifiedMiniBriefing");
  const profileKey = "doa_nexus_player_state_v2";
  const emptyState = await page.evaluate(() => localStorage.getItem("doa_nexus_player_state_v2"));

  await expect(main).toBeVisible();
  await page.locator("#advisorToggle").click();
  await expect(mini).toBeVisible();
  await expect(page.locator("#unifiedMiniShare")).toBeVisible();
  await expect(page.locator("#unifiedMiniPng")).toBeVisible();
  const noData = await page.evaluate(() => t("unifiedAdvisorNeedHistory"));
  await expect(main).toContainText(noData);
  await expect(mini).toContainText(noData);
  await expect(main.locator("[data-advisor-mode='empty']")).toBeVisible();
  await expect(mini.locator("[data-advisor-mode='empty']")).toBeVisible();

  await page.locator("#unifiedDemo").click();
  const demoPrefix = await page.evaluate(() => t("unifiedAdvisorT11Demo").split("{")[0].trim());
  await expect(main).toContainText(demoPrefix);
  await expect(mini).toContainText(demoPrefix);
  await expect(main.locator("[data-advisor-mode='demo']")).toBeVisible();
  await expect(mini.locator("[data-advisor-mode='demo']")).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), profileKey)).toBe(emptyState);
  await page.locator("#unifiedDemo").click();
  await page.locator("#unifiedEnterData").click();
  await expect(page.locator("#manualProfileEditor")).toBeVisible();

  await page.locator("#audNick").fill('<img src=x onerror="window.__advisorInjected=true">');
  await page.locator("#audPower").fill("125.5");
  await expect.poll(() => page.evaluate(key => {
    const state = JSON.parse(localStorage.getItem(key) || "{}");
    return state.profileMode;
  }, profileKey)).toBe("user");
  const savedProfile = await page.evaluate(() => t("profileModeUser"));
  await expect(main).toContainText(savedProfile);
  await expect(mini).toContainText(savedProfile);
  await expect(main.locator("img, script")).toHaveCount(0);
  await expect(mini.locator("img, script")).toHaveCount(0);
  expect(await page.evaluate(() => window.__advisorInjected)).toBeUndefined();

  await page.selectOption("#langSelect", "pl");
  await expect(page.locator("html")).toHaveAttribute("lang", "pl");
  const polishSavedProfile = await page.evaluate(() => t("profileModeUser"));
  await expect(main).toContainText(polishSavedProfile);
  await expect(mini).toContainText(polishSavedProfile);

  await page.evaluate(() => resetPlayerState());
  await expect.poll(() => page.locator("#auditLoadDemo").isVisible()).toBe(true);
  await page.locator("#auditLoadDemo").click();
  const demoProfile = await page.evaluate(() => t("calcDemoNotice"));
  await expect(main).toContainText(demoProfile);
  await expect(mini).toContainText(demoProfile);
  await expect(main.locator("[data-advisor-mode='demo']")).toBeVisible();
  await expect(mini.locator("[data-advisor-mode='demo']")).toBeVisible();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).profileMode, profileKey)).toBe("demo");

  await page.evaluate(() => {
    localStorage.setItem("doa_calc_favorites_v1", JSON.stringify(["<img src=x onerror=alert(1)>", "tgOut"]));
    localStorage.setItem("doa_calc_history_v1", JSON.stringify([{
      id: "kvkOut",
      result: '<script>window.__advisorHistoryInjected=true</script>',
      time: Date.now(),
      demo: false,
      inputs: { kMode: "kvk" },
      outputs: { points: 1 }
    }]));
    window.dispatchEvent(new StorageEvent("storage", { key: "doa_calc_history_v1" }));
  });
  await expect(main.locator("[data-unified-calculator='tgOut']")).toBeVisible();
  const historyContext = await page.evaluate(() => window.UnifiedAdvisor.getSnapshot().liveHistory[0]);
  expect(historyContext.inputs).toEqual({ kMode: "kvk" });
  expect(historyContext.outputs).toEqual({ points: 1 });
  expect(historyContext.structured).toBe(true);
  await expect(main.locator("img, script")).toHaveCount(0);
  await expect(main).not.toContainText("<script>");
  expect(await page.evaluate(() => window.__advisorHistoryInjected)).toBeUndefined();
});

test("advisor context follows calculators, shares overrides, and compares verified combat stats", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium");
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(() => {
    localStorage.setItem("doa_tactical_snapshot_v16a", JSON.stringify({
      version: 1, verified: true, demo: false, fields: {
        InfantryAttack: 100, CavalryAttack: 75, InfantryDefense: 50, ArcherDefense: 999
      }, heroes: []
    }));
    window.UnifiedAdvisor.refresh();
  });
  const main = page.locator("#unifiedBriefing");
  const mini = page.locator("#unifiedMiniBriefing");
  await expect(main.locator(".context-advisor h3")).toHaveText("Andrzej 9.0");
  await expect(mini.locator(".context-advisor h3")).toHaveText("Andrzej 9.0");
  await expect(main.locator(".context-advisor [data-unified-observation]")).toContainText("Infantry Defense");
  await expect(main.locator("[data-unified-observation]")).toContainText("Archer Defense");
  await expect(main.locator("[data-unified-observation]")).not.toContainText("Cavalry Attack");
  await page.locator("#advisorToggle").click();
  await page.evaluate(() => window.UnifiedAdvisor.navigateToCalculator("bearOut"));
  await expect(mini.locator("[data-unified-priority]")).toHaveAttribute("data-unified-priority", "bear");
  await expect(mini.locator("[data-unified-priority]")).toContainText(await page.evaluate(() => t("unifiedPriorityBear")));
  await mini.locator("[data-unified-context]").selectOption("garrison");
  await expect(main.locator("[data-unified-priority]")).toHaveAttribute("data-unified-priority", "garrison");
  await expect(main.locator("[data-unified-priority]")).toContainText(await page.evaluate(() => t("unifiedPriorityGarrison")));
  await page.evaluate(() => window.UnifiedAdvisor.navigateToCalculator("raidSyncOut"));
  await expect(mini.locator("[data-unified-priority]")).toHaveAttribute("data-unified-priority", "garrison");
  await mini.locator("[data-unified-context]").selectOption("auto");
  await expect(main.locator("[data-unified-priority]")).toHaveAttribute("data-unified-priority", "rally");
  await expect(main.locator("[data-unified-priority]")).toContainText(await page.evaluate(() => t("unifiedPriorityRally")));
  await page.evaluate(() => {
    const snapshot = window.readTacticalSnapshot();
    window.UnifiedAdvisor.compareSnapshot(snapshot, {
      ...snapshot, fields: { ...snapshot.fields, InfantryAttack: 110, CavalryAttack: 80 }
    });
  });
  await expect(mini.locator("[data-unified-delta]")).toContainText("2");
  await expect(mini.locator("[data-unified-delta]")).toContainText("Infantry Attack: 100% → 110%");
  expect((await mini.locator("[data-unified-delta]").innerText()).match(/→/g)).toHaveLength(1);
  await page.evaluate(() => {
    const snapshot = window.readTacticalSnapshot();
    window.UnifiedAdvisor.compareSnapshot(snapshot, snapshot);
  });
  await expect(mini.locator("[data-unified-delta]")).toHaveText(await page.evaluate(() => t("unifiedContextDeltaUnchanged")));
  await page.evaluate(() => {
    const snapshot = { version: 1, verified: true, demo: false, fields: {}, heroes: [] };
    window.UnifiedAdvisor.compareSnapshot(snapshot, snapshot);
  });
  await expect(mini.locator("[data-unified-delta]")).toHaveText(await page.evaluate(() => t("unifiedContextDeltaMissing")));
  await page.evaluate(() => {
    const snapshot = window.readTacticalSnapshot();
    window.UnifiedAdvisor.compareSnapshot(snapshot, { ...snapshot, demo: true });
  });
  await expect(mini.locator("[data-unified-delta]")).toHaveCount(0);
});

test("V13-B advisor identifies saved resource gaps and shares a localized report as text and PNG", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium");
  await prepareAndLogin(page, { freshProfile: true });
  const main = page.locator("#unifiedBriefing");
  await expect(main.locator("[data-advisor-mode='empty']")).toBeVisible();
  await expect(page.locator("#unifiedEnterData")).toBeVisible();
  await expect(page.locator("#unifiedDemo")).toBeVisible();

  await page.evaluate(() => {
    localStorage.setItem("doa_nexus_player_state_v2", JSON.stringify({
      profileMode: "user",
      fields: { audPower: { value: "5000000" } }
    }));
    localStorage.setItem("doa_calc_history_v1", JSON.stringify([{
      id: "widgetOut",
      time: Date.now(),
      demo: false,
      inputs: { widgetCurrent: "2", widgetTarget: "4" },
      outputs: { needed: 25, missing: 9, kvkPts: 200000 }
    }]));
    window.dispatchEvent(new StorageEvent("storage", { key: "doa_calc_history_v1" }));
  });
  await expect(main.locator("[data-advisor-mode='real']")).toBeVisible();
  await expect(main.locator(".unified-advisor-verdict")).toContainText("9");
  await expect(main.locator("[data-unified-best-action]")).toBeVisible();
  await expect(main.locator("ol li")).toHaveCount(3);
  for (const id of ["widgetOut", "bagOut", "kvkOut"]) {
    await expect(main.locator(`a[data-unified-calculator='${id}']`).first()).toBeVisible();
  }
  await expect(page.locator("#unifiedShare")).toBeVisible();
  await expect(page.locator("#unifiedPng")).toBeVisible();

  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async text => { window.__unifiedReport = text; }
    } });
  });
  await page.locator("#unifiedShare").click();
  await expect.poll(() => page.evaluate(() => window.__unifiedReport)).toContain("Wargame Brain 5.0");
  await expect.poll(() => page.evaluate(() => window.__unifiedReport)).toContain("https://");
  await page.selectOption("#langSelect", "pl");
  await expect(main.locator("[data-advisor-mode='real']")).toBeVisible();
  await page.locator("#advisorToggle").click();
  await expect(page.locator("#unifiedMiniBriefing [data-advisor-mode='real']")).toBeVisible();
  await page.locator("#unifiedMiniShare").click();
  const polishBottleneck = await page.evaluate(() => t("unifiedAdvisorBottleneck").split("{")[0]);
  await expect.poll(() => page.evaluate(() => window.__unifiedReport)).toContain(polishBottleneck);
  const png = page.waitForEvent("download");
  await page.locator("#unifiedMiniPng").click();
  const download = await png;
  expect(download.suggestedFilename()).toBe("titan-nexus-ai-tactical-briefing.png");
  const pngBytes = fs.readFileSync(await download.path());
  expect(pngBytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");

  await page.evaluate(() => {
    localStorage.setItem("doa_calc_history_v1", JSON.stringify([{
      id: "kvkOut", time: Date.now(), demo: false, result: "Older display-only result"
    }]));
    window.dispatchEvent(new StorageEvent("storage", { key: "doa_calc_history_v1" }));
  });
  const needHistory = await page.evaluate(() => t("unifiedAdvisorNeedHistory"));
  await expect(page.locator("#unifiedBriefing .unified-advisor-verdict")).toContainText(needHistory);
  await page.locator("#unifiedMiniShare").click();
  await expect.poll(() => page.evaluate(() => window.__unifiedReport)).toContain(needHistory);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("#miniAdvisorTools")).toBeVisible();
  expect(await page.locator("#miniAdvisorTools").evaluate(details => details.open)).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("V13 manual event selection requires a phase, routes to existing tools, and stays localized", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium");
  await prepareAndLogin(page, { freshProfile: true });
  await page.locator("#advisorToggle").click();
  const event = page.locator("[data-unified-event]");
  const choice = event.locator("[data-unified-event-choice]");
  const phase = event.locator("[data-unified-event-phase]");
  const hint = event.locator("[data-unified-event-hint]");
  const open = event.locator("[data-unified-event-open]");
  await expect(event).toBeVisible();
  await expect(event.locator("[data-unified-event-clock]")).toHaveAttribute("datetime", /\d{4}-\d\d-\d\dT/);

  const routes = [
    { value: "bear", phase: "other", target: "bearOut", tab: "tactics", hint: "bearSimHint" },
    { value: "kvk", phase: "other", target: "kvkOut", tab: "events", mode: "kvk", hint: "pointsModeHint" },
    { value: "castle", phase: "other", target: "simOut", tab: "tactics", hint: "marchCompositionHint" },
    { value: "hog", phase: "day1", target: "buildOut", tab: "tactics", hint: "buildResearchHint" },
    { value: "hog", phase: "day2", target: "shardOut", tab: "events", hint: "shardCalcHint" },
    { value: "hog", phase: "day3", target: "petOut", tab: "events", hint: "kvkChecklistRules" },
    { value: "hog", phase: "day4", target: "troopOut", tab: "tactics", hint: "kvkChecklistRules" },
    { value: "hog", phase: "day5", target: "ggOut", tab: "optimizer", hint: "kvkChecklistRules" },
    { value: "hog", phase: "other", target: "kvkOut", tab: "events", mode: "kvk", hint: "pointsModeHint" },
    { value: "mobilization", phase: "other", target: "kvkOut", tab: "events", mode: "mobilization", hint: "pointsModeHint" }
  ];
  for (const route of routes) {
    if (!await event.isVisible()) await page.locator("#advisorToggle").click();
    await choice.selectOption(route.value);
    await expect(phase).toBeEnabled();
    await expect(phase).toHaveValue("");
    await expect(open).toBeDisabled();
    await phase.selectOption(route.phase);
    await expect(open).toBeEnabled();
    await expect(hint).toHaveText(await page.evaluate(key => t(key), route.hint));
    await open.click();
    await expect(page.locator(`.sec[data-tab='${route.tab}']`)).toBeVisible();
    await expect(page.locator(`#${route.target}`).locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' card ')][1]")).toBeVisible();
    if (route.mode) await expect(page.locator("#kMode")).toHaveValue(route.mode);
  }

  if (!await event.isVisible()) await page.locator("#advisorToggle").click();
  await choice.selectOption("hog");
  await phase.selectOption("day1");
  await page.selectOption("#langSelect", "pl");
  await expect(page.locator("html")).toHaveAttribute("lang", "pl");
  await expect(phase).toHaveValue("day1");
  await expect(open).toHaveText(await page.evaluate(() => t("advisorProOpenEvents")));
  await expect(hint).toHaveText(await page.evaluate(() => t("buildResearchHint")));
  await open.click();
  await expect(page.locator("#buildOut").locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' card ')][1]")).toBeVisible();

  await expect(phase.locator("option")).toHaveCount(7);
  await expect(page.locator("#appScreen img")).toHaveCount(0);
  const savedState = await page.evaluate(() => localStorage.getItem("doa_nexus_player_state_v2") || "");
  expect(savedState).not.toContain("day1");
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__appReady)).toBe(true);
  await page.locator("#advisorToggle").click();
  await expect(choice).toHaveValue("");
  await expect(phase).toHaveValue("");
  await expect(open).toBeDisabled();
});

test("public player view and quick search stay available without login", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("doa_onboarding_complete_v1", "1"));
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => window.__appReady)).toBe(true);
  await expect(page.locator("#appScreen")).toBeVisible();
  await expect(page.locator("#passInput")).toHaveCount(0);
  await expect(page.locator("#playerView")).toHaveValue("global");
  for (const id of ["doaReportTemplates", "doaMemberCard", "doaProgressCard"]) {
    await expect(page.locator(`#${id}`)).toBeHidden();
  }
  await expect(page.locator("#downloadCommanderCard")).toBeAttached();

  await page.locator("#quickSearchOpen").click();
  await expect(page.locator("#quickSearchDialog")).toBeVisible();
  await expect(page.locator("#quickSearchResults button")).toHaveCount(30);
  await expect(page.locator("#quickSearchResults [data-search-calculator]")).toHaveCount(21);
  for (const query of ["tg", "svs", "kvk", "rally", "garrison", "bear", "vip", "VIP777"]) {
    await page.locator("#quickSearchInput").fill(query);
    expect(await page.locator("#quickSearchResults button").count(), query).toBeGreaterThan(0);
  }
  await page.locator("#quickSearchInput").fill("<img src=x>");
  await expect(page.locator("#quickSearchResults")).toHaveText("No results found.");
  await expect(page.locator("#quickSearchResults img")).toHaveCount(0);
  await page.locator("#quickSearchInput").fill("VIP777");
  await page.locator("#quickSearchResults button").first().click();
  await expect(page.locator(".gift-codes-drawer")).toHaveAttribute("open", "");
  await expect(page.locator(".gift-codes-drawer")).toBeFocused();
  await page.keyboard.press("Control+k");
  await expect(page.locator("#quickSearchDialog")).toBeVisible();
  await page.locator("#quickSearchInput").fill("truegold");
  await page.locator("#quickSearchResults button").first().click();
  await expect(page.locator(".sec[data-tab='events']")).toBeVisible();

  await page.selectOption("#playerView", "doa");
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__appReady)).toBe(true);
  await expect(page.locator("#playerView")).toHaveValue("doa");
  await page.locator("#advisorToggle").click();
  await page.locator("#advisorPro > summary").click();
  await expect(page.locator("#doaReportTemplates")).toBeVisible();
  await expect(page.locator("#doaMemberCard")).toBeVisible();
  await expect(page.locator("#doaProgressCard")).toBeVisible();
  await page.locator("#advisorToggle").click();
  await page.selectOption("#playerView", "global");
  await page.locator("#advisorToggle").click();
  for (const id of ["doaReportTemplates", "doaMemberCard", "doaProgressCard"]) {
    await expect(page.locator(`#${id}`)).toBeHidden();
  }
});

test("quick search opens every existing calculator", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium");
  test.setTimeout(90000);
  await page.addInitScript(() => localStorage.setItem("doa_onboarding_complete_v1", "1"));
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => window.__appReady)).toBe(true);
  await page.locator("#quickSearchOpen").click();
  const ids = await page.locator("[data-search-calculator]").evaluateAll(buttons =>
    buttons.map(button => button.dataset.searchCalculator));
  expect(new Set(ids).size).toBe(21);
  for (const id of ids) {
    await page.locator(`[data-search-calculator="${id}"]`).click();
    await expect(page.locator(`#${id}`).locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' card ')][1]")).toBeVisible();
    await page.locator("#quickSearchOpen").click();
  }
});

function pngSampleBuffer(seed = 0) {
  const crc32 = data => {
    let crc = 0xffffffff;
    for (const byte of data) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const name = Buffer.from(type);
    const output = Buffer.alloc(data.length + 12);
    output.writeUInt32BE(data.length, 0);
    name.copy(output, 4);
    data.copy(output, 8);
    output.writeUInt32BE(crc32(Buffer.concat([name, data])), data.length + 8);
    return output;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 6;
  const rgba = [seed & 255, (seed * 37) & 255, (seed * 71) & 255, 255];
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(Buffer.from([0, ...rgba]))),
    chunk("IEND", Buffer.alloc(0))
  ]);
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

async function ensureDetailsOpen(details) {
  if (!await details.evaluate(element => element.open)) {
    await details.locator(":scope > summary").click();
  }
  await expect(details).toHaveAttribute("open", "");
}

function detailsForInput(page, inputId) {
  return page.locator(`#${inputId}`).locator("xpath=ancestor::details[1]");
}

function calculatorCard(page, outputId) {
  return page.locator(`#${outputId}`).locator(
    "xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' card ')]"
  );
}

function calculatorAdvancedDetails(page, outputId) {
  return calculatorCard(page, outputId).locator("details.ux-advanced");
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
      if (/sharePlayerProfile|copyAuditReport|downloadCommanderCard|loadDemoProfile|openManualProfile|requestResetPlayerState|confirmResetPlayerState|savePlayerState|exportPlayerState|playerStateImportInput|document\.getElementById\('multiImgInput'\)/.test(onclick)) return;
      button.click();
    });
  }, scope);
}

async function walkTabsAndSubtabs(page, viewport) {
  const navSelector = ".tabs .tab";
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
  await page.selectOption("#langSelect", "en");
}

async function verifyStateControls(page) {
  await page.click(".tabs .tab[data-section='events']");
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

  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async value => { window.testTransferCode = value; } }
    });
  });
  await page.locator("#tab-events details").filter({ has: page.locator("[data-i18n='transferTitle']") }).locator("summary").click();
  await page.locator("[data-i18n='transferCopy']").click();
  await expect.poll(() => page.evaluate(() => window.testTransferCode)).toMatch(/^DN1:/);
  const transferCode = await page.evaluate(() => window.testTransferCode);
  await page.evaluate(() => { document.getElementById("audNick").value = "Changed"; });
  await page.locator("#playerTransferCode").fill(transferCode);
  await page.locator("[data-i18n='transferImport']").click();
  await expect(page.locator("#audNick")).toHaveValue("Imported_Warrior");
  await expect(page.locator("#playerTransferCode")).toHaveValue("");
  await page.click("#stateResetBtn");
  await expect(page.locator("#resetDialog")).toBeVisible();
  await page.click("#resetDialog [data-i18n='resetConfirmProceed']");
  await expect(page.locator("#audNick")).toHaveValue("");
  expect(await page.evaluate(() => localStorage.getItem("doa_nexus_player_state_v2"))).toBeNull();
}

async function verifyOcrFlow(page) {
  await page.evaluate(() => {
    let capture = 0;
    const charmLevels = Array.from({ length: 18 }, () => "Charm Level 4").join(" ");
    const texts = [
      "Power 80.5M VIP 9 Troop Tier T11 Troops 15,000 Wounded 1,500,000 Infantry Chest Lv 60 Gloves Lv 58 Helmet Lv 40 Boots Lv 40 Mastery 6; Jabel 5 stars Hero Gear Lv 40 Exclusive Weapon +3; Chenko 4 stars Hero Gear Lv 30 Exclusive Weapon +2; Amane 3 stars Hero Gear Lv 25 Exclusive Weapon +1; Chief Gear Slot 1 Gold",
      "Archer Helmet Lv 65 Boots Lv 65 Chest Lv 45 Gloves Lv 45 Mastery 7",
      charmLevels,
      "Moc 80.5M Poziom VIP 9 Poziom wojsk T11 Wojska 15,000 Ranni 1,500,000 Mithril 12 Zdrowie Piechoty 346.1% Zabójczość Piechoty 156 360 Obrona Kawalerii 478.8% Dostępne wysłanie oddziałów 4 Prędkość leczenia 120.5% Prędkość szkolenia 95% Atak drużyny 320%"
    ];
    window.Tesseract = {
      createWorker: async (language, _oem, options) => {
        window.__ocrLanguageUsed = language;
        return {
          recognize: async image => {
            options.logger({ status: "recognizing text", progress: 0.5 });
            window.__ocrProgressAtHalf = document.getElementById("ocrPctText").textContent;
            const context = image.getContext("2d");
            const pixel = context.getImageData(0, 0, 1, 1).data;
            window.__ocrCanvasCheck = {
              width: image.width,
              grayscale: pixel[0] === pixel[1] && pixel[1] === pixel[2]
            };
            const text = texts[capture++] || "";
            return {
              data: {
                text,
                confidence: 89,
                words: Array.from(text.matchAll(/\d[\d,.]*/g), match => ({
                  text: match[0],
                  confidence: 91
                }))
              }
            };
          },
          terminate: async () => {}
        };
      }
    };
  });
  const scannerOptions = page.locator(".scanner-options");
  if (!(await scannerOptions.getAttribute("open"))) await scannerOptions.locator("summary").click();
  await page.selectOption("#ocrLanguage", "pol");
  const healingSpeedBeforeOcr = await page.locator("#hSpeed").inputValue();
  const trainingSpeedBeforeOcr = await page.locator("#trSpeed").inputValue();
  await page.setInputFiles("#multiImgInput", [
    { name: "account-stats-gear.png", mimeType: "image/png", buffer: pngSampleBuffer(1) },
    { name: "account-archer-gear.png", mimeType: "image/png", buffer: pngSampleBuffer(2) },
    { name: "governor-charms.png", mimeType: "image/png", buffer: pngSampleBuffer(3) },
    { name: "account-polish.png", mimeType: "image/png", buffer: pngSampleBuffer(4) }
  ]);
  await expect(page.locator("#audPower")).toHaveValue("");
  await expect(page.locator("#scanSummaryBox")).toBeVisible();
  await expect(page.locator("#detected-audPower")).toHaveValue("80.5");
  await expect(page.locator("#detected-ch_cav_6")).toHaveCount(0);
  await expect(page.locator("#scanHero0name")).toHaveValue("Jabel");
  await expect(page.locator("#scanHero0stars")).toHaveValue("5");
  await expect(page.locator("#scanHero0weapon")).toHaveValue("3");
  await expect(page.locator("#scanHero1name")).toHaveValue("Chenko");
  await expect(page.locator("#scanHero1stars")).toHaveValue("4");
  await expect(page.locator("#scanHero2name")).toHaveValue("Amane");
  await expect(page.locator("#scanHero2stars")).toHaveValue("3");
  expect(await page.evaluate(() => localStorage.getItem("doa_tactical_snapshot_v16a"))).toBeNull();
  await expect(page.locator("#audVip")).toHaveValue("");
  await expect(page.locator("#detected-audVip")).toHaveValue("9");
  await expect(page.locator("#detected-audTier")).toHaveValue("T11");
  await expect(page.locator("#detected-chiefGearSlot1")).toHaveValue("gold");
  await expect(page.locator("#detected-trCount")).toHaveValue("15000");
  await expect(page.locator("#detected-wTotal")).toHaveValue("1500000");
  await expect(page.locator("#detected-budMit")).toHaveValue("12");
  await expect(page.locator("[data-confidence-for='audPower']")).toContainText("91%");
  for (const category of ["profile", "combat", "heroes", "chiefGear", "charms", "backpack"]) {
    await expect(page.locator(`#scanCoverageChecklist [data-scan-category='${category}']`))
      .toHaveClass(/is-present/);
  }
  await expect(page.locator("#scanBottleneckRadar [data-radar-pillar]")).toHaveCount(5);
  await page.locator("#detected-budMit").fill("15");
  await expect(page.locator("[data-confidence-for='budMit']")).toContainText("Corrected by you");
  await expect(page.locator("#backpackInventory")).toContainText("15");
  await expect(page.locator("#detected-infH")).toHaveValue("40");
  await expect(page.locator("#detected-arcC")).toHaveValue("45");
  await expect(page.locator("#infH")).toHaveValue("");
  await expect(page.locator("#hSpeed")).toHaveValue(healingSpeedBeforeOcr);
  await expect(page.locator("#trSpeed")).toHaveValue(trainingSpeedBeforeOcr);
  await expect(page.locator("#detected-hSpeed")).toHaveValue("120.5");
  await expect(page.locator("#detected-trSpeed")).toHaveValue("95");
  await expect(page.locator("#ocrStatsGrid")).toContainText("346.1%");
  await expect(page.locator("#ocrStatsGrid")).toContainText("156,360");
  await expect(page.locator("#ocrStatsGrid")).toContainText("478.8%");
  expect(await page.evaluate(() => window.__ocrLanguageUsed)).toBe("eng+pol");
  expect(await page.evaluate(() => window.__ocrCanvasCheck.width)).toBeLessThanOrEqual(1200);
  expect(await page.evaluate(() => window.__ocrCanvasCheck.grayscale)).toBe(true);
  expect(await page.evaluate(() => window.__ocrProgressAtHalf)).toMatch(/^4\/4 · \d+%$/);
  await page.locator("#scanApplyVerified").click();
  await expect(page.locator("#audPower")).toHaveValue("80.5");
  await expect(page.locator("#audVip")).toHaveValue("9");
  await expect(page.locator("#audTier")).toHaveValue("T11");
  await expect(page.locator("#chiefGearSlot1")).toHaveValue("gold");
  await expect(page.locator("#hSpeed")).toHaveValue("120.5");
  await expect(page.locator("#trSpeed")).toHaveValue("95");
  await expect(page.locator("#trCount")).toHaveValue("15000");
  await expect(page.locator("#wTotal")).toHaveValue("1500000");
  await expect(page.locator("#budMit")).toHaveValue("15");
  await expect(page.locator("#infH")).toHaveValue("40");
  await expect(page.locator("#arcC")).toHaveValue("45");
  await expect(page.locator("#ch_cav_6")).toHaveValue("");
  const snapshot = await page.evaluate(() => JSON.parse(localStorage.getItem("doa_tactical_snapshot_v16a")));
  expect(snapshot.verified).toBe(true);
  expect(snapshot.demo).toBe(false);
  expect(snapshot.fields.InfantryHealth).toBe(346.1);
  expect(snapshot.fields.CavalryDefense).toBe(478.8);
  expect(snapshot.fields.chiefGearSlot1).toBe("gold");
  expect(snapshot.heroes.map(hero => [hero.name, hero.stars, hero.gear, hero.weapon])).toEqual([
    ["Jabel", "5", "40", "3"], ["Chenko", "4", "30", "2"], ["Amane", "3", "25", "1"]
  ]);
  await page.click(".tabs .tab[data-section='tactics']");
  await page.selectOption("#mMode", "pvp");
  await page.click(".tabs .tab[data-section='audit']");
  await page.locator('[data-tactical-mode="garrison"]').click();
  await expect(page.locator("#tacticalReadiness")).toContainText("60/20/20");
  await expect(page.locator("#scanBottleneckRadar")).toContainText("Garrison / Rally");
  await expect(page.locator("#auditDashboard")).toBeHidden();
  await page.selectOption("#langSelect", "pl");
  await expect(page.locator("#ocrStatsGrid")).toContainText("Zdrowie piechoty");
  await page.selectOption("#langSelect", "en");
  await assertNoNaNOrUndefined(page, "po OCR");
}

test("scanner queue removes one screenshot and refreshes the missing-screen checklist", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(() => {
    let capture = 0;
    const texts = ["Power 80M VIP 8", "Backpack Mithril 12", "Backpack Mithril 12"];
    window.Tesseract = {
      createWorker: async () => ({
        recognize: async () => ({ data: { text: texts[capture++] || "" } }),
        terminate: async () => {}
      })
    };
  });
  await page.setInputFiles("#multiImgInput", [
    { name: "profile.png", mimeType: "image/png", buffer: pngSampleBuffer(1) },
    { name: "backpack.png", mimeType: "image/png", buffer: pngSampleBuffer(2) }
  ]);
  await expect(page.locator("#scanSummaryBox")).toBeVisible();
  const scan = page.getByRole("button", { name: await page.evaluate(() => t("scanRunOcrPrimary")), exact: true });
  await expect(scan).toBeEnabled();
  await scan.focus();
  await expect(scan).toBeFocused();
  await expect(page.locator("#scanCoverageChecklist [data-scan-category='profile']")).toHaveClass(/is-present/);
  await expect(page.locator("#scanCoverageChecklist [data-scan-category='backpack']")).toHaveClass(/is-present/);
  await expect(page.locator("#scanSmartHint")).toContainText(await page.evaluate(() => t("scanMockCombat")));
  const firstThumbnail = page.locator("#scanGallery .scan-thumb").first();
  await firstThumbnail.locator(".scan-thumb-preview").click();
  await expect(page.locator("#scanPreview")).toBeVisible();
  await expect(page.locator("#scanPreview img")).toHaveAttribute("alt", "profile.png");
  await page.keyboard.press("Escape");
  await expect(page.locator("#scanPreview")).toBeHidden();
  await firstThumbnail.locator(".scan-thumb-remove").click();
  await expect(page.locator("#scanGallery .scan-thumb")).toHaveCount(1);
  await expect(page.locator("#scanCoverageChecklist [data-scan-category='profile']")).toHaveClass(/is-missing/);
  await expect(page.locator("#scanCoverageChecklist [data-scan-category='backpack']")).toHaveClass(/is-present/);
  await expect(page.locator("#scanSmartHint")).toContainText(await page.evaluate(() => t("scanMockCombat")));
});

test("scanner ignores byte-identical screenshots and supports desktop goal hotkeys", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(() => {
    window.__duplicateOcrCount = 0;
    window.Tesseract = {
      createWorker: async () => ({
        recognize: async () => {
          window.__duplicateOcrCount++;
          return { data: { text: "Power 80M VIP 8" } };
        },
        terminate: async () => {}
      })
    };
  });
  const sameScreenshot = pngSampleBuffer(19);
  await page.setInputFiles("#multiImgInput", [
    { name: "capture.png", mimeType: "image/png", buffer: sameScreenshot },
    { name: "renamed-copy.png", mimeType: "image/png", buffer: sameScreenshot }
  ]);
  await expect(page.locator("#scanSummaryBox")).toBeVisible();
  await expect(page.locator("#scanGallery .scan-thumb")).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => window.__duplicateOcrCount)).toBe(1);
  await expect(page.locator("#toastRegion")).toContainText(await page.evaluate(() =>
    t("scanDuplicateIgnored").replace("{count}", "1")));
  const viewport = page.viewportSize();
  if (viewport.width >= 768) {
    for (const [key, mode] of [["1", "bear"], ["2", "solo"], ["3", "hybrid"], ["4", "arena"], ["5", "garrison"]]) {
      await page.keyboard.press(key);
      await expect(page.locator(`[data-tactical-mode='${mode}']`)).toHaveAttribute("aria-pressed", "true");
    }
    await page.locator("#scannerSnapshotVault").locator("summary").click();
    await page.locator("#scanVaultName").fill("");
    await page.locator("#scanVaultName").focus();
    await page.keyboard.press("2");
    await expect(page.locator("[data-tactical-mode='garrison']")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#scanVaultName")).toHaveValue("2");
  }
});

test("scanner goal hotkeys leave focused and synthetic editable keyboard events untouched", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await prepareAndLogin(page, { freshProfile: true });
  const result = await page.evaluate(() => {
    const goal = document.querySelector("[data-tactical-mode][aria-pressed='true']")?.dataset.tacticalMode;
    const controls = ["input", "input", "textarea", "select", "div"].map((tag, index) => {
      const control = document.createElement(tag);
      if (index === 0) control.type = "number";
      if (index === 1) control.type = "text";
      if (index === 3) control.appendChild(new Option("1", "1"));
      if (index === 4) {
        control.contentEditable = "plaintext-only";
        control.appendChild(document.createElement("span"));
      } else {
        control.value = "1";
      }
      document.body.appendChild(control);
      control.focus();
      const target = index === 4 ? control.firstElementChild : control;
      const direct = new KeyboardEvent("keydown", { key: "2", bubbles: true, cancelable: true, composed: true });
      target.dispatchEvent(direct);
      const documentEvent = new KeyboardEvent("keydown", { key: "3", bubbles: true, cancelable: true });
      document.dispatchEvent(documentEvent);
      const value = index === 4 ? control.textContent : control.value;
      control.remove();
      return { direct: direct.defaultPrevented, documentEvent: documentEvent.defaultPrevented, value };
    });
    return { controls, goal, currentGoal: document.querySelector("[data-tactical-mode][aria-pressed='true']")?.dataset.tacticalMode };
  });
  expect(result.controls).toEqual([
    { direct: false, documentEvent: false, value: "1" },
    { direct: false, documentEvent: false, value: "1" },
    { direct: false, documentEvent: false, value: "1" },
    { direct: false, documentEvent: false, value: "1" },
    { direct: false, documentEvent: false, value: "" }
  ]);
  expect(result.currentGoal).toBe(result.goal);
});

test("image paste anywhere routes the screenshot to the scanner", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(() => {
    window.Tesseract = {
      createWorker: async () => ({
        recognize: async () => ({ data: { text: "Power 80M VIP 8" } }),
        terminate: async () => {}
      })
    };
  });
  await page.evaluate(async base64 => {
    const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], "pasted.png", { type: "image/png" }));
    document.body.dispatchEvent(new ClipboardEvent("paste", {
      clipboardData: data,
      bubbles: true,
      cancelable: true
    }));
  }, pngSampleBuffer(23).toString("base64"));
  await expect(page.locator("#scanGallery .scan-thumb")).toHaveCount(1);
  await expect(page.locator(".sec[data-tab='audit']")).toBeVisible();
});

test("scanner snapshot vault saves verified profiles, loads review data, and compares progress", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(() => {
    localStorage.setItem("doa_tactical_snapshot_v16a", JSON.stringify({
      version: 1, verified: true, demo: false, savedAt: "", marchMode: "pvp",
      customFormation: null, goal: "solo",
      fields: { InfantryAttack: 100, InfantryDefense: 50, CavalryAttack: 80, CavalryDefense: 75,
        ArcherAttack: 50, ArcherDefense: 100 },
      heroes: [{ name: "Jabel", stars: "3", gear: "20", weapon: "1" }]
    }));
    window.refreshTacticalScanner();
  });
  const vault = page.locator("#scannerSnapshotVault");
  await vault.locator("summary").click();
  await expect(page.locator("#scanStatFocusList li")).toHaveCount(3);
  await expect(page.locator("#scanStatFocusList li").first()).toContainText("Archer Attack");
  await page.locator("#scanVaultName").fill("Main Build");
  const save = page.locator("#scanVaultSave");
  if (page.viewportSize().width <= 768) {
    await expect(page.locator(".scanner-thumb-zone")).toHaveCSS("position", "static");
    await expect(page.locator("#scanThumbUpload")).toHaveCSS("pointer-events", "auto");
    await expect.poll(() => page.locator(".container").evaluate(node =>
      parseFloat(getComputedStyle(node).paddingBottom))).toBeGreaterThanOrEqual(240);
  }
  const gallery = page.locator("#scanGallery");
  const scan = page.getByRole("button", { name: await page.evaluate(() => t("scanRunOcrPrimary")), exact: true });
  await expect(scan).toHaveAttribute("id", "scanRunOcrPrimary");
  await expect(scan).toBeVisible();
  await expect(scan).toHaveAccessibleName(await page.evaluate(() => t("scanRunOcrPrimary")));
  expect(await gallery.evaluate(node => node.nextElementSibling?.id)).toBe("scanRunOcrPrimary");
  const galleryBox = await gallery.boundingBox();
  const scanBox = await scan.boundingBox();
  expect(scanBox.y).toBeGreaterThanOrEqual(galleryBox.y + galleryBox.height);
  await save.scrollIntoViewIfNeeded();
  expect(await save.evaluate(node => {
    const rect = node.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return hit === node || node.contains(hit);
  })).toBe(true);
  await save.evaluate(node => {
    window.__vaultPointerEvents = [];
    for (const event of ["pointerdown", "pointerup", "click"]) {
      node.addEventListener(event, () => window.__vaultPointerEvents.push(event), { once: true });
    }
  });
  await save.click();
  expect(await page.evaluate(() => window.__vaultPointerEvents)).toEqual(["pointerdown", "pointerup", "click"]);
  await expect(page.locator("#scanVaultStatus")).toContainText(await page.evaluate(() => t("scanVaultSaved")));
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("doa_scanner_snapshot_v29")).length)).toBe(1);
  await page.evaluate(() => {
    const snapshot = JSON.parse(localStorage.getItem("doa_tactical_snapshot_v16a"));
    snapshot.fields.ArcherAttack = 75;
    snapshot.heroes[0].stars = "4";
    localStorage.setItem("doa_tactical_snapshot_v16a", JSON.stringify(snapshot));
  });
  await page.locator("#scanVaultCompare").click();
  await expect(page.locator("#scanVaultComparison")).toContainText("Main Build");
  await expect(page.locator("#scanVaultComparison")).toContainText("Archer Attack");
  await expect(page.locator("#scanVaultComparison")).toContainText("Jabel");
  await expect(page.locator("#unifiedBriefing [data-unified-delta]")).toContainText("Archer Attack: 50% → 75%");
  await page.locator("#advisorToggle").click();
  await expect(page.locator("#unifiedMiniBriefing [data-unified-delta]")).toContainText("Archer Attack: 50% → 75%");
  await page.locator("#advisorToggle").click();
  await page.locator("#scanVaultLoad").click();
  await expect(page.locator("#detected-ArcherAttack")).toHaveValue("50");
  await expect(page.locator("#scanHero0name")).toHaveValue("Jabel");
  await expect(page.locator("#scanVaultStatus")).toContainText(await page.evaluate(() => t("scanVaultLoaded")));
  const activeSnapshot = await page.evaluate(() => JSON.parse(localStorage.getItem("doa_tactical_snapshot_v16a")));
  expect(activeSnapshot.fields.ArcherAttack).toBe(75);
});

test("OCR adaptive enhancement keeps grayscale while stretching image contrast", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  const pixels = await page.evaluate(async () => {
    const source = document.createElement("canvas");
    source.width = 4;
    source.height = 4;
    const context = source.getContext("2d");
    const image = context.createImageData(4, 4);
    for (let index = 0; index < 16; index++) {
      const value = index < 8 ? 80 : 100;
      image.data.set([value, value, value, 255], index * 4);
    }
    context.putImageData(image, 0, 0);
    const blob = await new Promise(resolve => source.toBlob(resolve, "image/png"));
    const enhanced = await preprocessImageForOCR(new File([blob], "contrast.png", { type: "image/png" }));
    const data = enhanced.getContext("2d").getImageData(0, 0, enhanced.width, enhanced.height).data;
    return Array.from({ length: data.length / 4 }, (_, index) => [
      data[index * 4], data[index * 4 + 1], data[index * 4 + 2]
    ]);
  });
  expect(pixels.every(([red, green, blue]) => red === green && green === blue)).toBe(true);
  expect(Math.max(...pixels.map(([red]) => red)) - Math.min(...pixels.map(([red]) => red))).toBeGreaterThan(100);
});

test("rally joiner check stays opt-in and flags missing or repeated first-slot buffs", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.locator(".tabs .tab[data-section='tactics']").click();
  await page.locator("#rallyCalloutDetails summary").click();
  await expect(page.locator("#rallyJoinerSkill1")).toHaveValue("");
  await expect(page.locator("#rallyJoinerSkillCheck")).toContainText(await page.evaluate(() => t("rallySkillPrompt")));
  await page.locator("#rallyJoiner1").fill("Alpha");
  await page.locator("#rallyJoinerSkill1").selectOption("none");
  await expect(page.locator("#rallyJoinerSkillCheck")).toContainText(await page.evaluate(() =>
    t("rallySkillSwapHint").replace("{slot}", "1")));
  await page.locator("#rallyJoinerSkill1").selectOption("lethality");
  await page.locator("#rallyJoiner2").fill("Bravo");
  await page.locator("#rallyJoinerSkill2").selectOption("lethality");
  await expect(page.locator("#rallyJoinerSkillCheck")).toContainText(await page.evaluate(() =>
    t("rallySkillDuplicates").replace("{skills}", t("rallySkillLethality"))));
  await expect(page.locator("#rallyJoinerSkillCheck")).toContainText("stack additively");
});

test.describe("Full UX behavioral audit", () => {
  test("tactical shortcut drawer preserves all calculator cards and opens the requested tool", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await expect(page.locator(".calculator-card")).toHaveCount(21);
    expect(await page.locator("#allCalculatorShortcuts").evaluate(element => element.open)).toBe(false);
    await expect(page.locator("#coreCalculatorShortcuts [data-calculator-shortcut]")).toHaveCount(5);
    await page.locator("#allCalculatorShortcuts summary").click();
    await expect(page.locator("#allCalculatorShortcutLinks [data-calculator-shortcut]")).toHaveCount(21);
    const originalTab = await page.locator("#simOut").evaluate(element => element.closest(".sec").dataset.tab);
    const simCard = page.locator("#simOut").locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' card ')][1]");
    await page.locator("#allCalculatorShortcutLinks [data-calculator-shortcut='simOut']").click();
    await expect(simCard).toBeVisible();
    await expect(page.locator(".sec[data-tab='tactics']")).toBeVisible();
    expect(await page.locator("#simOut").evaluate(element => element.closest(".sec").dataset.tab)).toBe(originalTab);
    await expect(page.locator(".calculator-card")).toHaveCount(21);
  });

  test("progress delta compares verified real scans and excludes demo snapshots", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await page.evaluate(() => {
      window.loadTacticalDemoSnapshot({ InfantryAttack: 20, inventoryAlloy: 5 });
      localStorage.setItem("doa_tactical_snapshot_v16a", JSON.stringify({
        version: 1, verified: true, demo: false, savedAt: "2026-01-01T00:00:00.000Z",
        marchMode: "", customFormation: null, goal: "",
        fields: { InfantryAttack: 10, inventoryAlloy: 10 }, heroes: []
      }));
    });
    await page.locator("#scanApplyVerified").click();
    await expect(page.locator("#accountProgressComparison")).toBeVisible();
    await expect(page.locator("#accountProgressDeltas")).toContainText("Infantry Attack");
    await expect(page.locator("#accountProgressDeltas")).toContainText("10% → 20%");
    await expect(page.locator("#accountProgressDeltas")).toContainText("10 → 5");
    const [current, previous] = await page.evaluate(() => [
      JSON.parse(localStorage.getItem("doa_tactical_snapshot_v16a")),
      JSON.parse(localStorage.getItem("doa_tactical_snapshot_previous_v19"))
    ]);
    expect(current.demo).toBe(false);
    expect(previous.demo).toBe(false);
    expect(previous.fields.InfantryAttack).toBe(10);
    await page.evaluate(() => window.loadTacticalDemoSnapshot({ InfantryAttack: 99 }));
    expect(await page.evaluate(() => localStorage.getItem("doa_tactical_snapshot_previous_v19"))).toBeNull();
    await expect(page.locator("#accountProgressComparison")).toBeHidden();
  });

  test("enemy report OCR compares observed values and the roadmap saves checklist progress", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await page.evaluate(() => {
      localStorage.setItem("doa_tactical_snapshot_v16a", JSON.stringify({
        version: 1, verified: true, demo: false, savedAt: "2026-01-01T00:00:00.000Z",
        marchMode: "pvp", customFormation: null, goal: "bear",
        fields: { InfantryAttack: 10, ArcherHealth: 25, inventoryAlloy: 5, chiefGearSlot1: "gold" },
        heroes: [{ name: "Zoe", stars: "5", gear: "20", weapon: "1" }]
      }));
      window.Tesseract = {
        createWorker: async () => ({
          recognize: async () => ({ data: { text:
            "Infantry Attack 12%\nArcher Health 31%\nMarlin\nInfantry 50%\nCavalry 20%\nArcher 30%" } }),
          terminate: async () => {}
        })
      };
      window.refreshV15Tools();
    });
    await page.locator("#enemyReportComparator summary").click();
    await page.setInputFiles("#enemyReportImage", {
      name: "enemy-report.png", mimeType: "image/png", buffer: pngSampleBuffer()
    });
    await page.locator("#enemyReportAnalyze").click();
    await expect(page.locator("#enemyReportResult")).toContainText("Infantry Attack");
    await expect(page.locator("#enemyReportResult")).toContainText("enemy 12%");
    await expect(page.locator("#enemyReportResult")).toContainText("Marlin");
    await expect(page.locator("#enemyReportResult")).toContainText("50/20/30");
    await expect(page.locator("#enemyReportResult")).toContainText("no counter squad or outcome is inferred");
    await page.locator("#commanderRoadmap summary").click();
    await page.locator("#commanderRoadmap7 input[type='checkbox']").first().check();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("doa_commander_roadmap_v23")).completed))
      .toContain("7:coverage");
    await expect(page.locator(".calculator-card")).toHaveCount(21);
  });

  test("existing calculator cards have offline, step-controlled tutorials", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await expect.poll(() => page.locator(".calculator-card [data-i18n='calcHowToUse']").count()).toBe(21);
    await page.evaluate(() => openAdvisorCalculator("buildOut"));
    const card = page.locator("#buildOut").locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' card ')][1]");
    const toggle = card.locator("[data-i18n='calcHowToUse']");
    await toggle.click();
    const tutorial = card.locator(".calc-tutorial");
    await expect(tutorial).toBeVisible();
    await expect(tutorial).toContainText(await page.evaluate(() => t("scanGuideBody")));
    await expect(tutorial.locator(".calc-tutorial-visual svg")).toHaveCount(1);
    await expect(tutorial.locator("img, video, iframe")).toHaveCount(0);
    await tutorial.locator("[data-calc-tutorial-step='1']").click();
    await expect(tutorial).toHaveAttribute("data-step", "2");
    await expect(tutorial).toContainText("Ctrl+V");
    await tutorial.locator("[data-i18n='calcTutorialPlay']").click();
    await page.waitForTimeout(3100);
    await expect(tutorial).toHaveAttribute("data-step", "3");
    await tutorial.locator("[data-i18n='calcTutorialPause']").click();
    const pausedAt = await tutorial.getAttribute("data-step");
    await page.waitForTimeout(3100);
    await expect(tutorial).toHaveAttribute("data-step", pausedAt);
  });

  test("scanner modes, explicit demo state, and local codex are accessible", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    const scannerPlacement = await page.evaluate(() => {
      const commandCenter = document.querySelector(".command-center");
      const steps = document.querySelector(".scanner-steps").getBoundingClientRect();
      return {
        first: commandCenter.firstElementChild.id,
        stepsVisible: steps.bottom <= innerHeight
      };
    });
    expect(scannerPlacement).toEqual({ first: "tabScannerMount", stepsVisible: true });
    await page.locator("#tab-scanner").scrollIntoViewIfNeeded();
    const flowSteps = await page.evaluate(() => {
      const upload = document.getElementById("dropZone");
      const goal = document.getElementById("tacticalGoalSelector");
      const plan = document.getElementById("tacticalReadiness");
      return [
        Boolean(upload.compareDocumentPosition(goal) & Node.DOCUMENT_POSITION_FOLLOWING),
        Boolean(goal.compareDocumentPosition(plan) & Node.DOCUMENT_POSITION_FOLLOWING)
      ];
    });
    expect(flowSteps).toEqual([true, true]);
    await expect(page.locator("#tacticalGoalSelector [data-tactical-mode]")).toHaveCount(5);
    for (const mode of ["bear", "solo", "hybrid", "arena", "garrison"]) {
      await page.locator(`[data-tactical-mode="${mode}"]`).click();
      await expect(page.locator(`[data-tactical-mode="${mode}"]`)).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("#tacticalReadiness")).toContainText("Upload screenshots");
    }
    await page.locator("#tacticalCodex").locator("summary").click();
    await expect(page.locator("#tacticalCodexContent")).toContainText("Jabel");
    await expect(page.locator("#tacticalCodexContent")).toContainText("10/10/80");
    await expect(page.locator("#tacticalCodexContent")).toContainText("Verified tactical references by mode");
    await expect(page.locator("#tacticalCodexContent")).toContainText("50/20/30");
    await expect(page.locator("#tacticalCodexContent")).toContainText("first expedition skill");
    await expect(page.locator("#tacticalCodexContent")).toContainText("no validated enemy matchups");
    await page.locator(".scanner-guide summary").click();
    await expect(page.locator("#scanGuideBody")).toContainText("Commander Profile");
    const walkthrough = page.locator(".scanner-guide");
    await expect(walkthrough.locator("figure")).toHaveCount(6);
    for (const screen of ["Commander Profile", "Combat Stats", "3+ Heroes", "Chief Gear", "Charms", "Backpack"]) {
      await expect(walkthrough).toContainText(screen);
    }
    await page.evaluate(() => {
      window.__demoOcrCalls = 0;
      const original = window.handleMultiFiles;
      window.handleMultiFiles = (...args) => {
        window.__demoOcrCalls++;
        return original(...args);
      };
    });
    await page.locator("#scanDemoLoad").click();
    await expect(page.locator("#tacticalReadiness")).toContainText("DEMO sample only");
    await expect(page.locator("#tacticalSquadBuilder")).toHaveJSProperty("open", true);
    await expect(page.locator("#profileModeBadge")).toContainText("Demo");
    await expect(page.locator("#detectedHeroFields .scanner-hero-row")).toHaveCount(5);
    await expect(page.locator("#tacticalSquadRecommendation .tactical-squad-heroes li")).toHaveCount(5);
    await expect(page.locator("#scanGallery")).toBeEmpty();
    expect(await page.evaluate(() => window.__demoOcrCalls)).toBe(0);
    const sampleSnapshot = await page.evaluate(() => JSON.parse(localStorage.getItem("doa_tactical_snapshot_v16a")));
    expect(sampleSnapshot.demo).toBe(true);
    expect(sampleSnapshot.heroes).toHaveLength(5);
    expect(sampleSnapshot.heroes.every(hero => hero.stars && hero.gear && hero.weapon)).toBe(true);
    expect(sampleSnapshot.fields.chiefGearSlot1).toBe("gold");
    expect(sampleSnapshot.fields.ch_arc_1).toBeDefined();
    expect(sampleSnapshot.fields.budHam).toBeDefined();
    expect(sampleSnapshot.fields.budMit).toBeDefined();
    await page.reload();
    await expect.poll(() => page.evaluate(() => window.__appReady)).toBe(true);
    await expect(page.locator("#tacticalReadiness")).toContainText("DEMO sample only");
    await page.evaluate(() => resetPlayerState());
    expect(await page.evaluate(() => localStorage.getItem("doa_tactical_snapshot_v16a"))).toBeNull();
  });

  test("backpack allocator ranks only verified snapshot data and flags unmodeled materials", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await page.evaluate(() => {
      localStorage.setItem("doa_tactical_snapshot_v16a", JSON.stringify({
        version: 1, verified: true, demo: false, savedAt: "", marchMode: "", customFormation: null,
        goal: "bear",
        fields: {
          budHam: 20, budMit: 3, inventoryAlloy: 7, inventoryPolish: 4, inventoryDesignPlans: 2,
          widOwned: 20, cGuides: 100, cDesigns: 100, cSecrets: 0,
          arcH: 10, arcB: 8, arcC: 12, arcG: 11, infC: 14, infG: 13, cavH: 15,
          ch_arc_1: 1, ggSatin: 2000, ggThreads: 25, ggVision: 0, chiefGearSlot1: "green"
        },
        heroes: [{ name: "Amane", stars: "3", gear: "20", weapon: "0" }]
      }));
      setTacticalGoal("bear");
    });
    const list = page.locator("#backpackPriorityList");
    await expect(list).toContainText("Amane");
    await expect(list).toContainText("0 → 1");
    await expect(page.locator("#backpackInventory")).toContainText("7");
    await expect(page.locator("#backpackMistakes")).toContainText(await page.evaluate(() => t("backpackUnmodeledMaterials")));
    await expect(page.locator("#backpackAllocator")).not.toContainText(/NaN|Infinity|undefined/);
    await page.locator("[data-tactical-mode='solo']").click();
    await expect(list).toContainText("Amane");
    await page.locator("[data-tactical-mode='hybrid']").click();
    await expect(page.locator("#backpackMistakes")).toContainText(await page.evaluate(() => t("backpackUnverifiedMode")));
    await page.locator("[data-tactical-mode='arena']").click();
    await expect(page.locator("#backpackMistakes")).toContainText(await page.evaluate(() => t("backpackUnverifiedMode")));
    await page.locator("[data-tactical-mode='garrison']").click();
    await expect(list).not.toContainText("Amane");
    await expect(page.locator("#backpackMistakes")).toContainText(await page.evaluate(() => t("backpackNoRoleMatch")));
  });

  test("V17 squad, contextual Q&A, and share output stay bounded to the verified snapshot", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await page.evaluate(() => {
      localStorage.setItem("doa_tactical_snapshot_v16a", JSON.stringify({
        version: 1, verified: true, demo: false, savedAt: "", marchMode: "", customFormation: null,
        goal: "bear",
        fields: {
          budHam: 20, budMit: 3, widOwned: 20, cGuides: 100, cDesigns: 100, cSecrets: 0,
          arcH: 10, arcB: 8, arcC: 12, arcG: 11, infC: 14, infG: 13, cavH: 15,
          ch_arc_1: 1
        },
        heroes: [
          { name: "Jabel", stars: "2", gear: "20", weapon: "" },
          { name: "Amane", stars: "3", gear: "25", weapon: "0" },
          { name: "Zoe", stars: "2", gear: "20", weapon: "1" },
          { name: "Marlin", stars: "3", gear: "25", weapon: "1" },
          { name: "Hilde", stars: "2", gear: "20", weapon: "1" }
        ]
      }));
      setTacticalGoal("bear");
    });
    await expect(page.locator("#tacticalSquadRecommendation li")).toHaveCount(5);
    await expect(page.locator("#primaryBattleOrder")).toContainText("Amane");
    await expect(page.locator("#primaryBattleOrder")).toContainText("Forgehammers: 20");
    await expect(page.locator("#primaryBattleOrder")).toContainText("Mithril: 3");
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        writeText: async text => { window.__primaryOrderCopied = text; }
      } });
    });
    await page.locator("#primaryBattleCopy").click();
    expect(await page.evaluate(() => window.__primaryOrderCopied)).toContain("Amane");
    await expect(page.locator("#primaryBattleDiscord")).toBeDisabled();
    await expect(page.locator("#primaryBattleDiscord")).toBeHidden();
    await page.evaluate(() => {
      detectedData = { budHam: 999 };
      detectedHeroes = [];
      refreshScannerDraftPreview();
    });
    await expect(page.locator("#primaryBattleCopy")).toBeDisabled();
    await expect(page.locator("#primaryBattleOrder")).not.toContainText("999");
    expect(await page.evaluate(() => TacticalAdvisor.getTacticalReportLines())).toEqual([]);
    await page.evaluate(() => {
      scannerHasDraft = false;
      renderTacticalReadiness();
    });
    await page.locator("#tab-scanner [data-i18n='commanderPng']").click();
    await expect(page.locator("#commanderCardModal")).toBeVisible();
    await expect(page.locator("#commanderCardAccessibleSummary")).toContainText("Mithril: 3");
    await page.locator("#commanderCardModal [data-commander-card-close]").click();
    await expect(page.locator("#tacticalSquadRecommendation li").first()).toContainText("Amane");
    await expect(page.locator("#tacticalSquadRecommendation li").first()).toContainText("Backline candidate");
    await expect(page.locator("#tacticalSquadBuilder")).toContainText("not a guaranteed optimum");
    await expect(page.locator("#tacticalSquadBuilder .tactical-fix-first")).toContainText("Jabel");

    await page.locator("#advisorToggle").click();
    await ensureDetailsOpen(page.locator("#miniAdvisorTools"));
    await page.selectOption("#wargameCombatMode", "solo");
    await page.locator("#wargameQuestion").fill("What should I check for Solo PvP?");
    await page.locator("#wargameQuestion").press("Enter");
    await expect(page.locator("#wargameAnswer")).toContainText("50/20/30");
    await expect(page.locator("#wargameAnswer")).toContainText("not an optimum");
    await page.locator("[data-i18n='v17QuestionSpend']").click();
    await expect(page.locator("#wargameAnswer")).toContainText("Supported backpack priorities");
    await expect(page.locator("#wargameAnswer")).not.toContainText(/NaN|undefined|Infinity/);

    for (const language of ["en", "pl", "de", "fr", "es", "pt", "it", "ru", "tr", "ar", "id", "ko", "ja", "zh"]) {
      await page.selectOption("#langSelect", language);
      await expect(page.locator("#tacticalSquadTitle")).not.toHaveText("v17SquadTitle");
      await expect(page.locator("#tacticalSquadBuilder")).not.toContainText("TODO_v17");
    }
    await page.selectOption("#langSelect", "en");
    const tacticalLines = await page.evaluate(() => TacticalAdvisor.getTacticalReportLines().join("\n"));
    expect(tacticalLines).toContain("Solo PvP Strike");
    expect(tacticalLines).toContain("Amane");
    expect(tacticalLines).toContain("Top 3 Supported Priorities");
    const tacticalExport = await page.evaluate(() => UnifiedAdvisor.shareText());
    expect(tacticalExport).toContain("50/20/30");
    expect(tacticalExport).toContain("Amane");
    expect(tacticalExport).toContain("Top 3 Supported Priorities");
    await page.evaluate(() => {
      document.getElementById("audNick").value = "Verified commander";
      setProfileMode("user");
      updateBattleStatus();
    });
    await page.locator("#downloadCommanderCard").click();
    await expect(page.locator("#commanderCardAccessibleSummary")).toContainText("Amane");
    await expect(page.locator("#commanderCardAccessibleSummary")).toContainText("50/20/30");
    await expect(page.locator("#commanderCardAccessibleSummary")).toContainText("Forgehammers: 20");
    for (const width of [375, 390, 412, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 800 });
      await assertNoHorizontalOverflow(page, `V17 tactical panel ${width}px`);
    }
  });

  test("V20 event planner, upgrade preview, and readiness evidence use verified snapshots only", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await page.evaluate(() => {
      localStorage.setItem("doa_tactical_snapshot_v16a", JSON.stringify({
        version: 1, verified: true, demo: false, savedAt: "", marchMode: "bear",
        customFormation: null, goal: "bear",
        fields: {
          budHam: 12, budMit: 3, inventoryAlloy: 6, inventoryPolish: 4,
          inventoryDesignPlans: 2, cGuides: 40, cDesigns: 30, cSecrets: 4,
          shOwned: 18, widOwned: 6, InfantryAttack: 100, ArcherAttack: 110
        },
        heroes: [
          { name: "Jabel", stars: "2", gear: "20", weapon: "1" },
          { name: "Amane", stars: "3", gear: "25", weapon: "2" },
          { name: "Zoe", stars: "2", gear: "20", weapon: "1" },
          { name: "Marlin", stars: "3", gear: "25", weapon: "1" },
          { name: "Hilde", stars: "2", gear: "20", weapon: "1" }
        ]
      }));
      setTacticalGoal("bear");
    });
    const event = page.locator("[data-unified-event]");
    if (!await event.isVisible()) await page.locator("#advisorToggle").click();
    await event.locator("[data-unified-event-choice]").selectOption("hog");
    await event.locator("[data-unified-event-phase]").selectOption("day5");
    await expect(event.locator("[data-event-phase-plan]")).toContainText("Forgehammers");
    await expect(event.locator("[data-event-phase-plan]")).toContainText("reserve candidate");
    await expect(event.locator("[data-event-phase-plan]")).toContainText("verify live scoring");
    await event.locator("[data-unified-event-phase]").selectOption("day2");
    await expect(event.locator("[data-event-phase-plan]")).toContainText("Mythic Shards");
    await expect(event.locator("[data-event-phase-plan]")).toContainText("18");
    await event.locator("[data-unified-event-phase]").selectOption("day1");
    await expect(event.locator("[data-event-phase-plan]")).toContainText("No scanned resource category");

    await ensureDetailsOpen(page.locator("#miniAdvisorTools"));
    await ensureDetailsOpen(page.locator("#tacticalWhatIf"));
    await page.locator("#tacticalWhatIfHero").selectOption("Jabel");
    const before = await page.evaluate(() => localStorage.getItem("doa_tactical_snapshot_v16a"));
    await page.locator("#tacticalWhatIfRun").click();
    await expect(page.locator("#tacticalWhatIfResult")).toContainText("Jabel: 2 → 3");
    await expect(page.locator("#tacticalWhatIfResult")).toContainText("does not map these levels to battle results");
    expect(await page.evaluate(() => localStorage.getItem("doa_tactical_snapshot_v16a"))).toBe(before);
    await expect(page.locator("#combatReadinessSummary .combat-readiness-list li")).toHaveCount(5);
    await expect(page.locator("#combatReadinessSummary")).toContainText("Hospital risk cannot be estimated");
    await expect(page.locator("#combatReadinessSummary")).toContainText("Hybrid / 50-50");

    await event.locator("[data-unified-event-phase]").selectOption("day2");
    await page.selectOption("#langSelect", "pl");
    await expect(page.locator("html")).toHaveAttribute("lang", "pl");
    await expect(event.locator("[data-event-phase-plan]")).toContainText(
      await page.evaluate(() => t("eventPlannerConfirmScoring"))
    );
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 800 });
      await assertNoHorizontalOverflow(page, `V20 tactical planner ${width}px`);
    }
  });

  test("invalid transfer code does not change the profile", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await page.click(".tabs .tab[data-section='events']");
    await page.locator("[data-i18n='transferTitle']").click();
    await page.locator("#playerTransferCode").fill("DN1:invalid");
    expect(await page.evaluate(() => capturePlayerState().fields.playerTransferCode)).toBeUndefined();
    await page.locator("[data-i18n='transferImport']").click();
    await expect(page.locator("#audNick")).toHaveValue("");
    await expect(page.locator("#stateStatus")).toHaveText(await page.evaluate(() => t("stateImportError")));
  });
  test("knowledge hub opens an existing formation calculator", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    const chapter = page.locator("#knowledgeHub details").first();
    await chapter.locator("summary").click();
    await chapter.locator("button").click();
    await expect(page.locator(".sec[data-tab='tactics']")).toBeVisible();
    await expect(calculatorCard(page, "marchOut")).toBeVisible();
    await assertNoHorizontalOverflow(page, "knowledge hub");
  });
  test("onboarding completes once and can be reopened from help", async ({ page }) => {
    await prepareAndLogin(page, { onboarding: true });
    const dialog = page.locator("#onboardingDialog");
    await expect(dialog).toBeVisible();
    await expect(page.locator("#onboardingProgress")).toHaveText("1 / 3");
    for (const language of ["en", "pl", "de", "fr", "es", "pt", "it", "ru", "tr", "ar", "id", "ko", "ja", "zh"]) {
      await page.evaluate(lang => setLang(lang), language);
      await expect(page.locator("#onboardingTitle")).toHaveText(await page.evaluate(() => t("onboardingTitle")));
      await expect(page.locator("#onboardingStep")).toHaveText(await page.evaluate(() => t("onboardingStep1")));
      await assertNoHorizontalOverflow(page, `onboarding ${language}`);
    }
    await page.evaluate(() => setLang("en"));
    await page.click("#onboardingNext");
    await expect(page.locator("#onboardingProgress")).toHaveText("2 / 3");
    await page.click("#onboardingNext");
    await expect(page.locator("#onboardingProgress")).toHaveText("3 / 3");
    await page.click("#onboardingNext");
    await expect(dialog).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem("doa_onboarding_complete_v1"))).toBe("1");
    await page.click("#advisorToggle");
    await page.click("#onboardingReplay");
    await expect(dialog).toBeVisible();
    await expect(page.locator("#onboardingProgress")).toHaveText("1 / 3");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.click("#advisorToggle");
    await prepareAndLogin(page, { onboarding: true });
    await expect(dialog).toBeHidden();
  });

  test("advisor offers the example only for the active supported calculator", async ({ page }) => {
    await prepareAndLogin(page);
    await page.click("#advisorToggle");
    await expect(page.locator("#advisorExample")).toBeHidden();
    await page.click("#advisorToggle");
    await page.click(".tabs .tab[data-section='events']");
    await page.click("button[onclick=\"openEventSub('ev-bag', this)\"]");
    await page.click("#advisorToggle");
    const example = page.locator("#advisorExample");
    await expect(example).toBeVisible();
    await page.evaluate(() => openEventSub("ev-tg"));
    await expect(example).toBeHidden();
    await page.evaluate(() => openEventSub("ev-bag"));
    await expect(example).toBeVisible();
    await page.evaluate(() => openTab("audit"));
    await expect(example).toBeHidden();
    await page.evaluate(() => openTab("events"));
    await expect(example).toBeVisible();
    const size = await example.boundingBox();
    expect(size.width).toBeGreaterThanOrEqual(44);
    expect(size.height).toBeGreaterThanOrEqual(44);
    await example.click();
    await expect(page.locator("#miniAndrzej")).toBeHidden();
    await expect(page.locator("#bagOut [data-calc-demo-label]")).toBeVisible();
    await expect(page.locator("#sp1m")).toHaveValue("");
  });

  test("KvK / SvS checklist persists, tracks readiness, and resets at all target viewports", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "The checklist test covers all target viewports itself");
    const viewports = [
      { width: 375, height: 812 },
      { width: 412, height: 915 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 }
    ];
    await page.goto("/");
    await page.evaluate(() => localStorage.removeItem("doa_kvk_checklist_v1"));
    await prepareAndLogin(page, { freshProfile: true });

    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await page.click("#advisorToggle");
      await ensureDetailsOpen(page.locator("#miniAdvisorTools"));
      await expect(page.locator("#kvkChecklistProgress")).toHaveJSProperty("value", 0);
      await expect(page.locator("#kvkChecklistProgressText")).toHaveText("Readiness 0% (0/6)");
      const checklistDetails = page.locator("#miniAndrzej .kvk-checklist details");
      await ensureDetailsOpen(checklistDetails);
      for (const item of ["shield", "speedups", "buffs"]) {
        const checkbox = page.locator(`[data-kvk-check='${item}']`);
        await checkbox.scrollIntoViewIfNeeded();
        await checkbox.check();
      }
      await expect(page.locator("#kvkChecklistProgress")).toHaveJSProperty("value", 50);
      await expect(page.locator("#kvkChecklistProgressText")).toHaveText("Readiness 50% (3/6)");
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem("doa_kvk_checklist_v1"))))
        .toEqual(["shield", "speedups", "buffs"]);
      const resetSize = await page.locator("#kvkChecklistReset").evaluate(button => {
        const rect = button.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      });
      expect(resetSize.width).toBeGreaterThanOrEqual(44);
      expect(resetSize.height).toBeGreaterThanOrEqual(44);
      await assertNoHorizontalOverflow(page, `KvK checklist ${viewport.width}x${viewport.height}`);
      await page.evaluate(() => setLang("pl"));
      await expect(page.locator("#kvkChecklistTitle")).toHaveText("Gotowość na KvK / SvS");
      await expect(page.locator("#kvkChecklistProgressText")).toHaveText("Gotowość 50% (3/6)");
      await expect(page.locator("[data-kvk-check='shield']")).toBeChecked();
      await page.evaluate(() => setLang("en"));
      await page.click("#advisorToggle");
      await page.click("#advisorToggle");
      await expect(page.locator("#kvkChecklistProgressText")).toHaveText("Readiness 50% (3/6)");
      await page.locator("#kvkChecklistReset").click();
      await expect(page.locator("#kvkChecklistProgressText")).toHaveText("Readiness 0% (0/6)");
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem("doa_kvk_checklist_v1")))).toEqual([]);
      await page.click("#advisorToggle");
    }

    await expect(page.locator("#appScreen")).toBeVisible();
  });

  test("advisor quick topics follow the selected tab and the player report uses saved values", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    const expectedTopics = {
      audit: 4,
      optimizer: 4,
      tactics: 4,
      events: 4
    };
    await page.click("#advisorToggle");
    for (const [tab, count] of Object.entries(expectedTopics)) {
      await page.click(`.tabs .tab[data-section="${tab}"]`);
      await expect(page.locator(`#advisorTopics [data-advisor-tab="${tab}"]:visible`)).toHaveCount(count);
      await expect(page.locator("#advisorCheck")).toBeVisible();
    }
    await page.locator("#advisorQuestion").fill("best formation for pvp");
    await page.locator("#advisorQuestion").press("Enter");
    await expect(page.locator("#advisorResult")).toContainText("Bear 10/10/80");
    await page.locator("#advisorQuestion").fill("TG5 cost");
    await page.locator("#advisorQuestion").press("Enter");
    await expect(page.locator("#advisorResult")).toContainText("TG5 1,675");
    await page.locator("#advisorQuestion").fill("KvK days");
    await page.locator("#advisorQuestion").press("Enter");
    await expect(page.locator("#advisorResult")).toContainText("days 6–7 depend");

    await page.evaluate(() => {
      const values = { audNick: "Andrzej", audPower: "125.5", audTier: "T11", tgOwned: "5000", sp1m: "12" };
      for (const [id, value] of Object.entries(values)) {
        const input = document.getElementById(id);
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: async text => { window.__copiedAllianceReport = text; } }
      });
      openTab("audit");
    });
    await expect(page.locator("#battleStatusName")).toHaveText("Andrzej");
    await expect(page.locator("#battleStatusTruegold")).toHaveText("5,000");
    await expect(page.locator("#battleStatusSpeedups")).toContainText("12");
    await expect(page.locator("#copyAllianceReport")).toBeEnabled();
    await page.click("#advisorToggle");
    await page.click("#copyAllianceReport");
    await expect.poll(() => page.evaluate(() => window.__copiedAllianceReport || "")).toContain("Andrzej");
    await expect.poll(() => page.evaluate(() => window.__copiedAllianceReport || "")).toContain("5,000");
    await assertNoHorizontalOverflow(page, "advisor and command status");
  });

  test("advisor pro searches knowledge, tracks event windows and manages report history", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await page.selectOption("#playerView", "doa");
    await page.click("#advisorToggle");
    await ensureDetailsOpen(page.locator("#advisorPro"));
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true, value: { writeText: async text => { window.__advisorProCopied = text; } }
      });
    });

    await page.locator("#advisorProKnowledgeInput").fill("where do I heal wounded troops?");
    const healing = page.locator("[data-advisor-result='healing']");
    await expect(healing).toBeVisible();
    await expect(healing.locator("mark").first()).toBeVisible();
    await expect(healing.locator("[data-advisor-calculator='healing']")).toHaveAttribute("href", "#healOut");
    await expect(page.locator("[data-advisor-history-entry]")).toHaveCount(0);
    await page.selectOption("#langSelect", "pl");
    await page.locator("#advisorProKnowledgeInput").fill("Niedźwiedź");
    await expect(page.locator("[data-advisor-result='bear'] mark").first()).toBeVisible();
    await page.locator("#advisorProKnowledgeInput").fill("TG");
    await expect(page.locator("[data-advisor-result='truegold'] mark").first()).toBeVisible();
    await page.selectOption("#langSelect", "en");
    await page.locator("#advisorProKnowledgeInput").fill("where do I heal wounded troops?");
    await expect(healing).toBeVisible();
    await expect(page.locator("#advisorSprintClock")).toContainText(/\d{2}:\d{2}:\d{2}/);
    await page.locator("#advisorEventStart").fill("2020-01-01T00:00");
    await page.locator("#advisorEventEnd").fill("2030-01-01T00:00");
    await page.locator("#advisorSprintEventWindow button[type='submit']").click();
    await expect(page.locator("#advisorSprintWindowStatus")).toContainText("UTC");
    const savedWindow = await page.evaluate(() => localStorage.getItem("doa_advisor_pro_event_window_v1"));
    expect(JSON.parse(savedWindow).endUtc).toContain("2030");
    await page.locator("#advisorEventStart").fill("2021-02-03T04:05");
    await page.waitForTimeout(250);
    await page.evaluate(() => refreshAdvisorPro());
    await expect(page.locator("#advisorEventStart")).toHaveValue("2021-02-03T04:05");
    await page.locator("#advisorEventEnd").fill("2019-01-01T00:00");
    await page.locator("#advisorSprintEventWindow button[type='submit']").click();
    expect(await page.evaluate(() => localStorage.getItem("doa_advisor_pro_event_window_v1"))).toBe(savedWindow);
    await page.locator("#advisorProEventClear").click();
    expect(await page.evaluate(() => localStorage.getItem("doa_advisor_pro_event_window_v1"))).toBeNull();

    for (const template of ["fort-sanctuary", "kvk-shield", "speedup-research", "garrison", "bear"]) {
      await page.locator("#advisorReportTemplate").selectOption(template);
      await expect(page.locator("#advisorReportPreview")).toBeVisible();
      await expect(page.locator("#advisorReportPreview")).not.toBeEmpty();
    }
    await page.locator("#advisorReportTiming").selectOption("30");
    await expect(page.locator("[data-advisor-history-entry]")).toHaveCount(5);
    const historyEntry = page.locator("[data-advisor-history-entry]").first();
    await historyEntry.locator("summary").click();
    await expect(historyEntry).toHaveAttribute("open", "");
    await page.locator("#advisorReportCopy").click();
    await expect.poll(() => page.evaluate(() => window.__advisorProCopied || "")).not.toBe("");
    await page.evaluate(() => { window.__advisorProCopied = ""; });
    await page.locator("#advisorProHistoryCopy").click();
    await expect.poll(() => page.evaluate(() => window.__advisorProCopied || "")).not.toBe("");
    await page.locator("#advisorReportReset").click();
    await expect(page.locator("#advisorReportPreview")).toBeHidden();
    await page.locator("#advisorProHistoryClear").click();
    await expect(page.locator("[data-advisor-history-entry]")).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.evaluate(() => {
      document.getElementById("healOut").closest(".card").scrollIntoView = options => {
        window.__advisorScrollBehavior = options.behavior;
      };
    });
    await healing.locator("[data-advisor-calculator='healing']").click();
    await expect(page.locator(".sec[data-tab='tactics']")).toBeVisible();
    expect(await page.evaluate(() => window.__advisorScrollBehavior)).toBe("auto");
    await page.locator("#advisorReportTemplate").selectOption("fort-sanctuary");
    await expect(page.locator("[data-advisor-history-entry]")).toHaveCount(1);
    await page.locator("#advisorEventStart").fill("2028-04-15T12:30");
    await page.locator("#advisorEventEnd").fill("2028-04-15T14:00");
    await page.locator("#advisorSprintEventWindow button[type='submit']").click();
    expect(await page.evaluate(() => localStorage.getItem("doa_advisor_pro_event_window_v1"))).not.toBeNull();
    await page.click("#advisorToggle");
    await page.evaluate(() => openTab("events"));
    await page.click("#stateResetBtn");
    await page.click("#resetDialog [data-i18n='resetConfirmProceed']");
    expect(await page.evaluate(() => localStorage.getItem("doa_advisor_pro_history_v1"))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem("doa_advisor_pro_event_window_v1"))).toBeNull();
    await page.click("#advisorToggle");
    await expect(page.locator("[data-advisor-history-entry]")).toHaveCount(0);
    await expect(page.locator("#advisorEventStart")).toBeEmpty();
    await expect(page.locator("#advisorEventEnd")).toBeEmpty();
  });

  test.describe("advisor UTC input", () => {
    test.use({ timezoneId: "America/Los_Angeles" });

    test("event wall times are saved as UTC regardless of device timezone", async ({ page }) => {
      await prepareAndLogin(page, { freshProfile: true });
      await page.click("#advisorToggle");
      await ensureDetailsOpen(page.locator("#advisorPro"));
      await page.locator("#advisorEventStart").fill("2028-04-15T12:30");
      await page.locator("#advisorEventEnd").fill("2028-04-15T14:00");
      await page.locator("#advisorSprintEventWindow button[type='submit']").click();
      const eventWindow = await page.evaluate(() => JSON.parse(localStorage.getItem("doa_advisor_pro_event_window_v1")));
      expect(eventWindow.startUtc).toBe("2028-04-15T12:30:00.000Z");
      expect(eventWindow.endUtc).toBe("2028-04-15T14:00:00.000Z");
    });
  });

  test("command sprint is visible immediately and opens KvK prep with reduced motion", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await expect(page.locator("#miniAndrzej")).toBeHidden();
    await expect(page.locator("#commandSprintBar")).toBeVisible();
    await expect(page.locator("#commandSprintClock")).toContainText(/\d{2}:\d{2}:\d{2}/);
    await expect(page.locator("#commandSprintStatus")).not.toBeEmpty();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.evaluate(() => {
      document.getElementById("kvkOut").closest(".card").scrollIntoView = options => {
        window.__sprintScrollBehavior = options.behavior;
      };
    });
    await page.locator("#commandSprintJump").click();
    await expect(page.locator(".sec[data-tab='events']")).toBeVisible();
    await expect(page.locator("#ev-kvk")).toBeVisible();
    expect(await page.evaluate(() => window.__sprintScrollBehavior)).toBe("auto");
  });

  test("returning visitors are not interrupted by onboarding", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("doa_lang", "pl"));
    await prepareAndLogin(page, { onboarding: true });
    await expect(page.locator("#onboardingDialog")).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem("doa_onboarding_complete_v1"))).toBe("1");
    await page.click("#advisorToggle");
    await page.click("#onboardingReplay");
    await expect(page.locator("#onboardingDialog")).toBeVisible();
  });

  test("calculator examples stay separate from saved inputs and results can be copied", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await page.click(".tabs .tab[data-section='events']");
    await page.click("button[onclick=\"openEventSub('ev-bag', this)\"]");
    await page.locator("#sp1m").fill("37");
    await page.locator("#kSpeed").evaluate(el => { el.value = "44"; });
    await page.evaluate(() => savePlayerState(true));

    await calculatorCard(page, "bagOut").locator("[data-calc-action='demo']").click();
    const example = page.locator("[data-calc-demo-panel]");
    await expect(example).toBeVisible();
    await expect(example.locator("[data-calc-demo-field='m1']")).toHaveValue("10");
    await expect(page.locator("#bagOut [data-calc-demo-label]")).toBeVisible();
    await page.waitForTimeout(300);
    const beforeExampleEdit = await page.evaluate(() => localStorage.getItem("doa_nexus_player_state_v2"));
    await example.locator("[data-calc-demo-field='m1']").fill("20");
    await page.waitForTimeout(350);
    expect(await page.evaluate(() => localStorage.getItem("doa_nexus_player_state_v2"))).toBe(beforeExampleEdit);
    await example.locator("[data-calc-demo-field='m5']").fill("");
    await expect(page.locator("#bagOut")).toHaveClass(/danger/);
    await expect(page.locator("#bagOut + .calc-copy-row")).toBeHidden();
    await example.locator("[data-calc-demo-field='m5']").fill("5");
    await page.selectOption("#langSelect", "pl");
    await expect(example.locator("[data-calc-demo-field='m1']")).toHaveValue("20");
    await expect(page.locator("#sp1m")).toHaveValue("37");
    await expect(page.locator("#kSpeed")).toHaveValue("44");
    await page.evaluate(() => savePlayerState(true));
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("doa_nexus_player_state_v2")));
    expect(saved.fields.sp1m.value).toBe("37");
    expect(saved.fields.kSpeed.value).toBe("44");

    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        writeText: async text => { window.__copiedCalculatorResult = text; }
      } });
    });
    await page.locator("#bagOut + .calc-copy-row [data-calc-action='copy']").click();
    expect(await page.evaluate(() => window.__copiedCalculatorResult))
      .toContain(await page.locator("#bagOut [data-calc-demo-label]").innerText());

    await page.locator("#ev-bag [data-calc-action='reset']").click();
    await expect(example).toBeHidden();
    await expect(example.locator("[data-calc-demo-field='m1']")).toHaveValue("");
    await expect(page.locator("#bagOut")).toBeHidden();
    await expect(page.locator("#sp1m")).toHaveValue("37");
    await expect(page.locator("#kSpeed")).toHaveValue("44");
    await page.locator("#ev-bag button[onclick='calcBag()']").click();
    await expect(page.locator("#bagOut [data-calc-demo-label]")).toHaveCount(0);
    await expect(page.locator("#kSpeed")).toHaveValue("37");
    await assertNoHorizontalOverflow(page, "calculator example");

    await page.click("button[onclick=\"openEventSub('ev-tg', this)\"]");
    const optional = page.locator("#ev-tg .calc-optional");
    await optional.locator("summary").click();
    await optional.locator("#tgHoursPerLevel").fill("2");
    await optional.locator("summary").click();
    await page.locator("#ev-tg button[onclick='calcTruegold()']").click();
    await expect(page.locator("#tgOut")).toBeVisible();
    await expect(optional.locator("#tgHoursPerLevel")).toHaveValue("2");
    await expect(page.locator("#tgOut + .calc-copy-row [data-calc-action='copy']")).toBeVisible();
  });

  test("every calculator exposes a localized demo result and next step", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await page.waitForTimeout(300);
    const savedBefore = await page.evaluate(() => localStorage.getItem("doa_nexus_player_state_v2"));
    const calculators = [
      ["events", "ev-kvk", "kvkOut"], ["events", "ev-tg", "tgOut"], ["events", "ev-tg", "advancedTgOut"],
      ["events", "ev-academy", "academyOut"], ["events", "ev-bag", "bagOut"], ["events", "ev-bag", "shardOut"],
      ["events", "ev-pets", "petOut"], ["events", "ev-pets", "vipOut"],
      ["optimizer", "opt-heroes", "top3Out"], ["optimizer", "opt-widgets", "widgetOut"],
      ["optimizer", "opt-charms", "govOut"], ["optimizer", "opt-govgear", "ggOut"],
      ["tactics", null, "troopOut"], ["tactics", null, "healOut"], ["tactics", null, "buildOut"],
      ["tactics", null, "stOut"], ["tactics", null, "bearOut"], ["tactics", null, "heroCompareOut"],
      ["tactics", null, "simOut"], ["tactics", null, "raidSyncOut"], ["tactics", null, "marchOut"]
    ];

    let activeSection;
    for (const [section, subtab, outputId] of calculators) {
      if (section !== activeSection) {
        await page.evaluate(tab => openTab(tab), section);
        activeSection = section;
      }
      if (subtab) {
        await page.evaluate(({ sectionName, id }) => sectionName === "events" ?
          openEventSub(id) : openSubTab(id), { sectionName: section, id: subtab });
      }
      const output = page.locator(`#${outputId}`);
      const card = output.locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' card ')]");
      const demo = card.locator("[data-calc-action='demo']");
      await expect(demo).toHaveCount(1);
      await demo.scrollIntoViewIfNeeded();
      await expect(demo).toHaveText(await page.evaluate(() => t("calcFillExample")));
      const visibleFields = await card.locator("input:not([type='hidden']), select, textarea").evaluateAll(fields =>
        fields.filter(field => {
          for (let parent = field.parentElement; parent; parent = parent.parentElement) {
            if (parent.matches("details:not([open])") &&
                !parent.querySelector(":scope > summary")?.contains(field)) return false;
          }
          const style = getComputedStyle(field);
          return field.getClientRects().length > 0 && style.visibility !== "hidden" && style.display !== "none";
        }).map(field => field.id)
      );
      expect(visibleFields.length, `${outputId} has visible fields: ${visibleFields.join(", ")}`).toBeLessThanOrEqual(3);
      await demo.click();
      await expect(output).toBeVisible();
      await expect(output).toHaveAttribute("data-calc-demo", "true");
      await expect(output.locator(":scope > .calc-demo-notice")).toContainText(await page.evaluate(() => t("calcDemoBadge")));
      await expect(output.locator(".calc-next-step")).toContainText(await page.evaluate(() => t("calcNextStepLabel")));
      await expect(output.locator("xpath=following-sibling::div[contains(@class, 'calc-copy-row')]")
        .locator("[data-calc-action='copy']")).toBeVisible();
    }

    await page.waitForTimeout(350);
    expect(await page.evaluate(() => localStorage.getItem("doa_nexus_player_state_v2"))).toBe(savedBefore);
  });

  test("calculator scenarios retain distinct snapshots across recalculation and reload", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await page.evaluate(() => {
      sessionStorage.removeItem("doa_calc_scenarios_v1:bagOut");
      openTab("events");
      openEventSub("ev-bag");
    });
    const card = calculatorCard(page, "bagOut");
    await card.locator("[data-calc-scenario-capture='A']").click();
    await expect(card.locator("[data-calc-scenario-slot='A']")).toHaveCount(0);
    await card.locator("[data-calc-action='demo']").click();
    await card.locator("[data-calc-scenario-capture='A']").click();
    const slotA = card.locator("[data-calc-scenario-slot='A']");
    await expect(slotA).not.toBeEmpty();
    const first = await slotA.innerText();
    await page.locator("[data-calc-demo-field='m1']").fill("20");
    await card.locator("[data-calc-scenario-capture='B']").click();
    const slotB = card.locator("[data-calc-scenario-slot='B']");
    await expect(slotB).not.toBeEmpty();
    expect(await slotB.innerText()).not.toBe(first);
    await expect.poll(() => slotA.innerText()).toBe(first);
    await expect(card.locator("[data-calc-scenario-comparison]")).toBeVisible();
    await expect(card.locator("[data-calc-scenario-delta]")).toHaveCount(0);
    await expect(card.locator("[data-calc-scenario-capture='A']")).toHaveCount(1);
    await expect(card.locator("[data-calc-scenario-capture='B']")).toHaveCount(1);
    const second = await slotB.innerText();

    await prepareAndLogin(page);
    await page.evaluate(() => { openTab("events"); openEventSub("ev-bag"); });
    await expect.poll(() => card.locator("[data-calc-scenario-slot='A']").innerText()).toBe(first);
    await expect.poll(() => card.locator("[data-calc-scenario-slot='B']").innerText()).toBe(second);
    await expect(card.locator("[data-calc-scenario-capture='A']")).toHaveCount(1);
  });

  test("scenario capture rejects stale results and profile reset clears snapshots only", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await page.evaluate(() => {
      sessionStorage.setItem("unrelated-test-key", "keep");
      openTab("tactics");
    });
    const card = calculatorCard(page, "healOut");
    await card.locator("button[onclick='calcHeal()']").click();
    await expect(page.locator("#healOut")).toBeVisible();
    await card.locator("[data-calc-scenario-capture='A']").click();
    await expect(card.locator("[data-calc-scenario-slot='A']")).toHaveCount(1);
    await page.locator("#wTotal").fill("130000");
    await card.locator("[data-calc-scenario-capture='B']").click();
    await expect(card.locator("[data-calc-scenario-slot='B']")).toHaveCount(0);
    await card.locator("button[onclick='calcHeal()']").click();
    await card.locator("[data-calc-scenario-capture='B']").click();
    await expect(card.locator("[data-calc-scenario-slot='B']")).toHaveCount(1);
    await page.evaluate(() => openTab("events"));
    await page.click("#stateResetBtn");
    await page.click("#resetDialog [data-i18n='resetConfirmProceed']");
    expect(await page.evaluate(() => sessionStorage.getItem("doa_calc_scenarios_v1:healOut"))).toBeNull();
    expect(await page.evaluate(() => sessionStorage.getItem("unrelated-test-key"))).toBe("keep");
    await expect(card.locator("[data-calc-scenario-slot]")).toHaveCount(0);
  });

  test("troop scenarios reject results made stale by backpack speedups", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await page.evaluate(() => openTab("tactics"));
    const card = calculatorCard(page, "troopOut");
    await card.locator("button[onclick='calcTroops()']").click();
    await card.locator("[data-calc-scenario-capture='A']").click();
    await expect(card.locator("[data-calc-scenario-slot='A']")).toHaveCount(1);
    await page.evaluate(() => { openTab("events"); openEventSub("ev-bag"); });
    await page.locator("#sp1m").fill("20");
    await page.evaluate(() => openTab("tactics"));
    await card.locator("[data-calc-scenario-capture='B']").click();
    await expect(card.locator("[data-calc-scenario-slot='B']")).toHaveCount(0);
    await card.locator("button[onclick='calcTroops()']").click();
    await card.locator("[data-calc-scenario-capture='B']").click();
    await expect(card.locator("[data-calc-scenario-slot='B']")).toHaveCount(1);
    const snapshot = await page.evaluate(() => JSON.parse(sessionStorage.getItem("doa_calc_scenarios_v1:troopOut")).B);
    expect(snapshot.inputs.some(input => input.label.includes("1m") && input.value === "20")).toBe(true);
  });

  test("advanced calculator fields stay available for War Academy and charm results", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await page.click(".tabs .tab[data-section='events']");
    await page.click("button[onclick=\"openEventSub('ev-academy', this)\"]");

    const academyRows = page.locator("#academyTechRows .tech-row");
    await expect(academyRows).toHaveCount(30);
    const academyDetails = page.locator("#ev-academy details.ux-advanced").last();
    await expect(academyDetails).not.toHaveAttribute("open", "");
    await academyDetails.locator("summary").click();
    await expect(academyRows.first()).toBeVisible();
    await academyDetails.locator("summary").click();
    await page.locator("#ev-academy button[onclick='calcWarAcademy()']").click();
    await expect(page.locator("#academyOut")).toBeVisible();
    expect(await page.locator("#academyOut").innerText()).not.toMatch(/NaN|undefined|null/);

    await page.click(".tabs .tab[data-section='optimizer']");
    await page.click("button[onclick=\"openSubTab('opt-charms', this)\"]");
    const charmLevels = page.locator("#opt-charms details.ux-advanced");
    await expect(charmLevels).not.toHaveAttribute("open", "");
    await charmLevels.locator("summary").click();
    for (const input of await page.locator("#opt-charms input[id^='ch_']").all()) {
      await input.fill("4");
    }
    await page.locator("#cGuides").fill("100000");
    await page.locator("#cDesigns").fill("100000");
    await page.locator("#cSecrets").fill("1000");
    await charmLevels.locator("summary").click();
    await page.locator("#opt-charms button[onclick='calcGovCharms()']").click();
    await expect(page.locator("#govOut")).toBeVisible();
    expect(await page.locator("#govOut").innerText()).not.toMatch(/NaN|undefined|null/);
  });

  test("tactical dock and KvK timeline retain their visual states", async ({ page }) => {
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await prepareAndLogin(page, { freshProfile: true });
      const tabs = page.locator(".primary-nav .tab");
      await expect(tabs).toHaveCount(4);
      for (let i = 0; i < 4; i++) {
        expect(await tabs.nth(i).evaluate(element => getComputedStyle(element, "::before").maskImage)).not.toBe("none");
      }
      await tabs.nth(3).click();
      await expect(tabs.nth(3)).toHaveClass(/active/);
      const row = page.locator("#kvkPlanDone1").locator("..").locator("..");
      const before = await row.evaluate(element => getComputedStyle(element).borderInlineStartColor);
      await page.check("#kvkPlanDone1");
      await expect(page.locator("#kvkTrackerSummary")).toContainText("1/5");
      await expect.poll(() => row.evaluate(element => getComputedStyle(element).borderInlineStartColor)).not.toBe(before);
      await assertNoHorizontalOverflow(page, `tactical dock ${viewport.name}`);
      await expect(page.locator("#appScreen")).toBeVisible();
    }
  });

  test("Mini-Andrzej uses entered stock and distinguishes demo data", async ({ page }) => {
    test.setTimeout(120000);
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.evaluate(() => localStorage.clear()).catch(() => {});
      await prepareAndLogin(page);
      await page.click("#advisorToggle");
      await expect(page.locator("#advisorToggle")).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator("#advisorProfileMode")).toHaveText("No player profile");
      const layout = await page.evaluate(() => {
        const toggle = document.querySelector("#advisorToggle").getBoundingClientRect();
        const nav = document.querySelector(".primary-nav").getBoundingClientRect();
        const panel = document.querySelector("#miniAndrzej");
        return { toggleBottom: toggle.bottom, navTop: nav.top, panelFits: panel.scrollWidth <= panel.clientWidth };
      });
      if (viewport.name === "mobile") expect(layout.toggleBottom).toBeLessThanOrEqual(layout.navTop);
      expect(layout.panelFits).toBe(true);
      if (viewport.name === "mobile") {
        for (const size of [
          { width: 375, height: 812 }, { width: 390, height: 844 },
          { width: 412, height: 915 }, { width: 1280, height: 800 }
        ]) {
          await page.setViewportSize(size);
          for (const expanded of ["true", "false"]) {
            const hitTarget = await page.locator("#advisorToggle").evaluate(button => {
              const rect = button.getBoundingClientRect();
              const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
              return {
                width: rect.width, height: rect.height,
                inViewport: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
                receivesPointer: hit === button || button.contains(hit),
                expanded: button.getAttribute("aria-expanded")
              };
            });
            expect(hitTarget.width).toBeGreaterThanOrEqual(44);
            expect(hitTarget.height).toBeGreaterThanOrEqual(44);
            expect(hitTarget.inViewport).toBe(true);
            expect(hitTarget.receivesPointer).toBe(true);
            expect(hitTarget.expanded).toBe(expanded);
            await page.click("#advisorToggle");
          }
        }
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
      }
      for (const [topic, snippet] of [["formation", "10/10/80"], ["joiners", "four joiners"], ["ocr", "screenshots"], ["healing", "97 seconds"]]) {
        await page.click(`.tabs .tab[data-section="${topic === "joiners" || topic === "ocr" ? "tactics" : "audit"}"]`);
        await page.locator(`#miniAndrzej [onclick="showAdvisorTopic('${topic}')"]:visible`).click();
        await expect(page.locator("#advisorResult")).toContainText(snippet);
      }
      const suggestion = new URL(await page.locator(".advisor-suggest").getAttribute("href"));
      expect(suggestion.searchParams.get("title")).toBe("Advisor suggestion");
      expect(suggestion.searchParams.get("body")).toBe("Suggestion:\n\nExpected benefit:");
      expect([...suggestion.searchParams.keys()].sort()).toEqual(["body", "title"]);
      expect(suggestion.hash).toBe("");
      await page.locator("#advisorCheck").click();
      await expect(page.locator("#advisorResult")).toContainText("Enter a valid");
      await page.click("#advisorToggle");
      await page.click(".tabs .tab[data-section='events']");
      await page.click("#tab-events .subtab[onclick*=\"ev-tg\"]");
      await ensureDetailsOpen(detailsForInput(page, "tgOwned"));
      await page.locator("#tgOwned").fill("2000");
      await page.click(".tabs .tab[data-section='audit']");
      await page.click("#advisorToggle");
      await expect(page.locator("#advisorResult")).toContainText("8,324");
      await expect(page.locator("#advisorResult")).toContainText("collect the missing");
      await page.click("#advisorToggle");
      await page.click(".tabs .tab[data-section='events']");
      await ensureDetailsOpen(detailsForInput(page, "tgOwned"));
      await page.locator("#tgOwned").fill("10324");
      await page.click(".tabs .tab[data-section='audit']");
      await page.click("#advisorToggle");
      await expect(page.locator("#advisorResult")).toContainText("missing 0");
      await expect(page.locator("#advisorResult")).toContainText("prerequisites");
      for (const lang of ["pl", "en", "de", "fr", "es", "pt", "it", "ru", "tr", "ar", "id", "ko", "ja", "zh"]) {
        await page.selectOption("#langSelect", lang);
        await expect(page.locator("html")).toHaveAttribute("lang", lang);
        await expect(page.locator("#advisorResult")).not.toContainText("advisorResult");
        await expect(page.locator("#advisorCheck")).not.toHaveText("advisorCheck");
        await assertNoHorizontalOverflow(page, `advisor ${lang} ${viewport.name}`);
        await assertNoNaNOrUndefined(page, `advisor ${lang}`);
      }
      await page.selectOption("#langSelect", "en");
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await page.click("#advisorToggle");
      await page.click("#profileWelcome [data-i18n='demoProfileLoad']");
      await page.click("#advisorToggle");
      await expect(page.locator("#advisorResult")).toContainText("Demo");
      await expect(page.locator("#advisorProfileMode")).toContainText("Demo");
      await page.click("#advisorToggle");
      await page.click("#manualProfileShortcut");
      await page.locator("#audPower").fill("42");
      await page.click("#advisorToggle");
      await expect(page.locator("#advisorProfileMode")).toHaveText("Player data · saved locally");
      await page.click("#advisorToggle");
      await page.click(".tabs .tab[data-section='events']");
      await page.click("#stateResetBtn");
      await page.click("#resetDialog [data-i18n='resetConfirmProceed']");
      await page.click(".tabs .tab[data-section='audit']");
      await page.click("#advisorToggle");
      await expect(page.locator("#advisorResult")).toContainText("Enter a valid");
      await page.click("#advisorToggle");
      await expect(page.locator("#appScreen")).toBeVisible();
    }
  });

  test("Mini-Andrzej loads and responds under slow LTE", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "CDP network emulation requires Chromium");
    test.setTimeout(120000);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false, latency: 150, downloadThroughput: 400 * 1024 / 8, uploadThroughput: 200 * 1024 / 8,
      connectionType: "cellular4g"
    });
    await prepareAndLogin(page);
    const requests = [];
    page.on("request", request => requests.push(request.url()));
    await page.click("#advisorToggle");
    await page.click("#advisorCheck");
    await expect(page.locator("#advisorResult")).toContainText("Enter a valid");
    await page.click("#advisorToggle");
    await page.click(".tabs .tab[data-section='events']");
    await page.click("#tab-events .subtab[onclick*=\"ev-tg\"]");
    await ensureDetailsOpen(detailsForInput(page, "tgOwned"));
    await page.locator("#tgOwned").fill("2000");
    await page.click(".tabs .tab[data-section='audit']");
    await page.click("#advisorToggle");
    await page.click("#advisorCheck");
    await expect(page.locator("#advisorResult")).toContainText("8,324");
    expect(requests).toEqual([]);
    await assertNoHorizontalOverflow(page, "slow LTE advisor");
    await cdp.detach();
  });

  test("Mini-Andrzej routes local questions and estimates only confirmed saved healing data", async ({ page }) => {
    test.setTimeout(90000);
    await prepareAndLogin(page);
    await page.click("#advisorToggle");
    const questions = {
      en: "How do I heal?", pl: "Jak leczyć?", de: "Wie heile ich?", fr: "Comment soigner ?",
      es: "¿Cómo curar?", pt: "Como curar?", it: "Come curare?", ru: "Как лечить?",
      tr: "Nasıl iyileştiririm?", ar: "كيف اعالج؟", id: "Cara menyembuhkan?",
      ko: "어떻게 치료하나요?", ja: "治療方法", zh: "如何治疗"
    };
    for (const [lang, question] of Object.entries(questions)) {
      await page.selectOption("#langSelect", lang);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await page.locator("#advisorQuestion").fill("xyz unsupported pvp xyz");
      await page.locator("#advisorQuestion").press("Enter");
      await expect(page.locator("#advisorResult")).toHaveText(await page.evaluate(() => t("advisorUnknown")));
      await page.locator("#advisorQuestion").fill(question);
      await page.locator("#advisorQuestion").press("Enter");
      await expect.poll(() => page.evaluate(() => advisorTopic)).toBe("healing");
      await expect(page.locator("#advisorResult")).toHaveText(await page.evaluate(() => t("advisorHealing") + " " + t("advisorHealingMissing")));
      await assertNoHorizontalOverflow(page, `advisor question ${lang}`);
    }
    await page.selectOption("#langSelect", "en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.locator("#advisorQuestion").fill("What is the weather in PvP?");
    await page.locator("#advisorQuestion").press("Enter");
    await expect(page.locator("#advisorResult")).toHaveText(await page.evaluate(() => t("advisorUnknown")));
    await page.locator("#advisorQuestion").fill("What is the SvS formation?");
    await page.locator("#advisorQuestion").press("Enter");
    await expect(page.locator("#advisorResult")).toContainText("50/20/30");
    await expect(page.locator("#advisorResult")).toContainText("60/20/20");
    await expect(page.locator("#advisorResult")).toContainText("no separate documented");
    await page.locator("#advisorQuestion").fill("What gear should I upgrade?");
    await page.locator("#advisorQuestion").press("Enter");
    await expect(page.locator("#advisorResult")).toContainText("not proven combat-stat gains");
    await page.click("#advisorToggle");
    await page.click(".tabs .tab[data-section='tactics']");
    await ensureDetailsOpen(calculatorAdvancedDetails(page, "healOut").first());
    await page.locator("#wTotal").fill("10000");
    await page.locator("#hSpeed").fill("100");
    await page.locator("#hHelps").fill("20");
    await expect.poll(() => page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem("doa_nexus_player_state_v2") || "{}");
      return state.preferences?.advisorHealingConfirmed?.length;
    })).toBe(3);
    await prepareAndLogin(page);
    expect(await page.locator("#advisorQuestion").inputValue()).toBe("");
    await page.click("#advisorToggle");
    await page.locator("#miniAndrzej [onclick=\"showAdvisorTopic('healing')\"]:visible").click();
    await expect(page.locator("#advisorResult")).toContainText("10,000 wounded");
    await expect(page.locator("#advisorResult")).toContainText("1,212 troops");
    await expect(page.locator("#advisorResult")).toContainText("9 batches");
    await expect(page.locator("#advisorResult")).toContainText("97 seconds");
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("doa_nexus_player_state_v2")));
    expect(stored.fields.advisorQuestion).toBeUndefined();
    await assertNoNaNOrUndefined(page, "advisor saved healing");
    await page.click("#advisorToggle");
    await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem("doa_nexus_player_state_v2"));
      state.fields.hHelps.value = "10";
      localStorage.setItem("doa_nexus_player_state_v2", JSON.stringify(state));
      document.getElementById("hHelps").value = "10";
    });
    await page.click("#advisorToggle");
    await expect(page.locator("#advisorResult")).toContainText("606 troops");
    await page.click("#advisorToggle");
    await page.click(".tabs .tab[data-section='tactics']");
    await ensureDetailsOpen(calculatorAdvancedDetails(page, "healOut").first());
    await page.locator("#hHelps").fill("0");
    await expect.poll(() => page.evaluate(() =>
      JSON.parse(localStorage.getItem("doa_nexus_player_state_v2")).fields.hHelps.value)).toBe("0");
    await page.click("#advisorToggle");
    await page.locator("#miniAndrzej [onclick=\"showAdvisorTopic('healing')\"]:visible").click();
    await expect(page.locator("#advisorResult")).toContainText("No personalized estimate yet");
    await page.click("#advisorToggle");
    await page.click(".tabs .tab[data-section='audit']");
    await page.click("#profileWelcome [data-i18n='demoProfileLoad']");
    await page.click(".tabs .tab[data-section='tactics']");
    await ensureDetailsOpen(calculatorAdvancedDetails(page, "healOut").first());
    await page.locator("#wTotal").fill("4000");
    await page.locator("#hSpeed").fill("150");
    await expect(page.locator("#hHelps")).toBeVisible();
    await page.locator("#hHelps").fill("15");
    await expect.poll(() => page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem("doa_nexus_player_state_v2"));
      return state.profileMode === "demo" && state.preferences.advisorHealingConfirmed.length === 3;
    })).toBe(true);
    await prepareAndLogin(page);
    await page.click("#advisorToggle");
    await page.locator("#miniAndrzej [onclick=\"showAdvisorTopic('healing')\"]:visible").click();
    await expect(page.locator("#advisorResult")).toContainText("Demo · sample data");
    await expect(page.locator("#advisorResult")).toContainText("4,000 wounded");
    await page.click("#advisorToggle");
    await page.locator("#audPower").fill("42");
    await expect.poll(() => page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem("doa_nexus_player_state_v2"));
      return state.profileMode === "user" && state.preferences.advisorHealingConfirmed.length === 0;
    })).toBe(true);
    await page.click("#advisorToggle");
    await expect(page.locator("#advisorResult")).toContainText("No personalized estimate yet");
  });

  test("rally sync defaults, editable codes, short orders, and four-player callout work", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await page.click(".tabs .tab[data-section='tactics']");
    await expect(page.locator("#rallyRatioInfantry")).toHaveValue("10");
    await expect(page.locator("#rallyRatioCavalry")).toHaveValue("10");
    await expect(page.locator("#rallyRatioArchers")).toHaveValue("80");
    await expect(page.locator("#rallySyncHero1")).toHaveValue("Amane");
    await expect(page.locator("#rallySyncHero2")).toHaveValue("Yeonwoo");
    await expect(page.locator("#rallySyncHero3")).toHaveValue("Chenko");

    await page.locator("#rallySyncCustomize summary").click();
    await page.locator("#rallyRatioInfantry").fill("20");
    await page.locator("#rallyRatioCavalry").fill("30");
    await page.locator("#rallyRatioArchers").fill("50");
    await page.selectOption("#rallySyncHero1", "Amane");
    await page.evaluate(() => {
      history.replaceState({}, "", "/?preview=1");
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: async value => { window.__copiedRallySync = value; } }
      });
    });
    await page.locator("#rallySyncCopyCode").click();
    await expect.poll(() => page.evaluate(() => window.__copiedRallySync)).toContain("?preview=1");
    const sharedUrl = await page.evaluate(() => window.__copiedRallySync);
    const sharedCode = new URL(sharedUrl).searchParams.get("rally");
    expect(sharedCode).toMatch(/^RLY1:/);
    const sharedPage = await page.context().newPage();
    await sharedPage.goto(sharedUrl);
    await expect.poll(() => sharedPage.evaluate(() => window.__appReady)).toBe(true);
    await expect(sharedPage.locator("#rallyRatioInfantry")).toHaveValue("20");
    await expect(sharedPage.locator("#rallyRatioCavalry")).toHaveValue("30");
    await expect(sharedPage.locator("#rallyRatioArchers")).toHaveValue("50");
    await sharedPage.close();

    await page.click(".tabs .tab[data-section='audit']");
    await page.locator("#tacticalGoalSelector [data-tactical-mode='solo']").click();
    await page.click(".tabs .tab[data-section='tactics']");
    await page.locator("#rallySyncLoadInput").fill(sharedUrl);
    await page.locator("#rallySyncLoad").click();
    await expect(page.locator("#wargameCombatMode")).toHaveValue("bear");
    await expect(page.locator("#rallyRatioInfantry")).toHaveValue("20");
    await expect(page.locator("#rallyRatioCavalry")).toHaveValue("30");
    await expect(page.locator("#rallyRatioArchers")).toHaveValue("50");
    await expect(page.locator("#rallySyncStatus")).toContainText(
      await page.evaluate(() => t("rallySyncLoaded"))
    );

    await page.click(".tabs .tab[data-section='audit']");
    await page.locator("#rallySyncCopyChat").click();
    const chatOrder = await page.evaluate(() => window.__copiedRallySync);
    expect(Array.from(chatOrder).length).toBeLessThan(240);
    await expect(page.locator("#rallySyncCopyDiscord")).toBeDisabled();
    await expect(page.locator("#rallySyncCopyDiscord")).toBeHidden();
    await page.evaluate(() => {
      window.__spokenRallyOrder = null;
      window.SpeechSynthesisUtterance = class {
        constructor(text) { this.text = text; }
      };
      Object.defineProperty(window, "speechSynthesis", {
        configurable: true,
        value: {
          cancel() {},
          speak(utterance) { window.__spokenRallyOrder = { text: utterance.text, lang: utterance.lang }; }
        }
      });
    });
    await page.locator("#rallySyncSpeak").click();
    await expect.poll(() => page.evaluate(() => window.__spokenRallyOrder?.lang)).toBe("en");

    await page.click(".tabs .tab[data-section='tactics']");
    await page.locator("#rallySyncLoadInput").fill("RLY1:!");
    await page.locator("#rallySyncLoad").click();
    await expect(page.locator("#rallySyncStatus")).toContainText(
      await page.evaluate(() => t("rallySyncInvalid"))
    );
  });

  test("hero guide, upgrade priorities, and rally callout work on mobile and desktop", async ({ page }) => {
    test.setTimeout(120000);
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await prepareAndLogin(page, { freshProfile: true });
      await page.click(".tabs .tab[data-section='optimizer']");

      await page.selectOption("#heroMetaGeneration", "g1");
      await page.selectOption("#heroMetaRole", "joiner");
      await expect(page.locator("#heroMetaList")).toContainText("Chenko");
      await expect(page.locator("#heroMetaList")).toContainText(
        await page.evaluate(() => t("bearFirstSlotOnly"))
      );
      await page.selectOption("#heroMetaTroop", "archer");
      await expect(page.locator("#heroMetaList")).toContainText("Amane");
      await expect(page.locator("#heroMetaList")).not.toContainText("Chenko");
      await page.selectOption("#heroMetaTroop", "all");
      await page.locator("#heroMetaApplyBtn").click();
      await expect(page.locator("#tab-tactics")).toBeVisible();
      await expect(page.locator("#bearGen")).toHaveValue("g1");
      await expect(page.locator("#bearRole")).toHaveValue("joiner");

      await page.locator("#rallyCalloutDetails summary").click();
      await page.locator("#rallyTarget").fill("North Gate · Wave 2");
      await page.locator("#rallyImpact").fill("2030-05-10T12:00");
      await page.locator("#rallyTravelSeconds").fill("300");
      await page.locator("#rallyLeader").fill("Leader");
      for (let index = 1; index <= 4; index++) {
        await page.locator(`#rallyJoiner${index}`).fill(`Joiner ${index}`);
      }
      await page.evaluate(() => {
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: { writeText: async value => { window.__copiedRallyCallout = value; } }
        });
      });
      await page.locator(".rally-coordinator button[onclick='generateRallyCallout()']").click();
      await expect(page.locator("#rallyCalloutOut")).toBeVisible();
      await expect(page.locator("#rallyCalloutText")).toHaveValue(/North Gate · Wave 2/);
      await expect(page.locator("#rallyCalloutText")).toHaveValue(/Joiner 4/);
      await page.locator(".rally-coordinator button[onclick='copyRallyCallout()']").click();
      await expect.poll(() => page.evaluate(() => window.__copiedRallyCallout)).toContain("North Gate · Wave 2");
      await expect(page.locator("#toastRegion")).toContainText(/callout copied/i);
      await page.locator("#rallyImpact").fill("");
      await page.locator(".rally-coordinator button[onclick='generateRallyCallout()']").click();
      await expect(page.locator("#rallyCalloutText")).toHaveClass(/danger/);
      await expect(page.locator("#rallyCalloutText")).toHaveValue(
        await page.evaluate(() => t("rallyCalloutError"))
      );

      await page.click(".tabs .tab[data-section='optimizer']");
      await page.click("#tab-optimizer .subtab[onclick*=\"opt-govgear\"]");
      await page.locator("#opt-govgear details.ux-advanced").first().locator("summary").click();
      await page.selectOption("#chiefGearSlot1", "green");
      await page.selectOption("#chiefGearSlot2", "blue");
      await page.selectOption("#chiefGearSlot3", "purple");
      await page.selectOption("#chiefGearSlot4", "purple1");
      await page.selectOption("#chiefGearSlot5", "gold");
      await page.selectOption("#chiefGearSlot6", "red");
      await page.locator("#opt-govgear details.ux-advanced").last().locator("summary").click();
      await page.locator("#ggSatin").fill("500000");
      await page.locator("#ggThreads").fill("5000");
      await page.locator("#ggVision").fill("5000");
      await expect.poll(() => page.evaluate(() => {
        const state = JSON.parse(localStorage.getItem("doa_nexus_player_state_v2") || "{}");
        return state.fields?.chiefGearSlot6?.value;
      })).toBe("red");
      await page.click("#tab-optimizer .subtab[onclick*=\"opt-charms\"]");
      await page.locator("#opt-charms details.ux-advanced summary").click();
      for (const type of ["inf", "arc", "cav"]) {
        for (let slot = 1; slot <= 6; slot++) {
          await page.locator(`#ch_${type}_${slot}`).fill("4");
        }
      }
      await page.locator("#cGuides").fill("50000");
      await page.locator("#cDesigns").fill("50000");
      await page.locator("#cSecrets").fill("5000");
      await page.locator("#opt-charms button[onclick='calcGovCharms()']").click();
      await expect(page.locator("#govOut .optimizer-roi-item")).toHaveCount(6);
      await expect(page.locator("#govOut")).toContainText("Where to spend next");
      await expect(page.locator("#govOut .optimizer-roi-item.gear-roi-item")).toHaveCount(3);
      await expect(page.locator("#govOut .chief-gear-snapshot > div")).toHaveCount(6);
      await expect(page.locator("#govOut .chief-gear-snapshot")).toContainText("Red");
      await expect(page.locator("#govOut .gear-roi-item .badge.ready")).toHaveText([
        "Ready to upgrade", "Ready to upgrade", "Ready to upgrade"
      ]);
      await page.locator("#ch_inf_1").fill("");
      await page.locator("#opt-charms button[onclick='calcGovCharms()']").click();
      await expect(page.locator("#govOut")).toContainText(
        await page.evaluate(() => t("optimizerMissingLevels"))
      );
      await assertNoHorizontalOverflow(page, `new player tools ${viewport.name}`);
      await assertNoNaNOrUndefined(page, `new player tools ${viewport.name}`);
    }
  });

  test("empty profile stays empty until demo is explicitly loaded", async ({ page }) => {
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await prepareAndLogin(page, { freshProfile: true });

      await expect(page.locator(".tabs .tab")).toHaveCount(4);
      await expect(page.locator("#profileModeBadge")).toHaveText("No player profile");
      await expect(page.locator("#profileWelcome")).toBeVisible();
      await expect(page.locator("#audNick")).toHaveValue("");
      await expect(page.locator("#audPower")).toHaveValue("");
      await expect(page.locator("#auditDashboard")).toBeHidden();
      const sectionText = await page.locator("#appScreen .sec").allInnerTexts();
      expect(sectionText.join(" ").toLowerCase()).not.toContain("legal notice");
      expect(sectionText.join(" ").toLowerCase()).not.toContain("legal disclaimer");
      expect(sectionText.join(" ")).not.toContain("DOA_Warrior");
      await assertNoHorizontalOverflow(page, `empty ${viewport.name}`);

      await page.click("#profileWelcome [data-i18n='demoProfileLoad']");
      await expect(page.locator("#profileModeBadge")).toHaveText("Demo · sample data");
      await expect(page.locator("#audNick")).toHaveValue("Demo Commander");
      await expect(page.locator("#auditDashboard")).toBeVisible();
      const savedMode = await page.evaluate(() =>
        JSON.parse(localStorage.getItem("doa_nexus_player_state_v2")).profileMode
      );
      expect(savedMode).toBe("demo");
      await page.evaluate(() => {
        localStorage.clear();
        sessionStorage.clear();
      });

    }
  });

  test("analysis example is labeled and advisor topics expose their selection", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await expect(page.locator("#auditLoadDemo")).toBeVisible();
    await page.locator("#auditLoadDemo").click();
    await expect(page.locator("#auditLoadDemo")).toBeHidden();
    await expect(page.locator("#auditDemoNotice")).toHaveText("Demo · sample data");
    await expect(page.locator("#auditDashboard")).toBeVisible();
    await expect(page.locator("#auditShareText")).toHaveValue(/^Demo · sample data\n/);
    await expect(page.locator("#profileNextStepText")).not.toBeEmpty();
    await expect(page.locator("#battleStatusFurnace")).toHaveText("30");
    await page.locator("#downloadCommanderCard").click();
    const commanderDialog = page.locator("#commanderCardModal");
    await expect(commanderDialog).toBeVisible();
    await expect(commanderDialog).toHaveRole("dialog");
    expect(await commanderDialog.evaluate(dialog => dialog.matches(":modal"))).toBe(true);
    await expect(page.locator("#commanderCardAccessibleSummary")).toContainText("Demo");
    await expect(page.locator("#commanderCardCanvas")).toHaveAttribute("width", "2400");
    await expect(page.locator("#commanderCardCanvas")).toHaveAttribute("height", "1260");
    const download = page.waitForEvent("download");
    await page.locator("#commanderCardDownload").click();
    const downloadedCard = await download;
    expect(downloadedCard.suggestedFilename()).toBe("titan-nexus-commander-card.png");
    const png = fs.readFileSync(await downloadedCard.path());
    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
    await page.evaluate(() => {
      Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
      Object.defineProperty(navigator, "share", { configurable: true, value: async ({ files }) => {
        const image = await createImageBitmap(files[0]);
        window.__sharedCard = { type: files[0].type, width: image.width, height: image.height };
        image.close();
      } });
    });
    await page.locator("#commanderCardShare").click();
    await expect.poll(() => page.evaluate(() => window.__sharedCard)).toEqual({
      type: "image/png", width: 1200, height: 630
    });
    await page.evaluate(() => {
      Object.defineProperty(navigator, "canShare", { configurable: true, value: () => false });
    });
    const fallbackDownload = page.waitForEvent("download");
    await page.locator("#commanderCardShare").click();
    expect((await fallbackDownload).suggestedFilename()).toBe("titan-nexus-commander-card.png");
    await page.keyboard.press("Escape");
    await expect(commanderDialog).toBeHidden();
    await expect(page.locator("#downloadCommanderCard")).toBeFocused();
    await page.click("#advisorToggle");
    await ensureDetailsOpen(page.locator("#miniAdvisorTools"));
    await expect(page.locator("#wargamePlan")).toContainText("Day 7:");
    await expect(page.locator("#wargamePlan")).toContainText("not verified universal meta");
    await page.selectOption("#wargameStage", "tg58");
    await page.selectOption("#wargameProfile", "leader");
    await expect(page.locator("#wargamePlan")).toContainText("TG5–TG8");
    await expect(page.locator("#wargamePlan")).toContainText("four rally joiners");
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        writeText: async text => { window.__copiedWargamePlan = text; }
      } });
    });
    await page.locator("#wargameCopy").click();
    await expect.poll(() => page.evaluate(() => window.__copiedWargamePlan)).toContain("Day 7:");
    const healing = page.locator("#advisorTopics [data-advisor-tab='audit'][onclick=\"showAdvisorTopic('healing')\"]");
    await healing.click();
    await expect(healing).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#advisorTopics [data-advisor-tab='audit'][onclick=\"showAdvisorTopic('t11')\"]"))
      .toHaveAttribute("aria-pressed", "false");
  });

  test("reset removes an open commander card and its profile summary", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    await page.locator("#auditLoadDemo").click();
    await page.locator("#downloadCommanderCard").click();
    await expect(page.locator("#commanderCardModal")).toBeVisible();
    await expect(page.locator("#commanderCardAccessibleSummary")).toContainText("Demo");
    await page.evaluate(() => resetPlayerState());
    await expect(page.locator("#commanderCardModal")).toHaveCount(0);
    await expect(page.locator("#commanderCardAccessibleSummary")).toHaveCount(0);
    await expect(page.locator("#appScreen")).toBeVisible();
    expect(await page.evaluate(() => !document.activeElement || document.activeElement.isConnected)).toBe(true);
  });

  test("OCR pre-validation detects low resolution, darkness, and flat contrast locally", async ({ page }) => {
    await prepareAndLogin(page, { freshProfile: true });
    const results = await page.evaluate(async () => {
      const makeImage = async (width, height, color) => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, width, height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
        return new File([blob], "quality.png", { type: "image/png" });
      };
      return [
        await prevalidateImageForOCR(await makeImage(100, 100, "#777")),
        await prevalidateImageForOCR(await makeImage(400, 300, "#111")),
        await prevalidateImageForOCR(await makeImage(400, 300, "#777"))
      ];
    });
    expect(results).toEqual(["ocrLowResolution", "ocrLowBrightness", "ocrLowContrast"]);
  });

  test("project source has no system alert calls", async () => {
    const root = path.resolve(__dirname, "..");
    const sourceFiles = [
      path.join(root, "index.html"),
      ...["js", "partials"].flatMap(folder =>
        fs.readdirSync(path.join(root, folder))
          .filter(file => /\.(?:js|html)$/.test(file))
          .map(file => path.join(root, folder, file))
      )
    ];
    const calls = sourceFiles.flatMap(file => {
      const content = fs.readFileSync(file, "utf8");
      return /\b(?:window\.)?alert\s*\(/.test(content) ? [path.relative(root, file)] : [];
    });
    expect(calls).toEqual([]);
  });

  test("OCR with no recognized values opens the manual editor and explains what to upload", async ({ page }) => {
    await prepareAndLogin(page);
    await page.evaluate(() => {
      window.Tesseract = {
        createWorker: async () => ({
          recognize: async () => ({ data: { text: "A hero portrait with no visible numbers" } }),
          terminate: async () => {}
        })
      };
    });

    await page.setInputFiles("#multiImgInput", {
      name: "hero-portrait.png",
      mimeType: "image/png",
      buffer: pngSampleBuffer()
    });
    await expect(page.locator("#toastRegion")).toHaveText(
      "No stats detected on these screenshots — upload a stats, gear, or backpack screen, or enter values manually"
    );
    await expect(page.locator("#manualProfileEditor")).toBeVisible();
    await expect(page.locator("#profileModeBadge")).toHaveText("No player profile");
    await expect(page.locator("#auditDashboard")).toBeHidden();
  });

  test("Truegold, Hero Gear, healing splitter, and gift codes give actionable results", async ({ page }) => {
    await prepareAndLogin(page);

    await expect(page.locator("#bannerDisplay, [data-i18n='announcement']")).toHaveCount(0);
    await expect(page.locator("#resetCountdown")).toBeVisible();
    await expect(page.locator("#ocrLanguage")).toHaveValue("eng");
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: async value => { window.__copiedCode = value; } }
      });
    });
    const drawer = page.locator(".gift-codes-drawer");
    await expect(drawer).not.toHaveAttribute("open", "");
    await expect(page.locator("#giftCodesCount")).toHaveText("(3)");
    expect((await page.locator(".banner").boundingBox()).height).toBeLessThanOrEqual(54);
    await expect(page.locator("#announcementCodesDisplay .gift-code-item")).toHaveCount(3);
    await ensureDetailsOpen(drawer);
    const codes = page.locator("#announcementCodesDisplay .gift-code-item");
    expect((await codes.nth(0).boundingBox()).y).toBe((await codes.nth(1).boundingBox()).y);
    await assertNoHorizontalOverflow(page, "gift codes expanded");
    await page.locator("#announcementCodesDisplay .btn-sm").first().click();
    await expect.poll(() => page.evaluate(() => window.__copiedCode)).toBe("VIP777");
    await expect(page.locator("#announcementCodesDisplay .btn-sm").first()).toHaveText("Copied!");

    await page.evaluate(() => openTab("events"));
    await page.click("#tab-events .subtab[onclick*=\"ev-tg\"]");
    await ensureDetailsOpen(detailsForInput(page, "tgOwned"));
    await page.selectOption("#tgCur", "0");
    await page.selectOption("#tgTar", "1");
    await page.selectOption("#tgScope", "tc_only");
    await page.fill("#tgOwned", "500");
    await page.locator("#tab-events button[onclick='calcTruegold()']").click();
    await expect(page.locator("#tgOut")).toContainText("TC 30");
    await expect(page.locator("#tgOut")).toContainText("160");

    await page.evaluate(() => openTab("optimizer"));
    await page.fill("#budHam", "9");
    await page.fill("#budMit", "12");
    await page.locator("#tab-optimizer button[onclick='calcTop3Gear()']").click();
    await expect(page.locator("#top3Out")).toContainText("Mithril in backpack: 12");
    await expect(page.locator("#top3Out")).toContainText("1 more needed");

    await page.evaluate(() => openTab("tactics"));
    await ensureDetailsOpen(calculatorAdvancedDetails(page, "healOut").first());
    await page.fill("#wTotal", "10000");
    await page.fill("#hSpeed", "95");
    await page.fill("#hHelps", "28");
    await page.locator("#tab-troops button[onclick='calcHeal()']").click();
    await expect(page.locator("#healOut")).toContainText("7 batches");
    await expect(page.locator("#healOut")).toContainText("1,655");
    await expect(page.locator("#healOut")).toContainText("70");
  });

  for (const viewport of VIEWPORTS) {
    test(`player-driven full audit for ${viewport.name}`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "chromium", "Ten audyt uruchamia scenariusze viewportów wewnątrz jednego projektu.");
      test.setTimeout(180000);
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
      await prepareAndLogin(page, { freshProfile: true });
      await expect(page.locator(".tabs .tab")).toHaveCount(4);
      await expect(page.locator("#profileModeBadge")).toHaveText("No player profile");
      await expect(page.locator("#audNick")).toHaveValue("");
      await expect(page.locator("#auditDashboard")).toBeHidden();
      await expect(page.locator("#appScreen .sec")).toHaveCount(4);
      await expect(page.locator("#legalDialog")).not.toHaveAttribute("open");
      await expect(page.locator("#appScreen .sec").filter({ hasText: /legal notice|legal disclaimer/i })).toHaveCount(0);
      await assertNoHorizontalOverflow(page, `${viewport.name} first load`);
      await page.click(".site-footer .legal-link");
      await expect(page.locator("#legalDialog")).toBeVisible();
      await page.click("#legalDialog [data-i18n='dialogClose']");
      await expect(page.locator("#legalDialog")).not.toBeVisible();
      await page.click("#manualProfileShortcut");
      await page.locator("#audPower").fill("65.5");
      await expect.poll(async () => page.evaluate(() =>
        JSON.parse(localStorage.getItem("doa_nexus_player_state_v2"))?.fields?.audPower?.value
      )).toBe("65.5");
      await page.click(".tabs .tab[data-section='events']");
      await page.locator("#kSpeed").fill("15k");
      await page.locator("#tab-events button[onclick='calcKvk()']").click();
      await expect(page.locator("#kvkOut")).toBeVisible();
      await assertNoNaNOrUndefined(page, `${viewport.name} event calculator`);
      await walkTabsAndSubtabs(page, viewport);
      await cycleLanguages(page);
      await verifyStateControls(page);
      await page.click(".tabs .tab[data-section='audit']");
      if (viewport.name === "mobile") await verifyOcrFlow(page);
      await assertNoRawI18nKeys(page, `${viewport.name} final`);
      await assertNoHorizontalOverflow(page, `${viewport.name} final`);
      await assertNoNaNOrUndefined(page, `${viewport.name} final`);
      expect(consoleErrors, `${viewport.name}: console errors`).toEqual([]);
      expect(pageErrors, `${viewport.name}: uncaught page errors`).toEqual([]);
      await expect(page.locator("#appScreen")).toBeVisible();
      await page.evaluate(() => {
        localStorage.clear();
        sessionStorage.clear();
      });
    });
  }
  test("OCR maps Polish march capacity into the march calculator", async ({ page }) => {
    await prepareAndLogin(page);
    await page.evaluate(() => {
      window.Tesseract = {
        createWorker: async () => ({
          recognize: async () => ({ data: { text: "Dostępne wysłanie oddziałów 156 360" } }),
          terminate: async () => {}
        })
      };
    });
    await page.setInputFiles("#multiImgInput", {
      name: "march-capacity.png",
      mimeType: "image/png",
      buffer: pngSampleBuffer()
    });
    await expect(page.locator("#scanApplyVerified")).toBeVisible();
    await page.locator("#scanApplyVerified").click();
    await expect(page.locator("#mCap")).toHaveValue("156360");
  });

  test("Truegold and KvK planners calculate and save real player inputs", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "Planner behavior is exercised once in the Chromium audit.");
    await prepareAndLogin(page);
    await page.click(".tabs .tab[data-section='events']");
    await page.click("#tab-events .subtab[onclick*=\"ev-tg\"]");
    await ensureDetailsOpen(detailsForInput(page, "tgOwned"));
    await ensureDetailsOpen(detailsForInput(page, "tgDustOwned"));
    await expect(page.locator("#tgOwned + .quick-increment-chips button")).toHaveCount(6);
    await page.fill("#tgOwned", "100");
    await page.locator("#tgOwned + .quick-increment-chips button").filter({ hasText: "−" }).click();
    await expect(page.locator("#tgOwned")).toHaveValue("90");
    await page.locator("#tgOwned + .quick-increment-chips button").filter({ hasText: "+" }).first().click();
    await expect(page.locator("#tgOwned")).toHaveValue("100");
    await page.locator("#tgOwned + .quick-increment-chips button").filter({ hasText: "Reset" }).click();
    await expect(page.locator("#tgOwned")).toHaveValue("");
    await page.locator("#tgOwned + .quick-increment-chips button").filter({ hasText: "+1K" }).click();
    await expect(page.locator("#tgOwned")).toHaveValue("1000");
    await page.selectOption("#tgCur", "4");
    await page.selectOption("#tgTar", "6");
    await page.selectOption("#tgScope", "tc_only");
    await page.fill("#tgOwned", "5000");
    await page.fill("#ttgOwned", "45");
    await page.fill("#tgDustOwned", "13421");
    await page.selectOption("#tgTroopTypes", "1");
    await page.locator("#ev-tg .calc-optional summary").click();
    await page.fill("#tgHoursPerLevel", "2.5");
    await page.fill("#tgPowerPerLevel", "1000");
    await page.click("#tab-events button[onclick='calcTruegold()']");
    await expect(page.locator("#tgOut")).toContainText("3,525");
    await expect(page.locator("#tgOut")).toContainText("13,421");
    await expect(page.locator("#tgOut")).toContainText("5 h");
    await expect(page.locator("#tgOut")).toContainText("2,000");
    const formulaHelp = page.locator("#tgOut").locator("xpath=following-sibling::details[contains(@class,'calc-result-help')]");
    await formulaHelp.locator("summary").click();
    await expect(formulaHelp).toContainText("Choose current and target levels");

    await page.click("#tab-events .subtab[onclick*=\"ev-kvk\"]");
    await expect(page.locator("#kvkPlanPoints1")).toHaveAttribute("title", "Planned points");
    await page.fill("#kvkPlanPoints1", "3000");
    await page.fill("#kvkPlanPoints2", "5000");
    await page.check("#kvkPlanDone1");
    await page.check("#kvkPlanDone2");
    await expect(page.locator("#kvkTrackerSummary")).toContainText("2/5");
    await expect(page.locator("#kvkTrackerSummary")).toContainText("8,000");
    await expect.poll(async () => page.evaluate(() => {
      const fields = JSON.parse(localStorage.getItem("doa_nexus_player_state_v2"))?.fields;
      return fields?.kvkPlanDone1?.value === true &&
        fields?.kvkPlanPoints1?.value === "3000" &&
        fields?.tgDustOwned?.value === "13421";
    })).toBe(true);
  });

  test("V15 War Room, goal roadmap, speech briefing, and localized legal footer", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "V15 data and speech behavior is exercised once in the Chromium audit.");
    await prepareAndLogin(page, { freshProfile: true });
    await page.locator("#warRoom > summary").click();
    await page.click("#auditLoadDemo");
    await page.fill("#audNick", "Alpha");
    await page.fill("#audPower", "4.2");
    await page.fill("#audFurnace", "28");
    await page.selectOption("#warRole", "rally");
    await page.fill("#warMarchPower", "1.1");
    await page.fill("#warInfantry", "100");
    await page.fill("#warCavalry", "200");
    await page.fill("#warArchers", "300");
    await page.click("#warGenerateToken");
    const alphaCode = await page.locator("#warReadinessToken").inputValue();
    expect(alphaCode).toMatch(/^WR1:[A-Za-z0-9_-]+$/);
    const bravoCode = await page.evaluate(() => window.V15Tools.encodeToken({
      name: "Bravo", townCenter: 26, accountPower: 2.3, role: "garrison",
      composition: { infantry: 10, cavalry: 20, archers: 30 }, demo: false
    }));
    await page.fill("#warReadinessCodes", `${alphaCode}\n${bravoCode}`);
    await page.click("#warImportCodes");
    await expect(page.locator("#warRoomRows tr")).toHaveCount(2);
    await expect(page.locator("#warAccountPowerTotal")).toHaveText("6.5 M");
    await expect(page.locator("#warMarchPowerTotal")).toHaveText("1.1 M (1/2)");
    await page.selectOption("#warSort", "name");
    await expect(page.locator("#warRoomRows tr:first-child td:first-child")).toHaveText("Alpha");
    await page.click("#warExportSummary");
    await expect(page.locator("#warRoomExport")).toHaveValue(/Alpha/);
    expect(await page.evaluate(() => localStorage.getItem("doa_war_room_roster_v1"))).not.toContain(alphaCode);

    await page.locator("#personalGoalRoadmap > summary").click();
    await page.selectOption("#goalMetric", "profile.power");
    await page.fill("#goalTarget", "5");
    await expect(page.locator("#goalRoadmapResult")).toContainText("Current: 4.2 M");
    await expect(page.locator("#goalRoadmapProgress")).toHaveJSProperty("value", 84);

    await page.evaluate(() => {
      window.__spokenReport = "";
      Object.defineProperty(window, "speechSynthesis", {
        configurable: true,
        value: {
          cancel() {},
          speak(utterance) { window.__spokenReport = utterance.text; }
        }
      });
    });
    await page.click("#unifiedSpeak");
    await expect.poll(() => page.evaluate(() => window.__spokenReport)).not.toBe("");
    await page.click("#advisorToggle");
    await page.click("#unifiedMiniSpeak");
    await expect.poll(() => page.evaluate(() => window.__spokenReport)).not.toBe("");
    await expect(page.locator(".legal-footer-copy")).toContainText("Independent fan-made tool");
    await page.click(".legal-link");
    await expect(page.locator("#legalDialog")).toContainText("stored only in this browser");
  });
});

test("low confidence OCR values can be corrected without applying the draft", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(() => {
    openTab("audit");
    detectedData = { audVip: 9 };
    detectedConfidence = { audVip: 45 };
    detectedStats = {};
    correctedDetectedFields.clear();
    document.getElementById("scanSummaryBox").classList.remove("hidden");
    renderDetectedFields();
  });
  const field = page.locator("#detected-audVip");
  const corrections = field.locator("..").locator("[data-ocr-correction]");
  await expect(corrections).toHaveCount(2);
  await corrections.last().click();
  await expect(field).toHaveValue("10");
  await expect(page.locator("[data-confidence-for='audVip']")).toHaveAttribute("data-confidence-state", "edited");
  await expect(page.locator("#audVip")).toHaveValue("");
  await field.fill("12");
  await corrections.last().click();
  await expect(field).toHaveValue("12");
  await corrections.first().click();
  await expect(field).toHaveValue("11");
});
