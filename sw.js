const CACHE_NAME = "titan-nexus-v31-2-1";
const LANGUAGES = ["en", "pl", "de", "fr", "es", "pt", "it", "ru", "tr", "ar", "id", "ko", "ja", "zh"];
const APP_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./app-icon.svg",
  "./data.json",
  "./css/style.css",
  "./js/security.js",
  "./js/site-config.js",
  "./js/data.js",
  "./js/app.js",
  "./js/kingshot-codex.js",
  "./js/game-math.js",
  "./js/ocr.js",
  "./js/tactical-advisor.js",
  "./js/battle.js",
  "./js/calc-configs.js",
  "./js/calc-engine.js",
  "./js/calc-library.js",
  "./js/calculators.js",
  "./js/advisor-pro.js",
  "./js/unified-advisor.js",
  "./js/v15-tools.js",
  "./js/unified-event.js",
  "./js/commander-card.js",
  "./js/tactical-ui.js",
  "./partials/app-screen.html",
  "./partials/knowledge-hub.html",
  "./partials/tab-audit.html",
  "./partials/tab-events.html",
  "./partials/tab-optimizer.html",
  "./partials/tab-scanner.html",
  "./partials/tab-tactics.html",
  "./partials/tab-troops.html",
  ...LANGUAGES.map(language => `./locales/${language}.json`)
];

const refreshAsset = asset => new Request(asset, { cache: "reload" });

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache =>
    cache.addAll(APP_ASSETS.map(refreshAsset))
  ).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(key =>
      (key.startsWith("doa-nexus-static-") || key.startsWith("titan-nexus-")) && key !== CACHE_NAME)
      .map(key => caches.delete(key)))
  ).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () =>
      (await caches.match(request)) || caches.match(new URL("./index.html", self.registration.scope))
    ));
    return;
  }

  const url = new URL(request.url);
  if (!/\.(?:html|css|js|json|svg)$/i.test(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cacheKey = new Request(url.href.split("?")[0], { method: "GET" });
    const cached = await cache.match(cacheKey);
    const update = fetch(request).then(response => {
      if (response.ok) return cache.put(cacheKey, response.clone()).then(() => response);
      return response;
    });
    if (cached) {
      event.waitUntil(update.catch(() => {}));
      return cached;
    }
    return update;
  })());
});
