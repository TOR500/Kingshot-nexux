const { test, expect } = require("@playwright/test");
const { prepareAndLogin } = require("./helpers");

async function importState(page, state) {
  await page.locator("#playerStateImportInput").setInputFiles({
    name: "player-state.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(state))
  });
}

test.describe("profile backup compatibility", () => {
  test("keeps healing advice available from version 3 saved confirmations", async ({ page }) => {
    await prepareAndLogin(page);
    const result = await page.evaluate(() => {
      const values = { wTotal: "10000", hSpeed: "100", hHelps: "5" };
      Object.entries(values).forEach(([id, value]) => { document.getElementById(id).value = value; });
      setProfileMode("user");
      localStorage.setItem("doa_nexus_player_state_v2", JSON.stringify({
        version: 3,
        profileMode: "user",
        fields: Object.fromEntries(Object.entries(values).map(([id, value]) =>
          [id, { type: "value", value }])),
        preferences: { advisorHealingConfirmed: Object.keys(values) }
      }));
      return { advice: advisorHealingAdvice(), missing: t("advisorHealingMissing") };
    });
    expect(result.advice).not.toBe(result.missing);
  });

  test("exports and restores language, preferences, event window and diagnosis archive", async ({ page }) => {
    await prepareAndLogin(page);
    await page.evaluate(() => setLang("pl"));
    const backup = await page.evaluate(() => {
      localStorage.setItem("doa_event_rates_kvk", JSON.stringify({ speed: 48, injected: 999 }));
      localStorage.setItem("doa_event_mode", "kvk");
      localStorage.setItem("doa_kvk_checklist_v1", JSON.stringify(["shield", "rules"]));
      localStorage.setItem("doa_advisor_pro_event_window_v1", JSON.stringify({
        startUtc: "2026-12-30T00:00:00.000Z",
        endUtc: "2026-12-31T00:00:00.000Z"
      }));
      localStorage.setItem("doa_advisor_pro_history_v1", JSON.stringify([{
        kind: "diagnosis",
        text: "Saved diagnosis",
        createdAt: "2026-12-30T00:00:00.000Z"
      }]));
      const state = capturePlayerState();
      state.fields.audNick.value = "Backup Captain";
      return state;
    });

    expect(backup.version).toBe(3);
    expect(backup.language).toBe("pl");
    expect(backup.preferences.eventRates.kvk).toEqual({ speed: 48 });
    expect(backup.preferences.kvkChecklist).toEqual(["shield", "rules"]);
    expect(backup.diagnosisHistory).toHaveLength(1);

    await page.evaluate(async () => {
      await setLang("en");
      localStorage.setItem("doa_advisor_pro_history_v1", JSON.stringify([{
        kind: "report",
        text: "Existing archive",
        createdAt: "2026-12-29T00:00:00.000Z"
      }]));
      localStorage.setItem("doa_event_rates_kvk", JSON.stringify({ speed: 9 }));
      localStorage.setItem("doa_kvk_checklist_v1", JSON.stringify(["scout"]));
    });
    await importState(page, backup);

    await expect(page.locator("html")).toHaveAttribute("lang", "pl");
    await expect(page.locator("#audNick")).toHaveValue("Backup Captain");
    const restored = await page.evaluate(() => ({
      lang: localStorage.getItem("doa_lang"),
      rates: JSON.parse(localStorage.getItem("doa_event_rates_kvk")),
      checklist: JSON.parse(localStorage.getItem("doa_kvk_checklist_v1")),
      eventWindow: JSON.parse(localStorage.getItem("doa_advisor_pro_event_window_v1")),
      history: JSON.parse(localStorage.getItem("doa_advisor_pro_history_v1"))
    }));
    expect(restored.lang).toBe("pl");
    expect(restored.rates).toEqual({ speed: 48 });
    expect(restored.checklist).toEqual(["shield", "rules"]);
    expect(restored.eventWindow.startUtc).toBe("2026-12-30T00:00:00.000Z");
    expect(restored.history).toEqual(backup.diagnosisHistory);
  });

  test("imports existing v2 profile backups using the legacy language field", async ({ page }) => {
    await prepareAndLogin(page);
    const legacy = await page.evaluate(() => {
      const state = capturePlayerState();
      state.version = 2;
      delete state.language;
      delete state.diagnosisHistory;
      state.fields.langSelect.value = "pl";
      state.fields.audNick.value = "Legacy Captain";
      return state;
    });

    await importState(page, legacy);

    await expect(page.locator("html")).toHaveAttribute("lang", "pl");
    await expect(page.locator("#audNick")).toHaveValue("Legacy Captain");
  });

  test("rejects a malformed archive before changing the profile or saved archive", async ({ page }) => {
    await prepareAndLogin(page);
    await page.evaluate(() => openManualProfile());
    await page.locator("#audNick").fill("Current Captain");
    await page.evaluate(() => {
      localStorage.setItem("doa_advisor_pro_history_v1", JSON.stringify([{
        kind: "report",
        text: "Keep this archive",
        createdAt: "2026-12-29T00:00:00.000Z"
      }]));
    });
    const invalid = await page.evaluate(() => {
      const state = capturePlayerState();
      state.fields.audNick.value = "Should not apply";
      state.diagnosisHistory = [{
        kind: "diagnosis",
        text: "Invalid date",
        createdAt: "not-a-date"
      }];
      state.preferences.eventRates = { kvk: { speed: 500 } };
      return state;
    });

    await importState(page, invalid);

    await expect(page.locator("#audNick")).toHaveValue("Current Captain");
    const retained = await page.evaluate(() => ({
      history: JSON.parse(localStorage.getItem("doa_advisor_pro_history_v1")),
      rates: JSON.parse(localStorage.getItem("doa_event_rates_kvk") || "null")
    }));
    expect(retained.history[0].text).toBe("Keep this archive");
    expect(retained.rates).not.toEqual({ speed: 500 });
  });

  test("reports import failure when the restored profile cannot be persisted", async ({ page }) => {
    await prepareAndLogin(page);
    const backup = await page.evaluate(() => capturePlayerState());
    await page.evaluate(() => {
      const originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "doa_nexus_player_state_v2") throw new Error("Storage unavailable");
        return originalSetItem.call(this, key, value);
      };
    });

    await importState(page, backup);

    const errorMessage = await page.evaluate(() => t("stateImportError"));
    await expect(page.locator("#stateStatus")).toHaveText(errorMessage);
  });
});
