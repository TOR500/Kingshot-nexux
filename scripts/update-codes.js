const fs = require("node:fs/promises");
const path = require("node:path");

const SOURCES = [
  {
    name: "Kingshot.net",
    url: "https://kingshot.net/redeem-codes/",
    parse: parseKingshotPage,
    accept: "text/html",
  },
  {
    name: "Reddit r/KingShot",
    url: "https://www.reddit.com/r/KingShot/new.json?limit=100&raw_json=1",
    parse: parseRedditPosts,
    accept: "application/json",
  },
];

const EXCLUDED_WORDS = new Set([
  "ACTIVE",
  "CODES",
  "EXPIRED",
  "EXPIRES",
  "GIFT",
  "KINGSHOT",
  "LATEST",
  "NEW",
  "REDEEM",
  "WORKING",
]);

function normalizeCode(value) {
  const code = value.trim().toUpperCase();
  if (!/^[A-Z0-9]{5,24}$/.test(code) || !/[A-Z]/.test(code)) return null;
  if (EXCLUDED_WORDS.has(code)) return null;
  return code;
}

function findCodes(text, { requireContext = false } = {}) {
  const codes = new Set();
  const lines = text.split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const contextual = /\b(?:code|codes|redeem)\b/i.test(line);
    if (requireContext && !contextual) continue;

    for (const match of line.matchAll(/\b[A-Z0-9]{5,24}\b/gi)) {
      const code = normalizeCode(match[0]);
      if (!code) continue;

      const explicit = /[`<>]/.test(line);
      if (explicit || contextual || /\d/.test(code) || code.length >= 11) {
        codes.add(code);
      }
    }
  }

  return [...codes];
}

function htmlToText(html) {
  return html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(?:p|li|tr|div|h[1-6])>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]+/g, " ");
}

function parseKingshotPage(html) {
  const headings = [...html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)];
  const codes = new Set();

  for (let index = 0; index < headings.length; index += 1) {
    const heading = htmlToText(headings[index][2]);
    if (!/\b(?:active|working|current|valid|new|latest)\b/i.test(heading)) {
      continue;
    }

    const start = headings[index].index + headings[index][0].length;
    const nextHeading = headings[index + 1];
    const end = nextHeading ? nextHeading.index : html.length;
    const section = html.slice(start, end);
    const text = htmlToText(section);

    for (const code of findCodes(text)) codes.add(code);

    for (const match of section.matchAll(/<(?:code|kbd)\b[^>]*>([\s\S]*?)<\/(?:code|kbd)>/gi)) {
      const code = normalizeCode(htmlToText(match[1]));
      if (code) codes.add(code);
    }
  }

  return [...codes];
}

function parseRedditPosts(payload, now = Date.now()) {
  const posts = payload?.data?.children;
  if (!Array.isArray(posts)) throw new Error("Reddit returned an unexpected response.");

  const codes = new Set();
  const maxAgeSeconds = 30 * 24 * 60 * 60;

  for (const { data: post } of posts) {
    if (!post || typeof post.created_utc !== "number") continue;
    if (now / 1000 - post.created_utc > maxAgeSeconds) continue;

    const text = `${post.title || ""}\n${post.selftext || ""}`;
    if (!/\b(?:code|codes|redeem)\b/i.test(text)) continue;
    if (/\b(?:expired|no longer working|invalid|inactive|not working)\b/i.test(text)) {
      continue;
    }

    for (const code of findCodes(text, { requireContext: true })) codes.add(code);
    for (const match of text.matchAll(/`([^`]+)`/g)) {
      const code = normalizeCode(match[1]);
      if (code) codes.add(code);
    }
  }

  return [...codes];
}

async function fetchSource(source) {
  const response = await fetch(source.url, {
    headers: {
      Accept: source.accept,
      "User-Agent": "KingshotNexuxCodeUpdater/1.0 (public code list)",
    },
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    throw new Error(`${source.name} returned HTTP ${response.status}.`);
  }

  const payload = source.accept === "application/json"
    ? await response.json()
    : await response.text();
  return source.parse(payload);
}

function mergeCodes(data, candidates) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("data.json must contain a JSON object.");
  }
  if (!Array.isArray(data.codes) || !data.codes.every((code) => typeof code === "string")) {
    throw new Error("data.json must contain a string array named codes.");
  }

  const existing = new Set(data.codes.map((code) => code.toUpperCase()));
  const added = [];
  for (const candidate of candidates) {
    const code = normalizeCode(candidate);
    if (code && !existing.has(code)) {
      existing.add(code);
      data.codes.push(code);
      added.push(code);
    }
  }

  return added;
}

async function main() {
  const results = await Promise.allSettled(SOURCES.map(fetchSource));
  const successful = results.filter((result) => result.status === "fulfilled");
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      console.warn(`Could not fetch ${SOURCES[index].name}: ${result.reason.message}`);
    }
  });
  if (successful.length === 0) {
    throw new Error("All public code sources failed; data.json was not changed.");
  }

  const dataPath = path.join(process.cwd(), "data.json");
  const data = JSON.parse(await fs.readFile(dataPath, "utf8"));
  const candidates = successful.flatMap((result) => result.value);
  const added = mergeCodes(data, candidates);

  if (added.length === 0) {
    console.log("No new active codes found.");
    return;
  }

  await fs.writeFile(dataPath, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`Added ${added.length} code(s): ${added.join(", ")}`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { mergeCodes, parseKingshotPage, parseRedditPosts };
