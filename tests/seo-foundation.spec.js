const { test, expect } = require("@playwright/test");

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
  await expect(page.locator('link[hreflang]')).toHaveCount(0);

  const structuredData = await page.locator("#siteStructuredData").textContent();
  const schema = JSON.parse(structuredData);
  expect(schema["@type"]).toBe("WebApplication");
  expect(schema.url).toMatch(/^https?:\/\/[^/]+\/$/);
  expect(schema.isAccessibleForFree).toBe(true);

  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain("Allow: /");

  const config = await page.evaluate(() => ({
    ...window.SITE_CONFIG,
    frozen: Object.isFrozen(window.SITE_CONFIG)
  }));
  expect(config).toEqual({
    appBaseUrl: new URL("/", page.url()).href,
    brand: "DOA • Kingshot Nexus Pro",
    appVersion: "34",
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
  const expected = new URL("/example.repo/", page.url()).href;
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", expected);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", expected);
  expect(await page.evaluate(() => window.SITE_CONFIG.appBaseUrl)).toBe(expected);
  const data = JSON.parse(await page.locator("#siteStructuredData").textContent());
  expect(data.url).toBe(expected);
  expect(data.image).toBe(new URL("app-icon.svg", expected).href);
});
