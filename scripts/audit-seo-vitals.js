#!/usr/bin/env node
"use strict";

const { chromium } = require("@playwright/test");
const { spawn } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");

const viewports = [
  [375, 812], [390, 844], [412, 915], [768, 1024], [1280, 800]
];

async function startServer() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const port = probe.address().port;
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  const url = `http://127.0.0.1:${port}/`;
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], {
    cwd: path.join(__dirname, ".."), stdio: "ignore"
  });
  let exited = false;
  server.once("exit", () => { exited = true; });
  server.once("error", () => { exited = true; });
  for (let i = 0; i < 100 && !exited; i++) {
    try {
      if ((await fetch(url)).ok) return { url, server };
    } catch (_) {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  server.kill();
  throw new Error("Local server did not start");
}

async function main() {
  const failures = [];
  const { url, server } = await startServer();
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || "/usr/bin/google-chrome"
    });
    const configPage = await browser.newPage();
    await configPage.goto(url, { waitUntil: "domcontentloaded" });
    const config = await configPage.evaluate(() => ({
      base: window.SITE_CONFIG?.productionUrl,
      languages: window.SITE_CONFIG?.languages
    }));
    await configPage.close();
    if (!config.base || !Array.isArray(config.languages)) throw new Error("Missing production URL or languages in site configuration");

    const robots = await fetch(new URL("robots.txt", url));
    if (!robots.ok) failures.push(`robots.txt returned HTTP ${robots.status}`);
    else {
      const text = await robots.text();
      if (!/^\s*user-agent\s*:\s*\*/im.test(text)) failures.push("robots.txt lacks a wildcard user-agent");
      if (/^\s*disallow\s*:\s*\/\s*(?:#.*)?$/im.test(text)) failures.push("robots.txt disallows the entire site");
      const sitemapUrl = new URL("sitemap.xml", config.base).href;
      if (!text.split(/\r?\n/).some(line => line.trim() === `Sitemap: ${sitemapUrl}`)) {
        failures.push("robots.txt lacks the configured production sitemap URL");
      }
    }

    const sitemap = await fetch(new URL("sitemap.xml", url));
    if (sitemap.status === 404) {
      failures.push("sitemap.xml is absent: generate it with the real absolute deployment URL");
    } else if (!sitemap.ok) {
      failures.push(`sitemap.xml returned HTTP ${sitemap.status}`);
    } else {
      const xml = await sitemap.text();
      const page = await browser.newPage();
      const issue = await page.evaluate(({ source, base, languages }) => {
        const doc = new DOMParser().parseFromString(source, "application/xml");
        const root = doc.documentElement;
        if (doc.querySelector("parsererror") || root.localName !== "urlset" ||
            root.namespaceURI !== "http://www.sitemaps.org/schemas/sitemap/0.9") return "invalid sitemap XML or namespace";
        const entries = Array.from(root.children);
        const ns = "http://www.sitemaps.org/schemas/sitemap/0.9";
        if (!entries.length || entries.length > 50000 ||
            entries.some(entry => entry.localName !== "url" || entry.namespaceURI !== ns)) {
          return "sitemap requires 1–50000 URL entries in the sitemap namespace";
        }
        const locations = [];
        for (const entry of entries) {
          const locs = Array.from(entry.children).filter(element => element.localName === "loc" && element.namespaceURI === ns);
          if (locs.length !== 1) return "each sitemap entry requires one loc";
          try {
            const loc = locs[0].textContent.trim();
            locations.push(loc);
            if (loc.length >= 2048 || !["http:", "https:"].includes(new URL(loc).protocol)) {
              return "sitemap loc must be an HTTP(S) URL shorter than 2048 characters";
            }
          } catch (_) { return "sitemap loc must be an absolute URL"; }
        }
        const expected = [base, ...languages.map(lang => {
          const target = new URL(base);
          target.searchParams.set("lang", lang);
          return target.href;
        })];
        if (expected.some(location => !locations.includes(location))) return "sitemap is missing a configured language URL";
        return null;
      }, { source: xml, base: config.base, languages: config.languages });
      if (issue) failures.push(issue);
      await page.close();
    }

    for (const [width, height] of viewports) {
      const label = `${width}x${height}`;
      const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block" });
      const page = await context.newPage();
      page.on("pageerror", error => failures.push(`${label} page error: ${error.message}`));
      page.on("console", message => {
        if (message.type() !== "error") return;
        if (message.text().startsWith("X-Frame-Options may only be set via an HTTP header")) {
          return;
        } else {
          failures.push(`${label} console error: ${message.text()}`);
        }
      });
      try {
        const response = await page.goto(url, { waitUntil: "domcontentloaded" });
        if (!response || !response.ok()) throw new Error(`document HTTP ${response ? response.status() : "unavailable"}`);
        await page.waitForFunction(() => window.__appReady === true, null, { timeout: 15000 });
        const result = await page.evaluate(() => {
          const get = selector => document.querySelector(selector)?.getAttribute("content")?.trim();
          const root = document.scrollingElement || document.documentElement;
          const issues = [];
          if (!document.title.trim()) issues.push("missing title");
          if (!get('meta[name="description"]')) issues.push("missing description");
          if (!get('meta[name="viewport"]')) issues.push("missing viewport meta");
          if (!get('meta[property="og:title"]') || !get('meta[property="og:description"]')) issues.push("missing Open Graph metadata");
          if (/\bnoindex\b/i.test(get('meta[name="robots"]') || "")) issues.push("robots meta prevents indexing");
          const canonical = document.querySelector('link[rel="canonical"]');
          if (!canonical || canonical.href !== window.SITE_CONFIG?.appBaseUrl) issues.push("missing or inconsistent canonical URL");
          const scripts = document.querySelectorAll('script[type="application/ld+json"]');
          if (!scripts.length) issues.push("missing JSON-LD");
          for (const script of scripts) {
            try {
              const data = JSON.parse(script.textContent);
              if (!data["@context"] || !data["@type"]) issues.push("JSON-LD lacks context or type");
            } catch (_) { issues.push("invalid JSON-LD"); }
          }
          if (root.scrollWidth > root.clientWidth) issues.push(`horizontal overflow: ${root.scrollWidth}px > ${root.clientWidth}px`);
          return issues;
        });
        failures.push(...result.map(issue => `${label}: ${issue}`));
        if (!result.length) console.log(`${label}: metadata, JSON-LD and page overflow checks passed`);
      } catch (error) {
        failures.push(`${label}: ${error.message}`);
      } finally {
        await context.close();
      }
    }
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
  console.log("NOT CHECKED: HTTP framing protection, Core Web Vitals scores, guest workflows, backup/import/export workflows and CI workflow configuration.");
  for (const failure of failures) console.error(`FAIL: ${failure}`);
  if (failures.length) process.exitCode = 1;
}

main().catch(error => {
  console.error(`FAIL: ${error.message}`);
  process.exitCode = 1;
});
