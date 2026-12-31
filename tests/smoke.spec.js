const { test, expect } = require("@playwright/test");

const LANGUAGES = ["pl", "en", "de", "fr", "es", "pt", "it", "ru", "tr", "ar", "id", "ko", "ja", "zh"];
const MEMBER_PASSWORD = "test-member-pass";
const I18N_KEYS_TO_GUARD = [
  "loginTitle",
  "navAuditStart",
  "navGearHeroes",
  "navTroopsTactics",
  "navEvents",
  "stateSave",
  "stateExport",
  "stateImport",
  "stateReset",
  "scanRadarNoMode",
  "scanRadarPillarChiefGear",
  "scanRadarPillarCharms"
];

function pngSampleBuffer() {
  return Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAoMBgAExxN8AAAAASUVORK5CYII=",
    "base64"
  );
}

async function preparePage(page) {
  const consoleErrors = [];
  const pageErrors = [];
  const protectedRequests = [];
  page.on("console", message => {
    const text = message.text();
    if (message.type() === "error" &&
        !text.startsWith("X-Frame-Options may only be set via an HTTP header")) {
      consoleErrors.push(text);
    }
  });
  page.on("pageerror", error => {
    pageErrors.push(error.message || String(error));
  });
  page.on("request", request => {
    if (/\/partials\/(app-screen|tab-)|\/js\/(ocr|battle|calc-configs|calc-engine|calculators)\.js/.test(request.url())) {
      protectedRequests.push(request.url());
    }
  });

  await page.addInitScript(() => localStorage.setItem("doa_onboarding_complete_v1", "1"));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect.poll(async () => page.evaluate(() => window.__appReady === true), {
    message: "Aplikacja powinna zakończyć bootstrap"
  }).toBe(true);
  await expect(page.locator("#passInput")).toHaveCount(0);
  await expect(page.locator("#tab-scanner, #tab-events")).toHaveCount(2);
  await expect(page.locator("#appScreen")).toBeVisible();
  await expect(page.locator(".site-footer .legal-link")).toHaveCount(1);
  await expect(page.locator("#legalDialog")).not.toHaveAttribute("open");
  return { consoleErrors, pageErrors, protectedRequests };
}

async function loginAs(page) {
  await expect(page.locator("#appScreen")).toBeVisible();
}

test.describe("Smoke", () => {
  test("pierwsza wizyta domyślnie ładuje język angielski", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "languages", { get: () => ["pl-PL"] });
      Object.defineProperty(navigator, "language", { get: () => "pl-PL" });
    });
    await preparePage(page);

    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("#langSelect")).toHaveValue("en");
    await expect(page.locator("#playerView")).toHaveValue("global");
    await expect(page.locator("#legalDialogTitle")).toHaveText("Legal Notice");
    expect(await page.evaluate(() => localStorage.getItem("doa_lang"))).toBe("en");
  });

  test("brak błędów konsoli/pageerror przy ładowaniu", async ({ page }) => {
    const errors = await preparePage(page);
    await expect.poll(() => errors.consoleErrors, { message: "console.error nie powinien wystąpić" }).toEqual([]);
    await expect.poll(() => errors.pageErrors, { message: "pageerror nie powinien wystąpić" }).toEqual([]);
  });

  test("aplikacja jest dostępna bez logowania", async ({ page }) => {
    await preparePage(page);
    await loginAs(page, MEMBER_PASSWORD);
    await expect(page.locator("#saveProfileBtn")).toHaveCount(0);
    await expect(page.locator("#stateSaveBtn, #stateExportBtn, #stateImportBtn, #stateResetBtn")).toHaveCount(4);
    await expect(page.locator(".tabs .tab")).toHaveCount(4);
    await expect(page.locator(".mobile-nav")).toHaveCount(0);
    await expect(page.locator("#tab-scanner")).toBeAttached();
    await expect(page.locator("#passInput")).toHaveCount(0);
  });

  test("stan gracza zapisuje się, odtwarza i obsługuje import/eksport/reset", async ({ page }) => {
    await preparePage(page);
    await loginAs(page, MEMBER_PASSWORD);

    await page.evaluate(() => openManualProfile());
    await page.locator("#audNick").fill("Persistent Warrior");
    await page.evaluate(() => openTab("optimizer"));
    await page.locator("#opt-heroes details.ux-advanced summary").click();
    await page.locator("#infC").fill("77");
    await expect.poll(async () => page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem("doa_nexus_player_state_v2"));
      return state?.fields.infC.value;
    })).toBe("77");
    await page.evaluate(() => {
      openTab("events");
      openEventSub("ev-academy");
    });
    await page.locator("#ev-academy details.ux-advanced").last().locator("summary").click();
    const retained = await page.evaluate(() => {
      const input = document.getElementById("academyTo0");
      input.focus();
      refreshLocalizedOutputs();
      return input === document.getElementById("academyTo0") && document.activeElement === input;
    });
    expect(retained).toBe(true);
    const academyTarget = page.locator("#academyTechRows .tech-row").first().locator(".tech-to");
    await academyTarget.fill("1");
    await academyTarget.pressSequentially("2");
    await expect(academyTarget).toHaveValue("12");
    await academyTarget.fill("9");
    await expect.poll(async () => page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem("doa_nexus_player_state_v2"));
      return state && [
        state.fields.audNick.value,
        state.fields.infC.value,
        state.fields.academyTo0.value
      ];
    })).toEqual(["Persistent Warrior", "77", "9"]);

    await page.reload();
    await expect.poll(async () => page.evaluate(() => window.__appReady === true)).toBe(true);
    await expect(page.locator("#audNick")).toHaveValue("Persistent Warrior");
    await expect(page.locator("#infC")).toHaveValue("77");
    await expect(page.locator("#academyTo0")).toHaveValue("9");

    await page.evaluate(() => openTab("events"));
    await page.locator("#stateSaveBtn").click();
    await expect(page.locator("#stateStatus")).toBeVisible();
    const downloads = [];
    page.on("download", download => downloads.push(download));
    await page.locator("#stateExportBtn").click();
    await page.locator("#stateExportBtn").click();
    await expect.poll(() => downloads.length).toBe(1);
    await page.waitForTimeout(550);
    expect(downloads).toHaveLength(1);
    expect(downloads[0].suggestedFilename()).toBe("doa-nexus-player-state.json");

    const importedState = await page.evaluate(() => JSON.parse(localStorage.getItem("doa_nexus_player_state_v2")));
    importedState.fields.audNick.value = "Imported Warrior";
    await page.locator("#playerStateImportInput").setInputFiles({
      name: "player-state.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(importedState))
    });
    await expect(page.locator("#audNick")).toHaveValue("Imported Warrior");

    await page.locator("#stateResetBtn").click();
    await expect(page.locator("#resetDialog")).toBeVisible();
    await page.locator("#audNick").dispatchEvent("input");
    await page.locator("#resetDialog [data-i18n='resetConfirmProceed']").click();
    await expect(page.locator("#audNick")).toHaveValue("");
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => localStorage.getItem("doa_nexus_player_state_v2"))).toBeNull();
  });

  test("blokuje skróty view-source bez blokowania publicznego dostępu", async ({ page }) => {
    await preparePage(page);
    await loginAs(page, MEMBER_PASSWORD);
    const shortcutsBlocked = await page.evaluate(() => [
      new KeyboardEvent("keydown", { key: "u", ctrlKey: true, cancelable: true }),
      new KeyboardEvent("keydown", { key: "u", metaKey: true, altKey: true, cancelable: true })
    ].map(event => {
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }));
    expect(shortcutsBlocked).toEqual([true, true]);

    await page.reload();
    await expect(page.locator("#appScreen")).toBeVisible();
  });

  test("przełączanie wszystkich 14 języków bez surowych kluczy i i18n-loading", async ({ page }) => {
    await preparePage(page);
    await loginAs(page, MEMBER_PASSWORD);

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
        const missingGuardKeys = keys.filter(key => !getCurrentLangPack()[key] || t(key) === key);
        return {
          i18nRawKeyVisible,
          placeholderRawKeyVisible,
          titleRawKeyVisible,
          guardKeysVisible,
          missingGuardKeys
        };
      }, I18N_KEYS_TO_GUARD);

      expect(state.i18nRawKeyVisible, `Surowy klucz data-i18n w języku ${language}`).toBe(false);
      expect(state.placeholderRawKeyVisible, `Surowy klucz placeholder w języku ${language}`).toBe(false);
      expect(state.titleRawKeyVisible, `Surowy klucz title w języku ${language}`).toBe(false);
      expect(state.guardKeysVisible, `Widoczny surowy klucz w tekście strony dla ${language}`).toBe(false);
      expect(state.missingGuardKeys, `Brak tłumaczenia kluczy w języku ${language}`).toEqual([]);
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
    await loginAs(page, MEMBER_PASSWORD);
    await page.selectOption("#langSelect", "en");
    await page.selectOption("#langSelect", "pl");

    await expect.poll(() => localeRequests.has("en")).toBe(true);
    await expect.poll(() => localeRequests.has("pl")).toBe(true);
    await expect(page.locator(".tabs .tab")).toHaveCount(4);
    await expect(page.locator(".mobile-nav")).toHaveCount(0);
    await expect(page.locator("#tab-scanner")).toBeAttached();
    await expect(page.locator("#tab-audit")).toBeAttached();
    await expect(page.locator("#tab-optimizer")).toBeAttached();
    await expect(page.locator("#tab-tactics")).toBeAttached();
    await expect(page.locator("#tab-troops")).toBeAttached();
    await expect(page.locator("#tab-events")).toBeAttached();
  });

  test("publiczny dostęp działa na viewportach 375, 390 i 1280px", async ({ page }) => {
    for (const viewport of [
      { width: 375, height: 812 },
      { width: 390, height: 844 },
      { width: 1280, height: 800 }
    ]) {
      await page.setViewportSize(viewport);
      const errors = await preparePage(page);
      await loginAs(page, MEMBER_PASSWORD);
      await expect(page.locator("#appScreen")).toBeVisible();
      const navigationPosition = await page.evaluate(() =>
        getComputedStyle(document.querySelector(".tabs")).position
      );
      if (viewport.width < 768) {
        expect(navigationPosition).toBe("fixed");
      } else {
        expect(navigationPosition).toBe("static");
      }
      const noHorizontalScroll = await page.evaluate(() => {
        const root = document.scrollingElement || document.documentElement;
        return root.scrollWidth <= root.clientWidth;
      });
      expect(noHorizontalScroll, `Poziomy scroll przy szerokości ${viewport.width}px`).toBe(true);
      await expect(page.locator("#passInput")).toHaveCount(0);
      expect(errors.protectedRequests.length).toBeGreaterThan(0);
    }
  });

  test("brak poziomego scrolla we wszystkich viewportach", async ({ page }) => {
    await preparePage(page);
    await loginAs(page, MEMBER_PASSWORD);
    const tabs = [
      { id: "audit", sections: ["scanner", "audit"] },
      { id: "optimizer", sections: ["optimizer"] },
      { id: "tactics", sections: ["troops", "tactics"] },
      { id: "events", sections: ["events"] }
    ];
    const navSelector = ".tabs .tab";
    for (const tab of tabs) {
      await page.locator(`${navSelector}[data-section="${tab.id}"]`).click();
      for (const section of tab.sections) await expect(page.locator(`#tab-${section}`)).toBeVisible();
      const noHorizontalScroll = await page.evaluate(() => {
        const root = document.scrollingElement || document.documentElement;
        return root.scrollWidth <= root.clientWidth;
      });
      expect(noHorizontalScroll, `Poziomy scroll wykryty po otwarciu zakładki ${tab.id}`).toBe(true);
    }
  });

  test("kalkulatory otwierają się poprawnie i brak poziomego scrolla na mobile", async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith("mobile"), "Ten test dotyczy tylko widoku mobilnego.");
    await preparePage(page);
    await loginAs(page, MEMBER_PASSWORD);

    const tabs = [
      { id: "audit", sections: ["scanner", "audit"] },
      { id: "optimizer", sections: ["optimizer"] },
      { id: "tactics", sections: ["troops", "tactics"] },
      { id: "events", sections: ["events"] }
    ];
    for (const tab of tabs) {
      await page.locator(`.tabs .tab[data-section="${tab.id}"]`).click();
      for (const section of tab.sections) await expect(page.locator(`#tab-${section}`)).toBeVisible();
      const noHorizontalScroll = await page.evaluate(() => {
        const root = document.scrollingElement || document.documentElement;
        return root.scrollWidth <= root.clientWidth;
      });
      expect(noHorizontalScroll, `Poziomy scroll wykryty po otwarciu zakładki ${tab}`).toBe(true);
    }

    await page.locator(".tabs .tab[data-section='optimizer']").click();
    const optimizerSubtabs = page.locator("#tab-optimizer .subtab");
    for (let i = 0; i < await optimizerSubtabs.count(); i++) {
      await optimizerSubtabs.nth(i).click();
      const noHorizontalScroll = await page.evaluate(() => {
        const root = document.scrollingElement || document.documentElement;
        return root.scrollWidth <= root.clientWidth;
      });
      expect(noHorizontalScroll, `Poziomy scroll wykryty po optimizer subtab #${i + 1}`).toBe(true);
    }

    await page.locator(".tabs .tab[data-section='events']").click();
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
    await loginAs(page, MEMBER_PASSWORD);

    const tooSmall = await page.evaluate(() => {
      const selectors = [".tabs .tab", ".btn-sm", ".subtab", ".day-btn", ".eye-btn"];
      const failing = [];
      selectors.forEach(selector => {
        document.querySelectorAll(selector).forEach(el => {
          const style = window.getComputedStyle(el);
          if (el.closest("dialog") && !el.closest("dialog").open) return;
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
    await page.locator("#advisorToggle").click();
    for (const section of ["audit", "optimizer", "tactics", "events"]) {
      await page.locator(`.tabs .tab[data-section="${section}"]`).click();
      const topics = page.locator(`#advisorTopics [data-advisor-tab="${section}"]:visible`);
      await expect(topics).toHaveCount(4);
      const advisorTooSmall = await topics.evaluateAll(buttons =>
        buttons.filter(button => {
          const rect = button.getBoundingClientRect();
          return rect.width < 44 || rect.height < 44;
        }).map(button => button.textContent.trim())
      );
      expect(advisorTooSmall).toEqual([]);
    }
  });

  test("OCR pokazuje szkic do weryfikacji i stosuje tylko potwierdzone wartości", async ({ page }) => {
    await preparePage(page);
    await loginAs(page, MEMBER_PASSWORD);
    await page.evaluate(() => {
      let capture = 0;
      const charmLevels = Array.from({ length: 18 }, () => "Charm Level 4").join(" ");
      const texts = [
        "Power 80.5M VIP 9 Troop Tier T11 Troops 15,000 Wounded 1,500,000 Infantry Chest Lv 60 Gloves Lv 58 Helmet Lv 40 Boots Lv 40 Mastery 6",
        "Archer Helmet Lv 65 Boots Lv 65 Chest Lv 45 Gloves Lv 45 Mastery 7",
        charmLevels
      ];
      window.Tesseract = {
        createWorker: async () => ({
          recognize: async () => ({ data: { text: texts[capture++] || "" } }),
          terminate: async () => {}
        })
      };
    });
    await page.locator("#multiImgInput").setInputFiles([
      { name: "account-stats-gear.png", mimeType: "image/png", buffer: pngSampleBuffer() },
      { name: "account-archer-gear.png", mimeType: "image/png", buffer: pngSampleBuffer() },
      { name: "governor-charms.png", mimeType: "image/png", buffer: pngSampleBuffer() }
    ]);

    await expect(page.locator("#audPower")).toHaveValue("");
    await expect(page.locator("#detected-audPower")).toHaveValue("80.5");
    await page.locator("#scanApplyVerified").click();
    await expect(page.locator("#audPower")).toHaveValue("80.5");
    await expect(page.locator("#audVip")).toHaveValue("9");
    await expect(page.locator("#audTier")).toHaveValue("T11");
    await expect(page.locator("#trCount")).toHaveValue("15000");
    await expect(page.locator("#wTotal")).toHaveValue("1500000");
    await expect(page.locator("#auditDashboard")).toBeHidden();
    const savedProfile = await page.evaluate(() => JSON.parse(localStorage.getItem("doa_nexus_player_state_v2")));
    expect(savedProfile.fields.audVip.value).toBe("9");
    const snapshot = await page.evaluate(() => JSON.parse(localStorage.getItem("doa_tactical_snapshot_v16a")));
    expect(snapshot.verified).toBe(true);
    expect(snapshot.fields.audVip).toBe(9);
    expect(snapshot.fields).not.toHaveProperty("ch_inf_1");
  });

  test("duże liczby obsługują skróty i szybkie przyrosty", async ({ page }) => {
    await preparePage(page);
    await loginAs(page, MEMBER_PASSWORD);
    expect(await page.evaluate(() => [
      window.parseCompactNumber("15k"),
      window.parseCompactNumber("1.5m")
    ])).toEqual([15000, 1500000]);

    const navSelector = ".tabs .tab";
    await page.locator(`${navSelector}[data-section='tactics']`).click();
    const incrementButtons = page.locator("#trCount + .quick-increment-chips button");
    await expect(incrementButtons).toHaveCount(6);
    await incrementButtons.nth(0).click();
    await expect(page.locator("#trCount")).toHaveValue("14000");
    await incrementButtons.nth(1).click();
    await expect(page.locator("#trCount")).toHaveValue("15000");
    await incrementButtons.nth(2).click();
    await expect(page.locator("#trCount")).toHaveValue("16000");
    await incrementButtons.nth(5).click();
    await expect(page.locator("#trCount")).toHaveValue("15000");
    await page.locator("#wTotal").fill("1.5m");
    await page.locator("#tab-troops button[onclick='calcHeal()']").click();
    await expect(page.locator("#wTotal")).toHaveValue("1500000");
    await expect(page.locator("#healOut")).toBeVisible();
  });
});
