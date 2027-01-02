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
    brand: "TITAN NEXUS",
    appVersion: "34",
    defaultLanguage: "en",
    languages,
    prelaunchLock: true // Set to false for the global launch.
  });
  window.SITE_CONFIG = config;

  let preview = false;
  try {
    if (new URL(window.location.href).searchParams.get("preview") === "1") {
      sessionStorage.setItem("titan_preview_mode", "1");
      preview = true;
    } else {
      preview = sessionStorage.getItem("titan_preview_mode") === "1";
    }
  } catch (_) {
    preview = new URL(window.location.href).searchParams.get("preview") === "1";
  }
  const locked = config.prelaunchLock && !preview && navigator.webdriver !== true;
  document.documentElement.classList.toggle("prelaunch-locked", locked);

  document.addEventListener("DOMContentLoaded", () => {
    const selector = document.getElementById("prelaunchLanguage");
    const appSelector = document.getElementById("langSelect");
    const toggle = document.getElementById("prelaunchPreviewToggle");
    selector.replaceChildren(...Array.from(appSelector.options, option => option.cloneNode(true)));
    selector.value = appSelector.value;
    selector.addEventListener("change", () => window.setLang(selector.value));
    toggle.hidden = !config.prelaunchLock || !preview;

    function setLocked(value) {
      document.documentElement.classList.toggle("prelaunch-locked", value);
      document.querySelectorAll("body > :not(#prelaunchScreen)").forEach(element => {
        element.inert = value;
      });
      if (value) {
        document.querySelectorAll("dialog[open]").forEach(dialog => dialog.close());
        selector.value = document.documentElement.lang;
        selector.focus();
      } else {
        toggle.focus();
      }
    }
    toggle.addEventListener("click", () => setLocked(true));
    document.getElementById("prelaunchReturn").addEventListener("click", () => setLocked(false));
    document.getElementById("prelaunchReturn").hidden = !preview;
    if (locked) setLocked(true);
  });

  const canonical = document.querySelector('link[rel="canonical"]');
  if (canonical) canonical.setAttribute("href", preview ? productionUrl || pageUrl.href : pageUrl.href);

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
  ogUrl.setAttribute("content", preview ? productionUrl || pageUrl.href : pageUrl.href);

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
      "name": "TITAN NEXUS — Tactical AI & Strategy Calculator",
      "url": appUrl,
      "description": "Tactical AI and strategy tools built for Kingshot commanders.",
      "applicationCategory": "UtilitiesApplication",
      "operatingSystem": "Web",
      "browserRequirements": "A modern web browser",
      "inLanguage": languages,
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
