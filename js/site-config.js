(function () {
  "use strict";

  const appUrl = new URL("../", document.currentScript.src).href;
  const config = Object.freeze({
    appBaseUrl: appUrl,
    brand: "DOA • Kingshot Nexus Pro",
    appVersion: "34"
  });
  window.SITE_CONFIG = config;

  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical) canonical.setAttribute("href", appUrl);

  let ogUrl = document.querySelector('meta[property="og:url"]');
  if (!ogUrl) {
    ogUrl = document.createElement("meta");
    ogUrl.setAttribute("property", "og:url");
    document.head.appendChild(ogUrl);
  }
  ogUrl.setAttribute("content", appUrl);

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
      "@type": "WebApplication",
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
