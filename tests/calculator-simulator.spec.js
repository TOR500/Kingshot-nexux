const { test, expect } = require("@playwright/test");
const { prepareAndLogin } = require("./helpers");

const CALCULATORS = [
  ["events", "ev-kvk", "kvkOut"], ["events", "ev-tg", "tgOut"], ["events", "ev-tg", "advancedTgOut"],
  ["events", "ev-academy", "academyOut"], ["events", "ev-bag", "bagOut"], ["events", "ev-bag", "shardOut"],
  ["events", "ev-pets", "petOut"], ["events", "ev-pets", "vipOut"],
  ["optimizer", "opt-heroes", "top3Out"], ["optimizer", "opt-widgets", "widgetOut"],
  ["optimizer", "opt-charms", "govOut"], ["optimizer", "opt-govgear", "ggOut"],
  ["tactics", null, "troopOut"], ["tactics", null, "healOut"], ["tactics", null, "buildOut"],
  ["tactics", null, "stOut"], ["tactics", null, "bearOut"], ["tactics", null, "heroCompareOut"],
  ["tactics", null, "simOut"], ["tactics", null, "raidSyncOut"], ["tactics", null, "marchOut"]
];

test("all 21 calculator demos provide usable numeric results", async ({ page }) => {
  test.setTimeout(180000);
  await prepareAndLogin(page, { freshProfile: true });

  for (const [section, subtab, outputId] of CALCULATORS) {
    await test.step(outputId, async () => {
      await page.evaluate(tab => openTab(tab), section);
      if (subtab) {
        await page.evaluate(({ sectionName, id }) => sectionName === "events" ?
          openEventSub(id) : openSubTab(id), { sectionName: section, id: subtab });
      }

      const output = page.locator(`#${outputId}`);
      const card = output.locator("xpath=ancestor::div[contains(concat(' ', normalize-space(@class), ' '), ' card ')][1]");
      const description = card.locator(":scope > .calc-description");
      await expect(description).toBeVisible();
      const descriptionText = (await description.innerText()).trim();
      expect(descriptionText, `${outputId}: expected one concise sentence`).toMatch(/^[^.!?]+[.!?]?$/);

      const fieldCount = await card.locator("input:not([type='hidden']):not(:disabled), select:not(:disabled), textarea:not(:disabled)")
        .evaluateAll(fields => fields.filter(field => !field.closest(".res, .hidden")).length);
      const advanced = card.locator("details.ux-advanced");
      if (fieldCount > 3) expect(await advanced.count(), `${outputId}: missing advanced fields`).toBeGreaterThan(0);
      for (let index = 0; index < await advanced.count(); index++) {
        const details = advanced.nth(index);
        if (!await details.evaluate(element => element.open)) await details.locator(":scope > summary").click();
        await expect(details).toHaveAttribute("open", "");
      }

      await card.locator("[data-calc-action='demo']").click();
      await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("doa_calc_history_v1") || "[]")[0]?.id)).toBe(outputId);
      await expect(output).toBeVisible();
      await expect(output).toHaveAttribute("data-calc-demo", "true");
      const next = output.locator(".calc-next-step");
      await expect(next).toBeVisible();
      await expect(next.locator("span")).not.toBeEmpty();
      const resultText = await output.evaluate(element => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        const visible = [];
        while (walker.nextNode()) {
          const node = walker.currentNode;
          const parent = node.parentElement;
          if (!parent || parent.closest(".calc-demo-notice, .calc-next-step")) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          const style = getComputedStyle(parent);
          if (range.getClientRects().length && style.visibility === "visible" && style.display !== "none") {
            visible.push(node.textContent);
          }
        }
        return visible.join(" ").trim();
      });
      expect(resultText, `${outputId}: invalid result`).not.toMatch(/\b(?:NaN|undefined|Infinity)\b|∞/i);
      const numbers = resultText.match(/\d+(?:[.,]\d+)?/g) || [];
      expect(numbers.length, `${outputId}: no numeric result`).toBeGreaterThan(0);
      expect(numbers.every(value => Number.isFinite(Number(value.replace(",", "."))))).toBe(true);
    });
  }
});
