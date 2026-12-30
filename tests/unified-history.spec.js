const { test, expect } = require("@playwright/test");
const { prepareAndLogin } = require("./helpers");

const HISTORY = "doa_calc_history_v1";
const FAVORITES = "doa_calc_favorites_v1";

test("history captures actual configured results, legacy entries and same-tab changes", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(({ history }) => {
    localStorage.setItem(history, JSON.stringify([{ id: "tgOut", result: "legacy", time: 1, demo: false }]));
    window.libraryChanges = [];
    window.addEventListener("doa:calculator-library-change", event => window.libraryChanges.push(event.detail));
    refreshCalculatorLibrary();
    openAdvisorCalculator("tgOut");
  }, { history: HISTORY });
  const card = page.locator("#tgOut").locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' calculator-card ')][1]");
  await card.locator("[data-favorite-toggle]").click();
  await card.locator("[data-calc-action='demo']").click();
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)).length, HISTORY)).toBe(2);
  const [entry, legacy] = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), HISTORY);
  expect(entry.id).toBe("tgOut");
  expect(entry.demo).toBe(true);
  expect(entry.inputs.tgCur).toBeTruthy();
  expect(entry.outputs.reqTg).toBeGreaterThan(0);
  expect(Object.values(entry.outputs).every(value => typeof value === "number" && Number.isFinite(value))).toBe(true);
  expect(legacy).toEqual({ id: "tgOut", result: "legacy", time: 1, demo: false });
  expect(await page.evaluate(() => window.libraryChanges)).toEqual([
    { key: FAVORITES, action: "set" }, { key: HISTORY, action: "set" }
  ]);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__appReady)).toBe(true);
  await page.locator("#calculatorHistorySection > summary").click();
  await expect(page.locator("#calculatorHistory [data-history-link='tgOut']")).toHaveCount(2);
});

test("invalid or unchanged calculations never associate stale output with new inputs", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(() => openAdvisorCalculator("tgOut"));
  const card = page.locator("#tgOut").locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' calculator-card ')][1]");
  await card.locator("[data-calc-action='demo']").click();
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) || "[]").length, HISTORY)).toBe(1);
  await page.selectOption("#tgTar", await page.locator("#tgCur").inputValue());
  await card.locator("button[onclick='calcTruegold()']").click();
  await expect(page.locator("#tgOut")).toHaveClass(/danger/);
  await page.waitForTimeout(50);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).length, HISTORY)).toBe(1);
  await page.evaluate(() => {
    const button = document.querySelector("#tgOut").closest(".calculator-card").querySelector("button[onclick='calcTruegold()']");
    button.setAttribute("onclick", "calcTruegoldNoop()");
    window.calcTruegoldNoop = () => {};
  });
  await card.locator("button[onclick='calcTruegoldNoop()']").click();
  await page.waitForTimeout(50);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).length, HISTORY)).toBe(1);
});

test("bag demo uses its actual numeric compute result and build capture excludes unrelated text", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(() => openAdvisorCalculator("bagOut"));
  const bag = page.locator("#bagOut").locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' calculator-card ')][1]");
  await bag.locator("[data-calc-action='demo']").click();
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) || "[]")[0]?.id, HISTORY)).toBe("bagOut");
  const entry = await page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], HISTORY);
  expect(entry.inputs["demo-m1"]).toBe("10");
  expect(entry.outputs.totalMins).toBe(155);
  expect(entry.outputs.kvkPts).toBe(4650);
  expect(entry.outputs.totalHours).toBeUndefined();
  await page.evaluate(() => {
    openAdvisorCalculator("buildOut");
    const input = document.createElement("input");
    input.type = "text";
    input.value = "unused private value";
    document.querySelector("#buildOut").closest(".calculator-card").append(input);
  });
  const build = page.locator("#buildOut").locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' calculator-card ')][1]");
  await build.locator("button[onclick='calcBuild()']").click();
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) || "[]")[0]?.id, HISTORY)).toBe("buildOut");
  const ordinary = await page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], HISTORY);
  expect(ordinary.outputs.afterHelpSec).toBeGreaterThan(0);
  expect(JSON.stringify(ordinary)).not.toContain("unused private value");
});

test("eight calculators save their own raw results and only relevant entered inputs, including demo", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  const cases = [
    { id: "petOut", action: "calcPets()", fields: { petFood: "10000", petMarks: "3", petMedals: "2" },
      inputs: { petFood: "10000", petMarks: "3", petMedals: "2" }, outputs: { pts: 38000 } },
    { id: "vipOut", action: "calcVip()", fields: { vipCur: "8", vipTar: "10", vipOwned: "1000" },
      inputs: { vipCur: "8", vipTar: "10", vipOwned: "1000" }, outputs: { neededTotal: 900000, req: 899000 } },
    { id: "top3Out", action: "calcTop3Gear()", fields: { budHam: "30", budMit: "7", infC: "9", infMi: "88" },
      inputs: { budHam: "30", budMit: "7", infC: "9" }, absent: ["infMi", "arcMi", "cavMi"],
      outputs: { hammersSpent: 30, hammersRemaining: 0, masterySteps: 3 } },
    { id: "widgetOut", action: "calcWidgets()", fields: { widCur: "0", widTar: "2", widOwned: "3" },
      inputs: { widCur: "0", widTar: "2", widOwned: "3" }, outputs: { needed: 15, missing: 12, kvkPts: 120000 } },
    { id: "govOut", action: "calcGovCharms()", fields: {
      ...Object.fromEntries(["inf", "arc", "cav"].flatMap(type =>
        Array.from({ length: 6 }, (_, index) => [`ch_${type}_${index + 1}`, "1"]))),
      cGuides: "5", cDesigns: "5", cSecrets: "", chiefGearSlot1: "green", ggSatin: "2000", ggThreads: "25"
    }, inputs: { ch_inf_1: "1", cGuides: "5", chiefGearSlot1: "green", ggSatin: "2000", ggThreads: "25" },
    absent: ["cSecrets"], outputs: { upgrades: 1, totalStatGain: 1.5, totalCharmScore: 150, kvkPts: 10500 } },
    { id: "ggOut", action: "calcGovGear()", fields: { ggCur: "green", ggTar: "purple1", ggPieces: "1", ggSatin: "1000", ggThreads: "10", ggVision: "" },
      inputs: { ggCur: "green", ggTar: "purple1", ggPieces: "1", ggSatin: "1000" }, absent: ["ggVision"],
      outputs: { reqS: 14000, reqT: 140, gainScore: 7500, kvkPts: 270000 } },
    { id: "troopOut", action: "calcTroops()", fields: { trMode: "promo", trFromTier: "t8", trTier: "t10", trCount: "100", trSpeed: "0", trBuff: "0", sp1m: "2", sp5m: "0", sp1h: "0", sp3h: "0", sp8h: "0", sp24h: "0" },
      inputs: { trMode: "promo", trFromTier: "t8", trCount: "100", sp1m: "2" },
      outputs: { realSec: 3800, speedMins: 64, troopPts: 44000, bagSpeedMins: 2, bread: 47000 } },
    { id: "healOut", action: "calcHeal()", fields: { wTotal: "1000", wBatch: "500", hSpeed: "0", hHelps: "1", healAutoWindow: "30", kvkDead: "100", triageGems: "10" },
      inputs: { wTotal: "1000", wBatch: "500", hHelps: "1", kvkDead: "100" },
      outputs: { batches: 2, finalBatchSec: 1503, recommendedBatch: 592, kvkSaved: 90, enlistSaved: 70 } }
  ];
  for (const item of cases) {
    await page.evaluate(({ id, fields }) => {
      openAdvisorCalculator(id);
      for (const [key, value] of Object.entries(fields)) document.getElementById(key).value = value;
      const card = document.getElementById(id).closest(".calculator-card");
      const privateInput = document.createElement("input");
      privateInput.type = "text";
      privateInput.value = "private value";
      card.append(privateInput);
    }, item);
    const card = page.locator(`#${item.id}`).locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' calculator-card ')][1]");
    await card.locator(`button[onclick="${item.action}"]`).click();
    await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) || "[]")[0]?.id, HISTORY)).toBe(item.id);
    const entry = await page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], HISTORY);
    expect(entry.demo).toBe(false);
    expect(entry.inputs).toEqual(expect.objectContaining(item.inputs));
    for (const key of item.absent || []) expect(entry.inputs[key]).toBeUndefined();
    expect(entry.outputs).toEqual(expect.objectContaining(item.outputs));
    expect(Object.values(entry.outputs).every(value => Number.isFinite(value))).toBe(true);
    expect(JSON.stringify(entry)).not.toContain("private value");
    const oldTime = entry.time;
    await card.locator("[data-calc-action='demo']").click();
    await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) || "[]")[0]?.demo, HISTORY)).toBe(true);
    const demo = await page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], HISTORY);
    expect(demo.id).toBe(item.id);
    expect(demo.time).toBeGreaterThanOrEqual(oldTime);
    expect(Object.values(demo.outputs).every(value => Number.isFinite(value))).toBe(true);
    for (const [key, value] of Object.entries(demo.inputs)) {
      expect(await page.locator(`#${key}`).inputValue()).toBe(value);
    }
    expect(JSON.stringify(demo)).not.toContain("private value");
  }
});

test("dependent input changes, invalid fields and ignored troop selections do not misattribute results", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(() => openAdvisorCalculator("troopOut"));
  const card = page.locator("#troopOut").locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' calculator-card ')][1]");
  const button = card.locator("button[onclick='calcTroops()']");
  await page.evaluate(() => {
    document.getElementById("trMode").value = "new";
    document.getElementById("sp1m").value = "1";
  });
  await button.click();
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) || "[]").length, HISTORY)).toBe(1);
  const first = await page.evaluate(key => JSON.parse(localStorage.getItem(key))[0], HISTORY);
  expect(first.inputs.trFromTier).toBeUndefined();
  expect(first.inputs.sp1m).toBe("1");
  await button.evaluate(element => element.addEventListener("click", () => {
    document.getElementById("sp1m").value = "5";
  }, { once: true }));
  await button.click();
  await page.waitForTimeout(50);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).length, HISTORY)).toBe(1);
  await page.evaluate(() => { document.getElementById("trCount").value = "1000000000001"; });
  await button.click();
  await page.waitForTimeout(50);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).length, HISTORY)).toBe(1);
});

test("text inputs are not persisted, history stays bounded, and reset cancels pending writes", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(() => openAdvisorCalculator("tgOut"));
  const card = page.locator("#tgOut").locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' calculator-card ')][1]");
  for (let i = 0; i < 11; i++) {
    await card.locator("[data-calc-action='demo']").click();
    await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) || "[]").length, HISTORY)).toBe(Math.min(i + 1, 10));
  }
  await page.evaluate(() => openAdvisorCalculator("heroCompareOut"));
  await page.locator("#heroAName").fill("PrivateName");
  await page.waitForTimeout(50);
  expect(await page.evaluate(key => localStorage.getItem(key), HISTORY)).not.toContain("PrivateName");
  await page.evaluate(() => {
    window.libraryChanges = [];
    window.addEventListener("doa:calculator-library-change", event => window.libraryChanges.push(event.detail));
    openAdvisorCalculator("tgOut");
  });
  // Reset during the same user event, before the queued history write.
  await page.locator("#tgOut").locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' calculator-card ')][1]")
    .locator("[data-calc-action='demo']").evaluate(button => button.addEventListener("click", () => clearCalculatorLibrary(), { once: true }));
  await card.locator("[data-calc-action='demo']").click();
  await page.waitForTimeout(50);
  expect(await page.evaluate(key => localStorage.getItem(key), HISTORY)).toBeNull();
  expect(await page.evaluate(() => window.libraryChanges)).toEqual([
    { key: FAVORITES, action: "remove" }, { key: HISTORY, action: "remove" }
  ]);
});

test("tactical calculators save raw results without names, rosters or player lists, including demo", async ({ page }) => {
  test.setTimeout(90000);
  await prepareAndLogin(page, { freshProfile: true });
  const cases = [
    { id: "buildOut", action: "calcBuild()", fields: { bH: "10", sB: "100", bHelps: "0", aS: "2" },
      inputs: { bH: "10", sB: "100", bHelps: "0", aS: "2" },
      outputs: { afterHelpSec: 18000, remainingSec: 10800, neededSpeedupsHours: 5 } },
    { id: "stOut", action: "calcStorehouse()", fields: { stCap: "20", stBw: "50", stSi: "4" },
      inputs: { stCap: "20", stBw: "50", stSi: "4" },
      outputs: { protectedBreadWoodM: 20, protectedStoneIronM: 4, riskBreadWoodM: 30, riskStoneIronM: 0 } },
    { id: "bearOut", trigger: "#bearCustomJoiners", fields: { bearGen: "g6", bearRole: "leader" },
      secrets: { bearCustomLeader: "SecretLead", bearCustomJoiners: "SecretJoin" },
      inputs: { bearGen: "g6", bearRole: "leader" },
      outputs: { generation: 6, leaderShown: 1, joinerShown: 0, presetLineup: 0, infantryPct: 10, cavalryPct: 10, archerPct: 80 } },
    { id: "heroCompareOut", trigger: "#heroADamage", fields: {
      heroAGen: "3", heroAClass: "infantry", heroAAttack: "120", heroALethality: "30", heroBGen: "4", heroBClass: "archer",
      heroBAttack: "100", heroBLethality: "50", heroBDamage: "5" },
      secrets: { heroAName: "SecretAlpha", heroBName: "SecretBeta" }, typed: "10",
      inputs: { heroAGen: "3", heroBClass: "archer", heroAAttack: "120", heroADamage: "10" },
      outputs: { aAttack: 120, bAttack: 100, attackDiff: 20, lethalityDiff: -20, damageDiff: 5 } },
    { id: "simOut", action: "runBattleSim()", fields: {
      simAttCnt: "100000", simAttTier: "1.50", simAttStat: "100", simAttForm: "50,20,30",
      simDefCnt: "100000", simDefTier: "1.50", simDefStat: "100", simDefForm: "50,20,30" },
      inputs: { simAttCnt: "100000", simDefForm: "50,20,30" },
      outputs: { attackerCount: 100000, defenderCount: 100000, attackerWins: 0 } },
    { id: "raidSyncOut", action: "calcRaidSync()", fields: { raidImpact: "2027-01-01T12:00:00" },
      secrets: { raidPlayers: "SecretOne, 300\nSecretTwo, 420" }, inputs: {},
      outputs: { playerCount: 2, minMarchSeconds: 300, maxMarchSeconds: 420, launchSpreadSeconds: 120 } },
    { id: "marchOut", trigger: "#mCap", typed: "100000", fields: { mMode: "pvp", mQueues: "2" },
      inputs: { mCap: "100000", mMode: "pvp", mQueues: "2" }, absent: ["custInf"],
      outputs: { infantry: 50000, cavalry: 20000, archers: 30000, totalCapacity: 200000 } }
  ];
  for (const item of cases) {
    await test.step(item.id, async () => {
      await page.evaluate(({ id, fields, secrets }) => {
        localStorage.removeItem("doa_calc_history_v1");
        openAdvisorCalculator(id);
        for (const [key, value] of Object.entries({ ...fields, ...secrets })) document.getElementById(key).value = value;
        document.getElementById(id).closest(".calculator-card").querySelectorAll("details").forEach(node => { node.open = true; });
        // Odsłania pola własnego składu Gen 6/7 (bez zdarzenia użytkownika nic nie jest zapisywane).
        if (id === "bearOut") calcBear();
      }, item);
      const card = page.locator(`#${item.id}`).locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' calculator-card ')][1]");
      const latest = () => page.evaluate(key => JSON.parse(localStorage.getItem(key) || "[]")[0], HISTORY);
      if (item.action) await card.locator(`button[onclick="${item.action}"]`).click();
      else await page.locator(item.trigger).fill(item.typed || item.secrets.bearCustomJoiners + "x");
      await expect.poll(async () => (await latest())?.id).toBe(item.id);
      const entry = await latest();
      expect(entry.demo).toBe(false);
      expect(entry.inputs).toEqual(expect.objectContaining(item.inputs));
      for (const key of item.absent || []) expect(entry.inputs[key]).toBeUndefined();
      expect(entry.outputs).toEqual(expect.objectContaining(item.outputs));
      expect(JSON.stringify(entry)).not.toContain("Secret");

      await card.locator("[data-calc-action='demo']").click();
      await expect.poll(async () => (await latest())?.demo).toBe(true);
      const demo = await latest();
      expect(demo.id).toBe(item.id);
      expect(Object.keys(demo.outputs).sort()).toEqual(expect.arrayContaining(Object.keys(item.outputs).sort()));
      expect(Object.values(demo.outputs).every(value => Number.isFinite(value))).toBe(true);
      const stored = await page.evaluate(key => localStorage.getItem(key), HISTORY);
      expect(stored).not.toContain("Secret");
      expect(stored).not.toMatch(/Player \d|Name|Custom|raidPlayers/);
    });
  }
});

test("typing a hero name does not flood history and oversized raid lists are not recorded", async ({ page }) => {
  await prepareAndLogin(page, { freshProfile: true });
  await page.evaluate(() => {
    openAdvisorCalculator("heroCompareOut");
    for (const side of ["A", "B"]) document.getElementById(`hero${side}Class`).value = "cavalry";
    document.getElementById("heroBName").value = "SecretBeta";
  });
  await page.locator("#heroAName").pressSequentially("SecretAlpha", { delay: 20 });
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) || "[]").length, HISTORY)).toBe(1);
  await page.evaluate(() => {
    localStorage.removeItem("doa_calc_history_v1");
    openAdvisorCalculator("raidSyncOut");
    document.getElementById("raidImpact").value = "2027-01-01T12:00:00";
    document.getElementById("raidPlayers").value = "A, 300\nB, 90000";
  });
  await page.locator('button[onclick="calcRaidSync()"]').click();
  await expect(page.locator("#raidSyncOut")).toContainText("90000s");
  await page.waitForTimeout(50);
  expect(await page.evaluate(key => localStorage.getItem(key), HISTORY)).toBeNull();
});
