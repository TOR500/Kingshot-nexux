const { test, expect, devices } = require("@playwright/test");

const site = process.env.LIVE_SITE_URL;
const password = process.env.LIVE_MEMBER_PASSWORD;
const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 13"];

function redact(value) {
  let text = String(value || "");
  if (!password) return text;
  const encoded = encodeURIComponent(password);
  const variants = [
    password, encoded, encoded.replace(/%[0-9A-F]{2}/g, match => match.toLowerCase()),
    JSON.stringify(password).slice(1, -1), Buffer.from(password).toString("base64"),
    Buffer.from(password).toString("base64url")
  ];
  for (const secret of variants.filter(Boolean)) text = text.split(secret).join("[REDACTED]");
  return text;
}

test.skip(!site, "Live monitoring runs only when LIVE_SITE_URL is set.");
test.use({
  viewport: { width: 390, height: 844 },
  userAgent,
  deviceScaleFactor,
  isMobile,
  hasTouch,
  trace: "off",
  screenshot: "off",
  video: "off"
});

test.beforeEach(async ({ page }, testInfo) => {
  testInfo.setTimeout(180000);
  expect(password, "Set the LIVE_MEMBER_PASSWORD secret for real live-site login.").toBeTruthy();
  const errors = [];
  const pendingConsoleStacks = [];
  page.on("pageerror", error => errors.push(redact(`Uncaught JavaScript error:\n${error.stack || error.message}`)));
  page.on("console", message => {
    if (message.type() === "error" && !message.text().startsWith("X-Frame-Options may only be set via an HTTP header")) {
      const location = message.location();
      const index = errors.push(redact(`Console error: ${message.text()}\n${location.url}:${location.lineNumber + 1}:${location.columnNumber + 1}`)) - 1;
      pendingConsoleStacks.push(Promise.all(message.args().map(async arg => {
        try {
          return await arg.evaluate(value => value instanceof Error ? value.stack : "");
        } catch (_) {
          return "";
        }
      })).then(stacks => {
        const detail = stacks.filter(Boolean).map(redact).join("\n");
        if (detail) errors[index] += `\n${detail}`;
      }));
    }
  });
  testInfo.liveErrors = errors;
  testInfo.pendingConsoleStacks = pendingConsoleStacks;

  const response = await page.goto(site, { waitUntil: "domcontentloaded" });
  expect(response && response.ok(), "Live site must return a successful HTTP response.").toBeTruthy();
  await expect.poll(() => page.evaluate(() => window.__appReady === true)).toBe(true);
  await page.evaluate(() => localStorage.setItem("doa_onboarding_complete_v1", "1"));
  await expect(page.locator("#loginScreen")).toBeVisible();
  // Avoid Playwright's fill action log containing the secret.
  await page.locator("#passInput").evaluate((input, value) => {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, password);
  try {
    await page.locator("#loginScreen button[data-i18n='loginBtn']").click();
    await expect(page.locator("#appScreen"), "Real member login must succeed.").toBeVisible();
  } finally {
    await page.evaluate(() => {
      const input = document.getElementById("passInput");
      if (input) input.value = "";
    });
  }
});

test.afterEach(async ({ page }, testInfo) => {
  await Promise.all(testInfo.pendingConsoleStacks || []);
  for (const error of testInfo.errors) {
    for (const key of ["message", "stack", "snippet", "value"]) {
      if (typeof error[key] === "string") error[key] = redact(error[key]);
    }
  }
  await page.close();
  expect(testInfo.liveErrors || [], "Browser console and uncaught errors").toEqual([]);
});

async function checkLayout(page, where) {
  const dimensions = await page.evaluate(() => {
    const root = document.scrollingElement || document.documentElement;
    return { width: root.clientWidth, scrollWidth: root.scrollWidth };
  });
  expect(dimensions.scrollWidth, `Horizontal overflow: ${where}`).toBeLessThanOrEqual(dimensions.width);
}

test("live navigation and calculation", async ({ page }) => {
  const tabs = page.locator(".tabs .tab[data-section]");
  await expect(tabs).toHaveCount(4);
  for (const section of ["audit", "optimizer", "tactics", "events"]) {
    await page.locator(`.tabs .tab[data-section="${section}"]`).click();
    await expect(page.locator(`.sec[data-tab="${section}"]`)).toBeVisible();
    await checkLayout(page, section);
  }
  await page.locator("#kSpeed").fill("15000");
  await page.locator("#tab-events button[onclick='calcKvk()']").click();
  const result = page.locator("#kvkOut");
  await expect(result).toBeVisible();
  await expect(result).not.toContainText(/NaN|undefined|Infinity/);
  await expect(result).toContainText(/\d/);
  await checkLayout(page, "calculator result");
});

test("live help opens", async ({ page }) => {
  const toggle = page.locator("#advisorToggle");
  await expect(toggle, "The player help button must exist.").toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const panel = page.locator("#miniAndrzej");
  await expect(panel, "The help panel must open.").toBeVisible();
  const bounds = await panel.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(844);
  await page.locator("#advisorCheck").click();
  await expect(page.locator("#advisorResult")).toBeVisible();
  await checkLayout(page, "help");
});

test("live OCR processes an uploaded image", async ({ page }) => {
  const image = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1000;
    canvas.height = 300;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "black";
    ctx.font = "bold 72px Arial";
    ctx.fillText("Power 80.5M", 40, 100);
    ctx.fillText("VIP 9", 40, 210);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.locator("#multiImgInput").setInputFiles({
    name: "live-ocr-test.png",
    mimeType: "image/png",
    buffer: Buffer.from(image, "base64")
  });
  await expect(page.locator("#scanGallery")).toBeVisible();
  await expect(page.locator("#audPower")).toHaveValue("80.5", { timeout: 150000 });
  await expect(page.locator("#audVip")).toHaveValue("9");
  await checkLayout(page, "OCR result");
});
