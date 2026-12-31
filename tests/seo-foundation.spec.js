const { test, expect } = require("@playwright/test");
test.use({ serviceWorkers: "block" });
const languages = ["en", "pl", "de", "fr", "es", "pt", "it", "ru", "tr", "ar", "id", "ko", "ja", "zh"];
const production = "https://tor500.github.io/Kingshot-nexux/";

test("SEO foundation stays truthful and subpath-safe", async ({ page, request }) => {
  const consoleErrors = [];
  page.on("console", message => {
    if (message.type() === "error" &&
        !message.text().includes("X-Frame-Options may only be set")) {
      consoleErrors.push(message.text());
    }
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });

  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
    "content",
    /script-src 'self' 'unsafe-inline'/
  );
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "index, follow");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /Kingshot/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /^https?:\/\/[^/]+\/$/);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", /^https?:\/\//);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "manifest.json");
  await expect(page.locator('link[hreflang]')).toHaveCount(15);

  const structuredData = await page.locator("#siteStructuredData").textContent();
  const schema = JSON.parse(structuredData);
  expect(schema["@type"]).toBe("WebApplication");
  expect(schema.inLanguage).toEqual(languages);
  expect(schema.url).toMatch(/^https?:\/\/[^/]+\/$/);
  expect(schema.isAccessibleForFree).toBe(true);

  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain("Allow: /");
  expect(await (await request.get("/robots.txt")).text()).toContain(`Sitemap: ${production}sitemap.xml`);

  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const rawHtml = await (await request.get("/")).text();
  for (const lang of languages) {
    expect(rawHtml).toContain(`hreflang="${lang}" href="${production}?lang=${lang}"`);
  }
  const locations = await page.evaluate(xml => {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.querySelector("parsererror")) throw new Error("Invalid sitemap");
    return Array.from(doc.getElementsByTagNameNS("http://www.sitemaps.org/schemas/sitemap/0.9", "loc"), node => node.textContent);
  }, await sitemap.text());
  expect(locations).toEqual([production, ...languages.map(lang => `${production}?lang=${lang}`)]);

  const config = await page.evaluate(() => ({
    appBaseUrl: window.SITE_CONFIG.appBaseUrl,
    productionUrl: window.SITE_CONFIG.productionUrl,
    brand: window.SITE_CONFIG.brand,
    appVersion: window.SITE_CONFIG.appVersion,
    languages: window.SITE_CONFIG.languages,
    frozen: Object.isFrozen(window.SITE_CONFIG)
  }));
  expect(config).toEqual({
    appBaseUrl: new URL("/", page.url()).href,
    productionUrl: production,
    brand: "TITAN NEXUS",
    appVersion: "34",
    languages,
    frozen: true
  });
  expect(consoleErrors).toEqual([]);
});

test("configuration resolves a dotted GitHub Pages subpath", async ({ page }) => {
  await page.route("**/example.repo/**", async route => {
    const url = new URL(route.request().url());
    url.pathname = url.pathname.replace(/^\/example\.repo\//, "/");
    const response = await route.fetch({ url: url.href });
    await route.fulfill({ response });
  });
  await page.goto("/example.repo/index.html?source=test#section", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => bootstrapReady);
  await page.waitForLoadState("load");
  const expected = new URL("/example.repo/", page.url()).href;
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", expected);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", expected);
  expect(await page.evaluate(() => window.SITE_CONFIG.appBaseUrl)).toBe(expected);
  const data = JSON.parse(await page.locator("#siteStructuredData").textContent());
  expect(data.url).toBe(expected);
  expect(data.image).toBe(new URL("app-icon.svg", expected).href);
});

test("language alternates select real translations and canonical URLs", async ({ browser }, testInfo) => {
  test.setTimeout(120000);
  const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
  const page = await context.newPage();
  try {
    await page.route("**/example.repo/**", async route => {
      const url = new URL(route.request().url());
      url.pathname = url.pathname.replace(/^\/example\.repo\//, "/");
      const response = await route.fetch({ url: url.href });
      await route.fulfill({ response });
    });
    await page.goto("/example.repo/?lang=pl", { waitUntil: "domcontentloaded" });
    await page.evaluate(() => bootstrapReady);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.selectOption("#langSelect", "pl");
    await expect(page.locator("html")).toHaveAttribute("lang", "pl");
    await expect(page.locator("#langSelect")).toHaveValue("pl");
    await expect.poll(() => page.evaluate(() => localStorage.getItem("doa_lang"))).toBe("pl");
    let selectedLang = "pl";
    for (const lang of languages) {
      await page.goto(`/example.repo/?lang=${lang}`, { waitUntil: "domcontentloaded" });
      await page.evaluate(() => bootstrapReady);
      await page.waitForLoadState("load");
      await expect(page.locator("html")).toHaveAttribute("lang", selectedLang);
      await page.selectOption("#langSelect", lang);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("#langSelect")).toHaveValue(lang);
      await expect.poll(() => page.evaluate(() => localStorage.getItem("doa_lang"))).toBe(lang);
      selectedLang = lang;
      const base = new URL("/example.repo/", page.url()).href;
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${base}?lang=${lang}`);
      for (const alternate of languages) {
        await expect(page.locator(`link[hreflang="${alternate}"]`)).toHaveAttribute("href", `${base}?lang=${alternate}`);
      }
      await expect(page.locator('link[hreflang="x-default"]')).toHaveAttribute("href", base);
      const locale = await (await page.request.get(`/locales/${lang}.json`)).json();
      await expect(page.locator('[data-i18n="subTitle"]')).toHaveText(locale.subTitle);
    }
    await page.goto("/example.repo/?lang=invalid&tracking=1", { waitUntil: "domcontentloaded" });
    await page.evaluate(() => bootstrapReady);
    await page.waitForLoadState("load");
    await expect(page.locator("html")).toHaveAttribute("lang", selectedLang);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new URL("/example.repo/", page.url()).href);
  } finally {
    await context.close();
  }
});
