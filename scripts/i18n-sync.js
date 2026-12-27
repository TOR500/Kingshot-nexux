#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const localesDir = path.join(root, "locales");
const jsDir = path.join(root, "js");
const partialsDir = path.join(root, "partials");
const htmlPath = path.join(root, "index.html");
const expectedLanguages = ["en", "pl", "de", "fr", "es", "pt", "it", "ru", "tr", "ar", "id", "ko", "ja", "zh"];

function fail(message) {
  console.error(message);
  process.exit(1);
}

function readLocale(lang) {
  const file = path.join(localesDir, `${lang}.json`);
  if (!fs.existsSync(file)) fail(`Missing locale file: locales/${lang}.json`);
  const raw = fs.readFileSync(file, "utf8");
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) fail(`Invalid JSON object in locales/${lang}.json`);
  return parsed;
}

function writeLocale(lang, values) {
  const file = path.join(localesDir, `${lang}.json`);
  fs.writeFileSync(file, JSON.stringify(values, null, 2) + "\n");
}

function collectUsedI18nKeys() {
  const htmlFiles = [htmlPath];
  if (fs.existsSync(partialsDir)) {
    for (const file of fs.readdirSync(partialsDir)) {
      if (file.endsWith(".html")) htmlFiles.push(path.join(partialsDir, file));
    }
  }
  const htmlAttrRegex = /data-i18n(?:-placeholder|-aria-label|-title)?="([^"]+)"/g;
  const keys = new Set();
  for (const file of htmlFiles) {
    const content = fs.readFileSync(file, "utf8");
    let match;
    while ((match = htmlAttrRegex.exec(content)) !== null) keys.add(match[1]);
  }

  const keyRegex = /\b(?:t|tf)\(\s*['"]([^'"]+)['"]/g;
  for (const file of fs.readdirSync(jsDir)) {
    if (!file.endsWith(".js")) continue;
    const content = fs.readFileSync(path.join(jsDir, file), "utf8");
    let match;
    while ((match = keyRegex.exec(content)) !== null) {
      if (match[1] === "kvkDay") continue;
      keys.add(match[1]);
    }
  }
  return keys;
}

function checkParity() {
  const packs = Object.fromEntries(expectedLanguages.map(lang => [lang, readLocale(lang)]));
  const allKeys = new Set(Object.values(packs).flatMap(values => Object.keys(values || {})));
  const missingByLanguage = [];
  for (const language of expectedLanguages) {
    const keys = new Set(Object.keys(packs[language] || {}));
    for (const key of allKeys) {
      if (!keys.has(key)) missingByLanguage.push(`${language}: ${key}`);
    }
  }
  if (missingByLanguage.length) fail(`Missing translation keys:\n${missingByLanguage.join("\n")}`);

  const usedKeys = collectUsedI18nKeys();
  const missingUsed = [...usedKeys].filter(key => !allKeys.has(key));
  if (missingUsed.length) fail(`Missing keys used by HTML/JS:\n${missingUsed.join("\n")}`);

  console.log(`i18n parity OK: ${expectedLanguages.length} languages, ${allKeys.size} keys, ${usedKeys.size} used keys.`);
}

function addKey(key, defaultValue = "") {
  if (!key || !/^[A-Za-z0-9._-]+$/.test(key)) fail("Provide --add <translationKey> using letters, numbers, dot, underscore or dash.");
  for (const lang of expectedLanguages) {
    const locale = readLocale(lang);
    if (!Object.prototype.hasOwnProperty.call(locale, key)) {
      locale[key] = lang === "en" && defaultValue ? defaultValue : (defaultValue || `TODO_${key}`);
      writeLocale(lang, locale);
    }
  }
  console.log(`Added missing key "${key}" across ${expectedLanguages.length} locale files.`);
}

function setKeys(valuesPath) {
  const updates = JSON.parse(fs.readFileSync(path.resolve(valuesPath), "utf8"));
  if (!updates || typeof updates !== "object" || Array.isArray(updates)) fail("Translation updates must be a JSON object.");
  const packs = Object.fromEntries(expectedLanguages.map(lang => [lang, readLocale(lang)]));
  for (const [key, translations] of Object.entries(updates)) {
    if (!/^[A-Za-z0-9._-]+$/.test(key) || !translations || typeof translations !== "object" || Array.isArray(translations)) {
      fail(`Invalid translations for key "${key}".`);
    }
    for (const language of expectedLanguages) {
      if (typeof translations[language] !== "string" || !translations[language].trim()) {
        fail(`Missing translation for "${key}" in ${language}.`);
      }
    }
  }
  for (const language of expectedLanguages) {
    for (const [key, translations] of Object.entries(updates)) packs[language][key] = translations[language];
    writeLocale(language, packs[language]);
  }
  console.log(`Updated ${Object.keys(updates).length} translation keys across ${expectedLanguages.length} locale files.`);
}

const args = process.argv.slice(2);
if (args.includes("--check")) {
  checkParity();
  process.exit(0);
}

const addIndex = args.indexOf("--add");
if (addIndex >= 0) {
  const key = args[addIndex + 1];
  const defaultIndex = args.indexOf("--default");
  const defaultValue = defaultIndex >= 0 ? args[defaultIndex + 1] || "" : "";
  addKey(key, defaultValue);
  process.exit(0);
}

const setIndex = args.indexOf("--set-file");
if (setIndex >= 0) {
  const filePath = args[setIndex + 1];
  if (!filePath) fail("Provide --set-file <jsonFile> with complete translations for all languages.");
  setKeys(filePath);
  process.exit(0);
}

console.log("Usage:");
console.log("  node scripts/i18n-sync.js --check");
console.log("  node scripts/i18n-sync.js --add <key> [--default \"value\"]");
console.log("  node scripts/i18n-sync.js --set-file <jsonFile>");
