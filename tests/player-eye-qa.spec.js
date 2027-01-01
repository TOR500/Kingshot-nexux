const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const zlib = require("node:zlib");

const CALCULATOR_OUTPUT_IDS = [
  "kvkOut", "tgOut", "advancedTgOut", "academyOut", "bagOut", "shardOut", "petOut", "vipOut",
  "top3Out", "widgetOut", "govOut", "ggOut", "troopOut", "healOut", "buildOut", "stOut",
  "bearOut", "heroCompareOut", "simOut", "raidSyncOut", "marchOut"
];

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

async function preparePreviewSession(page, viewport) {
  await page.setViewportSize(viewport);
  await page.addInitScript(() => localStorage.setItem("doa_onboarding_complete_v1", "1"));
  await page.goto("/?preview=1", { waitUntil: "domcontentloaded" });
  await expect.poll(() => page.evaluate(() => window.__appReady === true)).toBe(true);
  await expect(page.locator("#prelaunchScreen")).toBeHidden();
  await page.evaluate(() => document.getElementById("onboardingDialog")?.close());
  await page.selectOption("#langSelect", "en");
  await page.evaluate(() => resetPlayerState());
}

async function installOcrStub(page) {
  await page.evaluate(() => {
    window.__playerEyeRecognizeCalls = 0;
    window.Tesseract = {
      createWorker: async () => ({
        recognize: async () => {
          window.__playerEyeRecognizeCalls++;
          return {
            data: {
              text: "Power 80M VIP 8 Troop Tier T10 Troops 15000 Wounded 120000 Infantry Attack 320%",
              confidence: 90,
              words: [{ text: "80M", confidence: 90 }]
            }
          };
        },
        terminate: async () => {}
      })
    };
  });
}

async function assertNoHorizontalOverflow(page, context) {
  const noOverflow = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth <= window.innerWidth;
  });
  expect(noOverflow, `Wykryto poziomy overflow: ${context}`).toBe(true);
}

async function assertHitTestReachable(page, selector, context) {
  const hit = await page.evaluate(sel => {
    const element = document.querySelector(sel);
    if (!element) return { ok: false, reason: "missing" };
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { ok: false, reason: "hidden" };
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const top = document.elementFromPoint(x, y);
    return { ok: Boolean(top && (top === element || element.contains(top))), reason: "blocked" };
  }, selector);
  expect(hit.ok, `Element jest zasłonięty lub nieklikalny: ${context} (${hit.reason})`).toBe(true);
}

async function assertViewportObstructionBudget(page, context) {
  const audit = await page.evaluate(() => {
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const isVisible = node => {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const overlapHeight = rect => {
      const top = Math.max(0, rect.top);
      const bottom = Math.min(vh, rect.bottom);
      return Math.max(0, bottom - top);
    };
    const fixedSticky = [...document.querySelectorAll("*")]
      .filter(node => {
        const style = getComputedStyle(node);
        return (style.position === "fixed" || style.position === "sticky") && isVisible(node);
      })
      .map(node => {
        const rect = node.getBoundingClientRect();
        return {
          tag: node.tagName.toLowerCase(),
          id: node.id || "",
          classes: node.className || "",
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
          ratio: overlapHeight(rect) / vh
        };
      });

    const oversized = fixedSticky
      .filter(entry => entry.ratio > 0.12)
      .map(entry => ({
        tag: entry.tag,
        id: entry.id,
        classes: entry.classes,
        ratio: Number(entry.ratio.toFixed(3))
      }));

    const points = [];
    const pushCenter = (label, node) => {
      if (!node) return;
      const rect = node.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) return;
      points.push({ label, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    };
    pushCenter("scanRunOcrPrimary", document.getElementById("scanRunOcrPrimary"));
    pushCenter("scanApplyVerified", document.getElementById("scanApplyVerified"));

    const calcIds = [
      "kvkOut", "tgOut", "advancedTgOut", "academyOut", "bagOut", "shardOut", "petOut", "vipOut",
      "top3Out", "widgetOut", "govOut", "ggOut", "troopOut", "healOut", "buildOut", "stOut",
      "bearOut", "heroCompareOut", "simOut", "raidSyncOut", "marchOut"
    ];
    calcIds.forEach(id => {
      const card = document.getElementById(id)?.closest(".calculator-card");
      const primary = card?.querySelector("button.btn");
      pushCenter(id, primary);
    });

    const overlaps = points.filter(point => {
      const top = document.elementFromPoint(point.x, point.y);
      if (!top) return true;
      const primary = top.closest("button.btn, #scanRunOcrPrimary, #scanApplyVerified");
      return !primary;
    }).map(point => point.label);

    return { oversized, overlaps };
  });

  expect(audit.oversized, `Zbyt wysoki fixed/sticky viewport blocker: ${context}`).toEqual([]);
  expect(audit.overlaps, `Primary CTA zasłonięte przez overlay: ${context}`).toEqual([]);
}

async function openCalculatorCard(page, outputId) {
  await page.evaluate(id => {
    const card = document.getElementById(id)?.closest(".calculator-card");
    if (card) quickSearchNavigate(card);
  }, outputId);
  await expect(page.locator(`#${outputId}`)).toBeVisible();
}

async function assertMobileCalculatorReadability(page, outputId) {
  const report = await page.evaluate(id => {
    const card = document.getElementById(id)?.closest(".calculator-card");
    if (!card) return { missing: true, smallButtons: [], overlaps: [] };
    const isVisible = node => {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const primaryButtons = [...card.querySelectorAll("button.btn")].filter(isVisible);
    const smallButtons = primaryButtons
      .filter(button => button.getBoundingClientRect().height < 40)
      .map(button => button.textContent.trim().slice(0, 60));

    const labels = [...card.querySelectorAll("label")].filter(isVisible);
    const rects = labels.map(label => ({ text: label.textContent.trim().slice(0, 60), rect: label.getBoundingClientRect() }));
    const overlaps = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i].rect;
        const b = rects[j].rect;
        const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (width > 1 && height > 1) {
          overlaps.push(`${rects[i].text} <> ${rects[j].text}`);
          if (overlaps.length >= 5) break;
        }
      }
      if (overlaps.length >= 5) break;
    }
    return { missing: false, smallButtons, overlaps };
  }, outputId);

  expect(report.missing, `Brak karty kalkulatora ${outputId}`).toBe(false);
  expect(report.smallButtons, `Przycisk CTA < 40px w ${outputId}`).toEqual([]);
  expect(report.overlaps, `Nakładające się etykiety w ${outputId}`).toEqual([]);
}

async function assertCalculatorPrimaryReachable(page, outputId, context) {
  const hit = await page.evaluate(id => {
    const card = document.getElementById(id)?.closest(".calculator-card");
    const primary = card?.querySelector("button.btn");
    if (!primary) return { ok: false, reason: "missing" };
    const rect = primary.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const top = document.elementFromPoint(x, y);
    return { ok: Boolean(top && (top === primary || primary.contains(top))), reason: "blocked" };
  }, outputId);
  expect(hit.ok, `Primary CTA zasłonięte: ${context} (${outputId}, ${hit.reason})`).toBe(true);
}

function ensureArtifactsDir() {
  fs.mkdirSync("test-results", { recursive: true });
}

async function capturePlayerEyeScreens(page, targetName) {
  ensureArtifactsDir();
  await page.screenshot({ path: `test-results/player-eye-${targetName}.png`, fullPage: true });
  await page.screenshot({ path: `test-results/player-eye-${targetName}-viewport.png` });
}

test.describe("Player-Eye QA · mobile 390x844", () => {
  test("autonomiczny audyt nowego gracza i OCR flow", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "Suite działa na projekcie mobile 390x844.");
    await preparePreviewSession(page, { width: 390, height: 844 });
    await installOcrStub(page);

    await assertViewportObstructionBudget(page, "mobile pre-upload");
    await assertHitTestReachable(page, "#scanRunOcrPrimary", "mobile OCR CTA przed uploadem");
    await assertNoHorizontalOverflow(page, "mobile scanner pre-upload");

    const start = Date.now();
    await page.setInputFiles("#multiImgInput", {
      name: "player-eye-mobile.png",
      mimeType: "image/png",
      buffer: pngSampleBuffer(30)
    });
    await expect.poll(() => page.evaluate(() => window.__playerEyeRecognizeCalls), { timeout: 1500 }).toBeGreaterThan(0);
    await expect(page.locator("#scanSummaryBox")).toBeVisible({ timeout: 3000 });
    expect(Date.now() - start).toBeLessThanOrEqual(3000);
    await assertHitTestReachable(page, "#scanRunOcrPrimary", "mobile OCR CTA po uploadzie");
    await assertHitTestReachable(page, "#scanSummaryBox", "mobile panel wyników OCR");
    await assertNoHorizontalOverflow(page, "mobile scanner post-upload");

    expect(CALCULATOR_OUTPUT_IDS).toHaveLength(21);
    for (const outputId of CALCULATOR_OUTPUT_IDS) {
      await openCalculatorCard(page, outputId);
      await assertMobileCalculatorReadability(page, outputId);
      const primary = page.locator(`#${outputId}`).locator(
        "xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' calculator-card ')][1]//button[contains(concat(' ', normalize-space(@class), ' '), ' btn ')][1]"
      );
      await expect(primary).toBeVisible();
      await assertCalculatorPrimaryReachable(page, outputId, "mobile calculator hit-test");
    }

    await page.click(".tabs .tab[data-section='audit']");
    await assertViewportObstructionBudget(page, "mobile post-calculator");
    await capturePlayerEyeScreens(page, "mobile");
  });
});

test.describe("Player-Eye QA · desktop 1440x900", () => {
  test("obstruction guard i OCR clarity flow", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Suite działa na projekcie desktop.");
    await preparePreviewSession(page, { width: 1440, height: 900 });
    await installOcrStub(page);

    await assertViewportObstructionBudget(page, "desktop pre-upload");
    await assertHitTestReachable(page, "#scanRunOcrPrimary", "desktop OCR CTA przed uploadem");
    await assertNoHorizontalOverflow(page, "desktop scanner pre-upload");

    await page.setInputFiles("#multiImgInput", {
      name: "player-eye-desktop.png",
      mimeType: "image/png",
      buffer: pngSampleBuffer(31)
    });
    await expect.poll(() => page.evaluate(() => window.__playerEyeRecognizeCalls), { timeout: 1500 }).toBeGreaterThan(0);
    await expect(page.locator("#scanSummaryBox")).toBeVisible({ timeout: 3000 });
    await assertHitTestReachable(page, "#scanRunOcrPrimary", "desktop OCR CTA po uploadzie");
    await assertHitTestReachable(page, "#scanSummaryBox", "desktop panel wyników OCR");
    await assertNoHorizontalOverflow(page, "desktop scanner post-upload");

    for (const outputId of CALCULATOR_OUTPUT_IDS) {
      await openCalculatorCard(page, outputId);
      const primary = page.locator(`#${outputId}`).locator(
        "xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' calculator-card ')][1]//button[contains(concat(' ', normalize-space(@class), ' '), ' btn ')][1]"
      );
      await expect(primary).toBeVisible();
      await expect(primary).toBeEnabled();
      await assertCalculatorPrimaryReachable(page, outputId, "desktop calculator hit-test");
    }

    await page.click(".tabs .tab[data-section='audit']");
    await assertViewportObstructionBudget(page, "desktop post-calculator");
    await capturePlayerEyeScreens(page, "desktop");
  });
});
