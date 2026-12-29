#!/usr/bin/env node
const { chromium } = require("@playwright/test");
const { createHash } = require("node:crypto");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const password = "test-member-pass";
const languages = ["en", "pl", "de", "fr", "es", "pt", "it", "ru", "tr", "ar", "id", "ko", "ja", "zh"];
const sections = ["audit", "optimizer", "tactics", "events"];

async function startServer() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const port = probe.address().port;
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], {
    cwd: path.join(__dirname, ".."),
    stdio: "ignore"
  });
  let failure;
  server.once("error", error => { failure = error; });
  server.once("exit", code => { failure = new Error(`Local server exited (${code})`); });
  const url = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (failure) throw failure;
    try {
      const response = await fetch(url);
      if (response.ok) return { server, url };
    } catch (_) {
      // Wait until the child server is listening.
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  server.kill();
  throw new Error("Local server did not become ready");
}

async function main() {
  const local = process.env.UX_AUDIT_URL ? null : await startServer();
  const baseURL = process.env.UX_AUDIT_URL || local.url;
  let browser;
  const issues = new Set();
  let snapshots = 0;
  try {
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || "/usr/bin/google-chrome"
    });
    for (const language of languages) {
      const translations = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "locales", `${language}.json`), "utf8"));
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await page.goto(baseURL, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.__appReady === true);
      await page.evaluate(() => localStorage.setItem("doa_onboarding_complete_v1", "1"));
      await page.selectOption("#langSelect", language);
      await page.waitForFunction(({ language, title }) =>
        document.documentElement.lang === language &&
        document.querySelector("#loginScreen [data-i18n='loginTitle']")?.textContent.trim() === title,
      { language, title: translations.loginTitle });
      await page.evaluate(hash => {
        appConfig = { ...appConfig, memberPassHash: hash };
      }, createHash("sha256").update(password).digest("hex"));
      await page.fill("#passInput", password);
      await page.click("button[data-i18n='loginBtn']");
      await page.locator("#appScreen").waitFor({ state: "visible" });

      async function inspect(section, state) {
        snapshots++;
        const found = await page.evaluate(({ section, translations }) => {
          const root = document.querySelector(`.sec[data-tab="${section}"]`);
          if (!root) return [`missing section ${section}`];
          const visible = element => {
            for (let parent = element.parentElement; parent; parent = parent.parentElement) {
              if (parent.matches("details:not([open])") &&
                  !parent.querySelector(":scope > summary")?.contains(element)) return false;
            }
            const style = getComputedStyle(element);
            return element.getClientRects().length > 0 && style.visibility !== "hidden" &&
              style.visibility !== "collapse" && style.display !== "none";
          };
          const clean = text => text.replace(/\s+/g, " ").trim();
          const describe = element => {
            const heading = element.querySelector("h1, h2, h3, h4");
            return clean(heading?.innerText || element.id || element.className || element.tagName).slice(0, 100);
          };
          const description = scope => Array.from(scope.querySelectorAll("p[data-i18n], [data-i18n].info-box, [data-i18n].description, [data-i18n].calc-description"))
            .some(element => {
              const text = clean(element.innerText);
              const key = element.dataset.i18n;
              return visible(element) && typeof translations[key] === "string" &&
                text === clean(translations[key]) && text !== key &&
                text.length >= 8 && (text.match(/\p{L}/gu) || []).length >= 4 &&
                (!scope.matches(".card") || element.closest(".card") === scope) &&
                !element.closest(".res, [role='status']") && !element.querySelector("input, select, textarea, button");
            });
          const result = [];
          if (!visible(root)) return [`section ${section} is not visible`];
          if (!description(root)) result.push(`section ${section}: missing visible localized description`);
          const viewportRoot = document.scrollingElement || document.documentElement;
          if (viewportRoot.scrollWidth > viewportRoot.clientWidth) {
            result.push(`section ${section}: horizontal overflow at ${innerWidth}x${innerHeight}`);
          }
          const design = getComputedStyle(document.documentElement);
          for (const [token, expected] of Object.entries({
            "--bg": "#090d16", "--accent": "#f59e0b", "--info": "#38bdf8",
            "--mythic": "#ff4d4f", "--epic": "#a855f7", "--rare": "#3b82f6"
          })) {
            if (design.getPropertyValue(token).trim().toLowerCase() !== expected) {
              result.push(`design token ${token} is inconsistent`);
            }
          }
          const bodyFont = getComputedStyle(document.body).fontFamily;
          for (const heading of root.querySelectorAll("h1, h2, h3")) {
            if (visible(heading) && getComputedStyle(heading).fontFamily !== bodyFont) {
              result.push(`heading typography differs from body: ${heading.id || heading.tagName}`);
            }
          }
          const layers = Array.from(document.querySelectorAll("body *")).filter(element => {
            if (!visible(element) || element.closest("#miniAndrzej,#toastRegion,dialog")) return false;
            const style = getComputedStyle(element);
            return ["absolute", "fixed"].includes(style.position) && Number(style.zIndex) >= 100;
          });
          for (let first = 0; first < layers.length; first++) {
            const a = layers[first];
            for (let second = first + 1; second < layers.length; second++) {
              const b = layers[second];
              if (a.contains(b) || b.contains(a)) continue;
              const aRect = a.getBoundingClientRect();
              const bRect = b.getBoundingClientRect();
              const overlap = Math.max(0, Math.min(aRect.right, bRect.right) - Math.max(aRect.left, bRect.left)) *
                Math.max(0, Math.min(aRect.bottom, bRect.bottom) - Math.max(aRect.top, bRect.top));
              const smaller = Math.min(aRect.width * aRect.height, bRect.width * bRect.height);
              if (smaller > 0 && overlap / smaller > 0.35) {
                result.push(`overlapping positioned layers: ${a.id || a.className} / ${b.id || b.className}`);
              }
            }
          }

          for (const card of root.querySelectorAll(".card")) {
            if (!visible(card)) continue;
            const own = selector => Array.from(card.querySelectorAll(selector))
              .filter(element => element.closest(".card") === card);
            const controls = own("input:not([type='hidden']), select").filter(visible);
            const isCalculator = own("button[onclick], [data-calc-action], .res").some(element =>
              element.matches(".res, [data-calc-action]") || /\b(?:calc|calculate|simulate)\w*\s*\(/i.test(element.getAttribute("onclick") || ""));
            const name = describe(card);
            if (!description(card)) result.push(`card "${name}": missing visible localized description`);
            if (isCalculator && controls.length > 6) result.push(`calculator "${name}": ${controls.length} visible inputs/selects (maximum 6)`);
          }

          const elements = [root, ...root.querySelectorAll("*")].filter(visible);
          for (const element of elements) {
            for (const [attribute, target] of [
              ["data-i18n", null], ["data-i18n-placeholder", "placeholder"],
              ["data-i18n-title", "title"], ["data-i18n-aria-label", "aria-label"]
            ]) {
              const key = element.getAttribute(attribute);
              if (!key) continue;
              const text = clean(target ? element.getAttribute(target) || "" : element.textContent);
              if (!(key in translations)) result.push(`missing translation key "${key}"`);
              else if (text === key && translations[key] !== key) result.push(`raw translation key "${key}"`);
            }
            if (element.matches("input, textarea, select") && /^(?:NaN|undefined|null|[+-]?Infinity)$/i.test(element.value.trim())) {
              result.push(`invalid value "${element.value}" in ${element.id || element.tagName}`);
            }
            for (const node of element.childNodes) {
              if (node.nodeType !== Node.TEXT_NODE) continue;
              const text = clean(node.textContent);
              const invalid = text.match(/(?:^|[^\p{L}\p{N}_])(?:NaN|undefined|null|[+-]?Infinity)(?=$|[^\p{L}\p{N}_])/u);
              if (invalid) result.push(`invalid rendered text "${invalid[0].trim()}" in ${describe(element)}`);
              if (text in translations && translations[text] !== text) result.push(`raw translation key "${text}"`);
            }
          }
          return result;
        }, { section, translations });
        for (const issue of found) issues.add(`${language}/${section}/${state}: ${issue}`);
      }

      for (const section of sections) {
        const tab = page.locator(`.primary-nav .tab[data-section="${section}"]`);
        if (await tab.count() !== 1) {
          issues.add(`${language}: expected one primary tab for ${section}`);
          continue;
        }
        await tab.click();
        await inspect(section, "default");
        const subtabs = page.locator(`.sec[data-tab="${section}"] .subtabs .subtab`);
        const count = await subtabs.count();
        for (let i = 0; i < count; i++) {
          const subtab = subtabs.nth(i);
          if (!await subtab.isVisible()) continue;
          const label = (await subtab.innerText()).trim();
          await subtab.click();
          await inspect(section, label);
        }
      }
      await page.close();
    }
  } finally {
    if (browser) await browser.close();
    if (local && local.server.exitCode === null && local.server.signalCode === null) {
      const stopped = new Promise(resolve => local.server.once("exit", resolve));
      local.server.kill();
      await stopped;
    }
  }
  if (issues.size) {
    console.error(`UX clarity audit failed (${issues.size} findings, ${snapshots} rendered states):`);
    for (const issue of issues) console.error(`- ${issue}`);
    process.exitCode = 1;
  } else {
    console.log(`UX clarity audit passed (${snapshots} rendered states, ${languages.join("/")}).`);
  }
}

main().catch(error => {
  console.error("UX clarity audit could not complete:", error);
  process.exitCode = 1;
});
