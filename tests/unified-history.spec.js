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

test("bag demo uses its actual numeric compute result and non-configured output stays text-only", async ({ page }) => {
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
  expect(ordinary.outputs).toBeUndefined();
  expect(JSON.stringify(ordinary)).not.toContain("unused private value");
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
