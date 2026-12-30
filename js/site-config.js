(function () {
  "use strict";

  const appUrl = new URL("../", document.currentScript.src).href;
  const productionUrl = document.querySelector('link[rel="canonical"]')?.href || null;
  const languages = Object.freeze(["en", "pl", "de", "fr", "es", "pt", "it", "ru", "tr", "ar", "id", "ko", "ja", "zh"]);
  const language = new URL(window.location.href).searchParams.get("lang");
  const urlLanguage = languages.includes(language) ? language : null;
  const pageUrl = new URL(appUrl);
  if (urlLanguage) pageUrl.searchParams.set("lang", urlLanguage);
  const config = Object.freeze({
    appBaseUrl: appUrl,
    productionUrl,
    brand: "DOA • Kingshot Nexus Pro",
    appVersion: "34",
    languages,
    applyUrlLanguage: () => urlLanguage ? window.setLang(urlLanguage) : Promise.resolve()
  });
  window.SITE_CONFIG = config;

  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical) canonical.setAttribute("href", pageUrl.href);

  document.querySelectorAll('link[rel="alternate"][hreflang]').forEach(link => {
    const alternate = new URL(appUrl);
    const lang = link.getAttribute("hreflang");
    if (languages.includes(lang)) alternate.searchParams.set("lang", lang);
    link.setAttribute("href", alternate.href);
  });

  let ogUrl = document.querySelector('meta[property="og:url"]');
  if (!ogUrl) {
    ogUrl = document.createElement("meta");
    ogUrl.setAttribute("property", "og:url");
    document.head.appendChild(ogUrl);
  }
  ogUrl.setAttribute("content", pageUrl.href);

  let ogImage = document.querySelector('meta[property="og:image"]');
  if (!ogImage) {
    ogImage = document.createElement("meta");
    ogImage.setAttribute("property", "og:image");
    document.head.appendChild(ogImage);
  }
  ogImage.setAttribute("content", new URL("app-icon.svg", appUrl).href);

  let twitterImage = document.querySelector('meta[name="twitter:image"]');
  if (!twitterImage) {
    twitterImage = document.createElement("meta");
    twitterImage.setAttribute("name", "twitter:image");
    document.head.appendChild(twitterImage);
  }
  twitterImage.setAttribute("content", new URL("app-icon.svg", appUrl).href);

  const existing = document.getElementById("siteStructuredData");
  if (!existing) {
    const data = {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      "name": config.brand,
      "url": appUrl,
      "description": "An independent fan-made web utility for Kingshot account planning, calculators, OCR, and alliance tools.",
      "applicationCategory": "UtilitiesApplication",
      "operatingSystem": "Web",
      "browserRequirements": "A modern web browser",
      "isAccessibleForFree": true,
      "image": new URL("app-icon.svg", appUrl).href
    };
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.id = "siteStructuredData";
    script.textContent = JSON.stringify(data);
    document.head.appendChild(script);
  }
})();
