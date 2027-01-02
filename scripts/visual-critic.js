#!/usr/bin/env node
const { chromium } = require("@playwright/test");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const viewports = [
  { width: 375, height: 812 }, { width: 412, height: 915 },
  { width: 768, height: 1024 }, { width: 1280, height: 800 }
];

async function localServer() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const port = probe.address().port;
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  const url = `http://127.0.0.1:${port}`;
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], {
    cwd: path.join(__dirname, ".."), stdio: "ignore"
  });
  let exited = false;
  server.once("exit", () => { exited = true; });
  for (let i = 0; i < 100 && !exited; i++) {
    try {
      if ((await fetch(url)).ok) return { url, server };
    } catch (_) {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  server.kill();
  throw new Error("Local server did not start");
}

async function auditVisiblePage(page, label) {
  const issues = await page.evaluate(() => {
    const parseColor = value => {
      const match = value?.match(/rgba?\(([^)]+)\)/);
      if (!match) return null;
      const parts = match[1].split(/[,/ ]+/).filter(Boolean).map(Number);
      return parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite) ?
        [parts[0], parts[1], parts[2], Number.isFinite(parts[3]) ? parts[3] : 1] : null;
    };
    const colorsIn = value => (value.match(/rgba?\([^)]*\)/g) || [])
      .map(parseColor).filter(Boolean);
    const composite = (front, back) => [
      front[0] * front[3] + back[0] * (1 - front[3]),
      front[1] * front[3] + back[1] * (1 - front[3]),
      front[2] * front[3] + back[2] * (1 - front[3]), 1
    ];
    const luminance = color => {
      const linear = color.slice(0, 3).map(value => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    };
    const errors = [];
    const root = document.scrollingElement || document.documentElement;
    if (root.scrollWidth > root.clientWidth) errors.push("horizontal page overflow");
    const rootStyle = getComputedStyle(document.documentElement);
    const expectedTokens = {
      "--bg": "#090d16",
      "--accent": "#f59e0b",
      "--info": "#38bdf8",
      "--mythic": "#ff4d4f",
      "--epic": "#a855f7",
      "--rare": "#3b82f6"
    };
    for (const [token, expected] of Object.entries(expectedTokens)) {
      if (rootStyle.getPropertyValue(token).trim().toLowerCase() !== expected) {
        errors.push(`design token ${token} is inconsistent`);
      }
    }
    const bodyFont = getComputedStyle(document.body).fontFamily;
    for (const heading of document.querySelectorAll("h1, h2, h3")) {
      if (getComputedStyle(heading).fontFamily !== bodyFont) {
        errors.push(`heading typography differs from body: ${heading.id || heading.tagName}`);
      }
    }
    const layers = Array.from(document.querySelectorAll("body *")).filter(element => {
      if (!element.getClientRects().length || element.closest("#miniAndrzej,#toastRegion,dialog")) return false;
      const style = getComputedStyle(element);
      return ["absolute", "fixed"].includes(style.position) && Number(style.zIndex) >= 100;
    });
    for (let first = 0; first < layers.length; first++) {
      const a = layers[first];
      for (let second = first + 1; second < layers.length; second++) {
        const b = layers[second];
        if (a.contains(b) || b.contains(a)) continue;
        const left = Math.max(a.getBoundingClientRect().left, b.getBoundingClientRect().left);
        const right = Math.min(a.getBoundingClientRect().right, b.getBoundingClientRect().right);
        const top = Math.max(a.getBoundingClientRect().top, b.getBoundingClientRect().top);
        const bottom = Math.min(a.getBoundingClientRect().bottom, b.getBoundingClientRect().bottom);
        const overlap = Math.max(0, right - left) * Math.max(0, bottom - top);
        const smaller = Math.min(a.getBoundingClientRect().width * a.getBoundingClientRect().height,
          b.getBoundingClientRect().width * b.getBoundingClientRect().height);
        if (smaller > 0 && overlap / smaller > 0.35) {
          errors.push(`overlapping positioned layers: ${a.id || a.className} / ${b.id || b.className}`);
        }
      }
    }

    for (const element of document.querySelectorAll(
      "button, a[href], input:not([type='hidden']):not([type='file']), select, textarea, summary"
    )) {
      if (!element.getClientRects().length || element.disabled) continue;
      const hitTarget = element.matches("input[type='checkbox'], input[type='radio']") ?
        (element.closest("label") || document.querySelector(`label[for="${CSS.escape(element.id)}"]`) || element) :
        element;
      const rect = hitTarget.getBoundingClientRect();
      if (rect.width < 44 || rect.height < 44) {
        errors.push(`touch target below 44px: ${element.id || element.className || element.tagName} (${Math.round(rect.width)}x${Math.round(rect.height)})`);
      }
    }

    for (const element of document.body.querySelectorAll("*")) {
      if (!element.getClientRects().length || element.closest(".sr-only,[aria-hidden='true']")) continue;
      const text = Array.from(element.childNodes).filter(node => node.nodeType === Node.TEXT_NODE)
        .map(node => node.textContent).join("").trim();
      if (!text) continue;
      const style = getComputedStyle(element);
      if ((style.overflowX === "hidden" || style.overflowX === "clip") &&
          element.scrollWidth > element.clientWidth + 1) {
        errors.push(`clipped horizontal text: ${element.id || element.className || element.tagName}`);
      }
      if ((style.overflowY === "hidden" || style.overflowY === "clip") &&
          element.scrollHeight > element.clientHeight + 1) {
        errors.push(`clipped vertical text: ${element.id || element.className || element.tagName}`);
      }
      const foreground = parseColor(style.color);
      if (!foreground || style.visibility === "hidden") continue;

      const ancestors = [];
      for (let node = element; node; node = node.parentElement) ancestors.push(node);
      let backgrounds = [[9, 13, 22, 1]];
      let unsupportedImage = false;
      for (const node of ancestors.reverse()) {
        const parentStyle = getComputedStyle(node);
        const gradientColors = colorsIn(parentStyle.backgroundImage);
        if (parentStyle.backgroundImage !== "none" && gradientColors.length === 0) {
          unsupportedImage = true;
          break;
        }
        const backgroundColor = parseColor(parentStyle.backgroundColor);
        const layerColors = gradientColors.length ? gradientColors :
          (backgroundColor && backgroundColor[3] > 0 ? [backgroundColor] : []);
        if (!layerColors.length) continue;
        backgrounds = backgrounds.flatMap(background => layerColors
          .filter(color => color[3] > 0)
          .map(color => composite(color, background)));
      }
      if (unsupportedImage || !backgrounds.length) {
        errors.push(`unmeasurable text contrast: ${element.id || element.className || element.tagName}`);
        continue;
      }
      let opacity = 1;
      for (let node = element; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
      const fg = [foreground[0], foreground[1], foreground[2], foreground[3] * opacity];
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      const threshold = large ? 3 : 4.5;
      const lowest = Math.min(...backgrounds.map(background => {
        const visible = composite(fg, background);
        const fgLum = luminance(visible);
        const bgLum = luminance(background);
        return (Math.max(fgLum, bgLum) + 0.05) / (Math.min(fgLum, bgLum) + 0.05);
      }));
      if (lowest < threshold) {
        errors.push(`text contrast ${lowest.toFixed(2)} below ${threshold}: ${element.id || element.className || element.tagName}`);
      }
    }
    return [...new Set(errors)];
  });
  if (issues.length) throw new Error(`${label}: ${issues.slice(0, 12).join("; ")}`);
}

async function main() {
  const live = Boolean(process.env.LIVE_SITE_URL);
  const local = live ? null : await localServer();
  const url = live ? process.env.LIVE_SITE_URL : local.url;
  let browser;
  try {
    const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH ||
      (fs.existsSync(chromium.executablePath()) ? chromium.executablePath() : "/usr/bin/google-chrome");
    browser = await chromium.launch({ headless: true, executablePath });
    for (const viewport of viewports) {
      const page = await browser.newPage({ viewport });
      await page.addInitScript(() => localStorage.setItem("doa_onboarding_complete_v1", "1"));
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.__appReady === true);
      await page.locator("#appScreen").waitFor({ state: "visible" });
      await page.locator("#quickSearchOpen").click();
      await auditVisiblePage(page, `${viewport.width}x${viewport.height} search`);
      await page.locator("#quickSearchDialog button[data-i18n='dialogClose']").click();
      await page.locator("#playerView").selectOption("doa");
      await page.locator("#advisorToggle").click();
      await page.locator("#advisorPro > summary").click();
      await auditVisiblePage(page, `${viewport.width}x${viewport.height} DOA`);
      await page.locator("#advisorToggle").click();
      for (const section of ["audit", "optimizer", "tactics", "events"]) {
        await page.locator(`.tabs .tab[data-section="${section}"]`).click();
        await page.waitForTimeout(220);
        await auditVisiblePage(page, `${viewport.width}x${viewport.height} ${section}`);
        await page.locator("#advisorToggle").click();
        await page.waitForTimeout(220);
        await auditVisiblePage(page, `${viewport.width}x${viewport.height} ${section} help`);
        await page.locator("#advisorToggle").click();
      }
      await page.locator("button[onclick=\"openEventSub('ev-bag', this)\"]").click();
      await page.locator("#ev-bag .card:has(#bagOut) [data-calc-action='demo']").click();
      await page.locator("#bagOut").waitFor({ state: "visible" });
      const errors = await page.locator("#bagOut").evaluate(result => {
        const parse = value => {
          const match = value.match(/^rgba?\(([^)]+)\)$/);
          if (!match) return null;
          const parts = match[1].split(",").map(Number);
          return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
        };
        const composite = (front, back) => [
          front[0] * front[3] + back[0] * (1 - front[3]),
          front[1] * front[3] + back[1] * (1 - front[3]),
          front[2] * front[3] + back[2] * (1 - front[3]), 1
        ];
        const luminance = color => {
          const linear = color.slice(0, 3).map(value => {
            const channel = value / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
        };
        const issues = [];
        const textContent = result.innerText;
        if (!/\d/.test(textContent) || /NaN|undefined|Infinity/.test(textContent)) {
          issues.push("result is empty or invalid");
        }
        const root = document.scrollingElement || document.documentElement;
        if (root.scrollWidth > root.clientWidth) issues.push("result causes horizontal overflow");
        for (const element of [result, ...result.querySelectorAll("*")]) {
          if (!element.getClientRects().length) continue;
          const text = Array.from(element.childNodes).filter(node => node.nodeType === Node.TEXT_NODE)
            .map(node => node.textContent).join("").trim();
          if (!text) continue;
          const style = getComputedStyle(element);
          const foreground = parse(style.color);
          let background = [0, 0, 0, 0];
          for (let parent = element; parent; parent = parent.parentElement) {
            const parentStyle = getComputedStyle(parent);
            if (parentStyle.backgroundImage !== "none") {
              issues.push("result background image cannot be measured");
              break;
            }
            const color = parse(parentStyle.backgroundColor);
            if (!color) { issues.push("result background color cannot be measured"); break; }
            const alpha = background[3] + color[3] * (1 - background[3]);
            if (alpha) {
              background = [
                (background[0] * background[3] + color[0] * color[3] * (1 - background[3])) / alpha,
                (background[1] * background[3] + color[1] * color[3] * (1 - background[3])) / alpha,
                (background[2] * background[3] + color[2] * color[3] * (1 - background[3])) / alpha,
                alpha
              ];
            }
            if (alpha >= 0.999) break;
          }
          if (!foreground || background[3] < 0.999) { issues.push("result color cannot be measured"); continue; }
          const fg = luminance(composite(foreground, background));
          const bg = luminance(background);
          const contrast = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
          const size = parseFloat(style.fontSize);
          const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
          if (contrast < (large ? 3 : 4.5)) issues.push(`result text contrast ${contrast.toFixed(2)} below WCAG AA`);
          if (/\d/.test(text) && !style.fontVariantNumeric.includes("tabular-nums")) issues.push("result numbers lack tabular figures");
          if (size < 12) issues.push("result text smaller than 12px");
        }
        return [...new Set(issues)];
      });
      if (errors.length) throw new Error(`${viewport.width}x${viewport.height}: ${errors.join("; ")}`);
      if (!live) {
        const screenshotDir = path.join(__dirname, "..", "test-results", "visual-critic");
        fs.mkdirSync(screenshotDir, { recursive: true });
        await page.screenshot({ path: path.join(screenshotDir, `ui-${viewport.width}x${viewport.height}.png`) });
      }
      console.log(`${viewport.width}x${viewport.height}: overflow and result contrast/legibility OK`);
      await page.close();
    }
  } finally {
    if (browser) await browser.close();
    if (local) local.server.kill();
  }
}

main().catch(error => {
  console.error(process.env.LIVE_SITE_URL ? "Live visual audit failed." : `Visual audit failed: ${error.message}`);
  process.exitCode = 1;
});
