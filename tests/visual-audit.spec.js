const { test, expect } = require("@playwright/test");

const PASSWORD = "test-member-pass";
const MEMBER_HASH = "020b62ef5e11466a10a8c8aa056c5058817c71bb705e1670acd487ec50c9dfb9";

async function signIn(page) {
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => window.__appReady === true)).toBe(true);
  await page.evaluate(hash => {
    appConfig = { ...appConfig, memberPassHash: hash };
  }, MEMBER_HASH);
  await page.fill("#passInput", PASSWORD);
  await page.click("button[data-i18n='loginBtn']");
  await expect(page.locator("#appScreen")).toBeVisible();
}

async function assertLayout(page, label) {
  const result = await page.evaluate(() => {
    const root = document.scrollingElement || document.documentElement;
    const smallTargets = Array.from(document.querySelectorAll(
      "button, a[href], input:not([type='hidden']):not([type='file']), select, textarea"
    )).filter(element => {
      if (!element.getClientRects().length || element.disabled) return false;
      const rect = element.getBoundingClientRect();
      return rect.width < 40 || rect.height < 40;
    }).map(element => ({
      id: element.id || element.className || element.tagName,
      width: Math.round(element.getBoundingClientRect().width),
      height: Math.round(element.getBoundingClientRect().height)
    }));
    return {
      viewport: window.innerWidth,
      document: root.scrollWidth,
      smallTargets
    };
  });
  expect(result.document, `${label}: horizontal overflow`).toBeLessThanOrEqual(result.viewport);
  expect(result.smallTargets, `${label}: touch targets smaller than 40px`).toEqual([]);
}

async function assertUncovered(page, selector, label) {
  const target = page.locator(selector);
  await target.scrollIntoViewIfNeeded();
  const uncovered = await target.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return Boolean(hit && (hit === element || element.contains(hit) || hit.contains(element)));
  });
  expect(uncovered, `${label}: target is obscured`).toBe(true);
}

function collectErrors(page) {
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", message => {
    if (message.type() === "error" && !message.text().startsWith("X-Frame-Options may only be set via an HTTP header")) {
      consoleErrors.push(message.text());
    }
  });
  page.on("pageerror", error => pageErrors.push(error.message || String(error)));
  return { consoleErrors, pageErrors };
}

test("CSP allows OCR WebAssembly without allowing JavaScript eval", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(() => new Promise(resolve => {
    const script = document.createElement("script");
    script.textContent = `
      setTimeout(async () => {
        const check = async () => {
          let wasm = false;
          let evalBlocked = false;
          try {
            await WebAssembly.instantiate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
            wasm = true;
          } catch (_) {}
          try { eval("1 + 1"); } catch (_) { evalBlocked = true; }
          return { wasm, evalBlocked };
        };
        const pageResult = await check();
        const url = URL.createObjectURL(new Blob([
          'onmessage = async () => postMessage(await (' + check.toString() + ')())'
        ], { type: "application/javascript" }));
        const worker = new Worker(url);
        worker.onmessage = event => {
          worker.terminate();
          URL.revokeObjectURL(url);
          window.dispatchEvent(new CustomEvent("csp-check", { detail: { page: pageResult, worker: event.data } }));
        };
        worker.postMessage(null);
      }, 0);
    `;
    window.addEventListener("csp-check", event => resolve(event.detail), { once: true });
    document.head.appendChild(script);
  }));
  expect(result).toEqual({
    page: { wasm: true, evalBlocked: true },
    worker: { wasm: true, evalBlocked: true }
  });
});

for (const viewport of [
  { width: 375, height: 812 },
  { width: 412, height: 915 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 }
]) {
  test(`visual audit ${viewport.width}x${viewport.height}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "Viewport audits run once in Chromium.");
    test.setTimeout(45000);
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize(viewport);
    await signIn(page);
    for (const section of ["audit", "optimizer", "tactics", "events"]) {
      await page.click(`.tabs .tab[data-section='${section}']`);
      await expect(page.locator(`.sec[data-tab='${section}']`)).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath(`ui-${viewport.width}x${viewport.height}-${section}.png`),
        fullPage: true,
        animations: "disabled"
      });
      await assertLayout(page, `${viewport.width}x${viewport.height} ${section}`);
    }
    await page.click(".tabs .tab[data-section='events']");
    await expect(page.locator("#kvkTrackerSummary")).toBeVisible();
    await assertLayout(page, `${viewport.width}x${viewport.height} KvK tracker`);
    await assertUncovered(page, "#kvkPlanDone1", `${viewport.width}x${viewport.height} KvK checkbox`);
    await page.click("#tab-events .subtab[onclick*=\"ev-tg\"]");
    await page.locator("#ev-tg details.ux-advanced summary").click();
    await expect(page.locator("#tgDustOwned")).toBeVisible();
    await assertLayout(page, `${viewport.width}x${viewport.height} Truegold planner`);
    await assertUncovered(page, "#tab-events button[onclick='calcTruegold()']",
      `${viewport.width}x${viewport.height} Truegold action`);
    expect(consoleErrors, `${viewport.width}x${viewport.height}: console errors`).toEqual([]);
    expect(pageErrors, `${viewport.width}x${viewport.height}: page errors`).toEqual([]);
  });
}

test("offline and lazy OCR audit", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium", "Offline and OCR audits run once in Chromium.");
  test.setTimeout(45000);
  const { consoleErrors, pageErrors } = collectErrors(page);
  const ocrRequests = [];
  await page.route("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js", async route => {
    await route.fulfill({
      contentType: "application/javascript",
      body: "window.Tesseract={createWorker:async()=>({recognize:async()=>({data:{text:''}}),terminate:async()=>{}})};"
    });
  });
  page.on("request", request => {
    if (/tesseract(?:\.js|-core)|tessdata/i.test(request.url())) ocrRequests.push(request.url());
  });
  await signIn(page);
  expect(await page.locator("script[src*='tesseract']").count()).toBe(0);
  expect(ocrRequests, "Tesseract must not load before a scan").toEqual([]);
  await page.setInputFiles("#multiImgInput", {
    name: "scan.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAoMBgAExxN8AAAAASUVORK5CYII=", "base64")
  });
  await expect.poll(() => ocrRequests.length).toBeGreaterThan(0);
  expect(ocrRequests.some(url => /tesseract\.js@5\/dist\/tesseract\.min\.js/.test(url))).toBe(true);
  await page.click("#logoutBtn");
  await expect(page.locator("#loginScreen")).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__appReady === true)).toBe(true);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.locator("#loginScreen")).toBeVisible();
  await expect(page.locator("#langSelect")).toBeVisible();
  await expect(page.locator("link[rel='manifest']")).toHaveAttribute("href", "manifest.json");
  await page.context().setOffline(false);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
