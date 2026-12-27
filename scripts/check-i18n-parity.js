#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const dataPath = path.join(root, "js", "data.js");
const htmlPath = path.join(root, "index.html");
const jsDir = path.join(root, "js");
const expectedLanguages = ["en", "pl", "de", "fr", "es", "pt", "it", "ru", "tr", "ar", "id", "ko", "ja", "zh"];

function fail(message) {
  console.error(message);
  process.exit(1);
}

const source = fs.readFileSync(dataPath, "utf8");
const context = vm.createContext({});
const serialized = vm.runInContext(
  `${source}\nJSON.stringify(LANG_PACK)`,
  context,
  { filename: "js/data.js" }
);
const pack = JSON.parse(serialized);
const languages = Object.keys(pack);

const unexpectedLanguages = languages.filter(language => !expectedLanguages.includes(language));
const missingLanguages = expectedLanguages.filter(language => !languages.includes(language));
if (unexpectedLanguages.length || missingLanguages.length) {
  fail(`Invalid language list.\nUnexpected: ${unexpectedLanguages.join(", ") || "none"}\nMissing: ${missingLanguages.join(", ") || "none"}`);
}

const allKeys = new Set(Object.values(pack).flatMap(values => Object.keys(values || {})));
const missingByLanguage = [];
for (const language of expectedLanguages) {
  const keys = new Set(Object.keys(pack[language] || {}));
  for (const key of allKeys) {
    if (!keys.has(key)) missingByLanguage.push(`${language}: ${key}`);
  }
}
if (missingByLanguage.length) {
  fail(`Missing translation keys:\n${missingByLanguage.join("\n")}`);
}

const html = fs.readFileSync(htmlPath, "utf8");
const htmlAttrRegex = /data-i18n(?:-placeholder|-aria-label|-title)?="([^"]+)"/g;
const htmlKeys = new Set();
let htmlMatch;
while ((htmlMatch = htmlAttrRegex.exec(html)) !== null) htmlKeys.add(htmlMatch[1]);

const jsKeys = new Set();
for (const file of fs.readdirSync(jsDir)) {
  if (!file.endsWith(".js")) continue;
  const content = fs.readFileSync(path.join(jsDir, file), "utf8");
  const keyRegex = /\b(?:t|tf)\(\s*['"]([^'"]+)['"]/g;
  let match;
  while ((match = keyRegex.exec(content)) !== null) {
    // dynamic keys are validated by base key group parity
    if (match[1] === "kvkDay") continue;
    jsKeys.add(match[1]);
  }
}

const usedKeys = [...new Set([...htmlKeys, ...jsKeys])];
const missingUsed = usedKeys.filter(key => !allKeys.has(key));
if (missingUsed.length) {
  fail(`Missing keys used by HTML/JS:\n${missingUsed.join("\n")}`);
}

console.log(`i18n parity OK: ${expectedLanguages.length} languages, ${allKeys.size} keys, ${usedKeys.length} used keys.`);
