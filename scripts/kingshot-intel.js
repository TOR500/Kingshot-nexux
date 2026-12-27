#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");

const OUTPUT_PATH = path.resolve(__dirname, "..", "docs", "live-intel.md");
const NOW = new Date();
const TIMESTAMP = NOW.toISOString();
const KEYWORDS = [
  "kingshot", "update", "patch", "event", "schedule", "kvk", "svs",
  "hall of governors", "hog", "war academy", "t11", "hero", "balance", "skill"
];
const SOURCES = [
  "https://playkingshot.com/news",
  "https://www.facebook.com/KingshotGlobal/",
  "https://www.reddit.com/r/Kingshot/",
  "https://www.youtube.com/results?search_query=kingshot+update",
  "https://kingshot.fandom.com/wiki/Kingshot_Wiki"
];

function stripTags(text) {
  return text
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchWithTimeout(url, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": "Kingshot-Scout/1.0 (+GitHub Actions)" },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

function extractTitle(html, fallbackUrl) {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return fallbackUrl;
  return stripTags(match[1]).slice(0, 120) || fallbackUrl;
}

function extractSignals(text) {
  const compact = stripTags(text);
  const fragments = compact
    .split(/(?<=[.!?])\s+|\s+\|\s+|\s+•\s+/)
    .map(line => line.trim())
    .filter(line => line.length >= 40 && line.length <= 280);
  const lowered = new Set();
  const signals = [];
  for (const fragment of fragments) {
    const low = fragment.toLowerCase();
    if (!KEYWORDS.some(keyword => low.includes(keyword))) continue;
    if (lowered.has(low)) continue;
    lowered.add(low);
    signals.push(fragment);
    if (signals.length >= 3) break;
  }
  return signals;
}

function ensureBaseDocument() {
  if (fs.existsSync(OUTPUT_PATH)) return;
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(
    OUTPUT_PATH,
    "# Kingshot Live Intel\n\nAutomatyczny dziennik skanów źródeł publicznych (aktualizacje, patche, eventy i zmiany mechanik).\n",
    "utf8"
  );
}

async function main() {
  ensureBaseDocument();
  const existing = fs.readFileSync(OUTPUT_PATH, "utf8");
  const existingLower = existing.toLowerCase();
  const isInitialFile = !existing.includes("## Scan ");

  const findings = [];
  for (const url of SOURCES) {
    try {
      const html = await fetchWithTimeout(url);
      const title = extractTitle(html, url);
      const signals = extractSignals(html).filter(signal => !existingLower.includes(signal.toLowerCase()));
      if (signals.length > 0) findings.push({ url, title, signals });
    } catch (error) {
      findings.push({
        url,
        title: url,
        signals: [`Source check failed: ${error.message}`]
      });
    }
  }

  const newSignals = findings.some(source => source.signals.some(signal => !signal.toLowerCase().startsWith("source check failed:")));
  if (!newSignals) {
    if (isInitialFile) {
      const baselineBlock = [
        "",
        `## Scan ${TIMESTAMP}`,
        "- **Initial baseline scan**",
        "  - No new update signals detected in tracked public sources during this run.",
        ...SOURCES.map(url => `  - Source checked: ${url}`),
        ""
      ].join("\n");
      fs.writeFileSync(OUTPUT_PATH, `${existing.trimEnd()}\n${baselineBlock}`, "utf8");
      console.log("Created initial baseline intel entry.");
      return;
    }
    console.log("No new intel signals found.");
    return;
  }

  const block = [
    "",
    `## Scan ${TIMESTAMP}`,
    ...findings.flatMap(source => {
      const cleanSignals = source.signals.filter(signal => !signal.toLowerCase().startsWith("source check failed:"));
      if (cleanSignals.length === 0) return [];
      return [
        `- **${source.title}**`,
        `  - Source: ${source.url}`,
        ...cleanSignals.map(signal => `  - ${signal}`)
      ];
    }),
    ""
  ].join("\n");

  fs.writeFileSync(OUTPUT_PATH, `${existing.trimEnd()}\n${block}`, "utf8");
  console.log(`Updated ${path.relative(path.resolve(__dirname, ".."), OUTPUT_PATH)} with new intel.`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
