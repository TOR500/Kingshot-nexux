const { test, expect } = require("@playwright/test");
const { createHash } = require("node:crypto");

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
  "stateReset"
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

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect.poll(async () => page.evaluate(() => window.__appReady === true), {
    message: "Aplikacja powinna zakończyć bootstrap przed podmianą hashy testowych"
  }).toBe(true);
  await page.evaluate(({ memberHash }) => {
    appConfig = { ...appConfig, memberPassHash: memberHash };
    window.__appReady = true;
  }, {
    memberHash: hash(MEMBER_PASSWORD)
  });
  await expect(page.locator("#loginScreen")).toBeVisible();
  await expect(page.locator("#tab-scanner, #tab-events")).toHaveCount(0);
  await expect(page.locator("#appScreen")).toBeEmpty();
  await page.locator("#appScreen").evaluate(element => element.classList.remove("hidden"));
  await expect(page.locator("#appScreen")).toBeEmpty();
  await expect(page.locator("#tab-scanner, #tab-events")).toHaveCount(0);
  await page.locator("#appScreen").evaluate(element => element.classList.add("hidden"));
  expect(protectedRequests).toEqual([]);
  await expect(page.locator(".site-footer .legal-link")).toHaveCount(1);
  await expect(page.locator("#legalDialog")).not.toHaveAttribute("open");
  return { consoleErrors, pageErrors, protectedRequests };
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
  test("CSP allows WebAssembly in the OCR worker without enabling JavaScript eval", async ({ page }) => {
    await page.goto("/");
    const result = await page.evaluate(async () => {
      const wasm = [0, 97, 115, 109, 1, 0, 0, 0];
      await WebAssembly.instantiate(new Uint8Array(wasm));
      let evalBlocked = false;
      try {
        new Function("return 1")();
      } catch (error) {
        evalBlocked = error instanceof EvalError;
      }

      const source = `
        onmessage = async ({ data }) => {
          try {
            await WebAssembly.instantiate(new Uint8Array(data));
            let evalBlocked = false;
            try { new Function("return 1")(); } catch (error) { evalBlocked = error instanceof EvalError; }
            postMessage({ wasm: true, evalBlocked });
          } catch (error) {
            postMessage({ error: String(error) });
          }
        };
      `;
      const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
      const worker = new Worker(url);
      try {
        const workerResult = await new Promise((resolve, reject) => {
          worker.onmessage = event => resolve(event.data);
          worker.onerror = event => reject(new Error(event.message));
          worker.postMessage(wasm);
        });
        return { evalBlocked, workerResult };
      } finally {
        worker.terminate();
        URL.revokeObjectURL(url);
      }
    });
    expect(result).toEqual({ evalBlocked: true, workerResult: { wasm: true, evalBlocked: true } });
  });

  test("pierwsza wizyta domyślnie ładuje język angielski", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "languages", { get: () => ["pl-PL"] });
      Object.defineProperty(navigator, "language", { get: () => "pl-PL" });
    });
    await preparePage(page);

    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("#langSelect")).toHaveValue("en");
    await expect(page.locator("#loginScreen [data-i18n='loginTitle']")).toHaveText("DOA Alliance Authorization");
    await expect(page.locator("#legalDialogTitle")).toHaveText("Legal Notice");
    expect(await page.evaluate(() => localStorage.getItem("doa_lang"))).toBe("en");
  });

  test("brak błędów konsoli/pageerror przy ładowaniu", async ({ page }) => {
    const errors = await preparePage(page);
    await expect.poll(() => errors.consoleErrors, { message: "console.error nie powinien wystąpić" }).toEqual([]);
    await expect.poll(() => errors.pageErrors, { message: "pageerror nie powinien wystąpić" }).toEqual([]);
  });

  test("logowanie członka działa przez SHA-256", async ({ page }) => {
    await preparePage(page);
    await loginAs(page, MEMBER_PASSWORD);
    await expect(page.locator("#saveProfileBtn")).toHaveCount(0);
    await expect(page.locator("#stateSaveBtn, #stateExportBtn, #stateImportBtn, #stateResetBtn")).toHaveCount(4);
    await expect(page.locator(".tabs .tab")).toHaveCount(4);
    await expect(page.locator(".mobile-nav")).toHaveCount(0);
    await expect(page.locator("#tab-scanner")).toBeAttached();
    await page.click("#logoutBtn");
    await expect(page.locator("#loginScreen")).toBeVisible();
    await expect(page.locator("#tab-scanner")).toHaveCount(0);
  });

  test("stan gracza zapisuje się, odtwarza i obsługuje import/eksport/reset", async ({ page }) => {
    await preparePage(page);
    await loginAs(page, MEMBER_PASSWORD);

    await page.evaluate(() => openManualProfile());
    await page.locator("#audNick").fill("Persistent Warrior");
    await page.evaluate(() => openTab("optimizer"));
    await page.locator("#opt-heroes details.ux-advanced summary").click();
    await page.locator("#infC").fill("77");
    await page.evaluate(() => {
      openTab("events");
      openEventSub("ev-academy");
    });
    await page.locator("#ev-academy details.ux-advanced").last().locator("summary").click();
    await page.locator("#academyTechRows .tech-row").first().locator(".tech-to").fill("9");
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
    await page.evaluate(memberHash => {
      appConfig = { ...appConfig, memberPassHash: memberHash };
      sessionStorage.setItem("doa_member_authenticated", memberHash);
      sessionStorage.setItem("doa_member_last_activity", String(Date.now()));
    }, hash(MEMBER_PASSWORD));
    await page.evaluate(() => showApp());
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

  test("blokuje skróty view-source i wylogowuje nieaktywną sesję", async ({ page }) => {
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

    await page.evaluate(async () => {
      sessionStorage.setItem("doa_member_last_activity", String(Date.now() - 31 * 60 * 1000));
      await showApp();
    });
    await expect(page.locator("#loginScreen")).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem("doa_member_authenticated"))).toBeNull();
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

  test("logowanie członka działa na viewportach 375, 390 i 1280px", async ({ page }) => {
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
      await page.click("#logoutBtn");
      await expect(page.locator("#loginScreen")).toBeVisible();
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
    const advisorTooSmall = await page.locator("#miniAndrzej .btn-sm").evaluateAll(buttons =>
      buttons.filter(button => {
        const rect = button.getBoundingClientRect();
        return rect.width < 44 || rect.height < 44;
      }).map(button => button.textContent.trim())
    );
    expect(advisorTooSmall).toEqual([]);
  });

  test("OCR automatycznie uzupełnia profil i uruchamia audyt po wyborze zdjęcia", async ({ page }) => {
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

    await expect(page.locator("#audPower")).toHaveValue("80.5");
    await expect(page.locator("#audVip")).toHaveValue("9");
    await expect(page.locator("#audTier")).toHaveValue("T11");
    await expect(page.locator("#trCount")).toHaveValue("15000");
    await expect(page.locator("#wTotal")).toHaveValue("1500000");
    await expect(page.locator("#auditDashboard")).toBeVisible();
    const savedProfile = await page.evaluate(() => JSON.parse(localStorage.getItem("doa_nexus_player_state_v2")));
    expect(savedProfile.fields.audVip.value).toBe("9");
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
    await expect(page.locator("#trCount + .quick-increment-chips button")).toHaveCount(3);
    await page.locator("#trCount + .quick-increment-chips button").first().click();
    await expect(page.locator("#trCount")).toHaveValue("16000");
    await page.locator("#wTotal").fill("1.5m");
    await page.locator("#tab-troops button[onclick='calcHeal()']").click();
    await expect(page.locator("#wTotal")).toHaveValue("1500000");
    await expect(page.locator("#healOut")).toBeVisible();
  });
});
