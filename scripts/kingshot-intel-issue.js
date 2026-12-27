#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const TITLE_PATH = path.join(ROOT, ".intel-issue-title.txt");
const BODY_PATH = path.join(ROOT, ".intel-issue-body.md");
const TIMESTAMP = new Date().toISOString();
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 DOA-Kingshot-Intel/1.0";
const SOURCES = [
  { name: "Reddit r/Kingshot — najnowsze (JSON)", url: "https://www.reddit.com/r/Kingshot/new.json?limit=30&raw_json=1", format: "reddit", group: "community" },
  { name: "Reddit r/Kingshot — najnowsze (RSS)", url: "https://www.reddit.com/r/Kingshot/new/.rss?limit=30", format: "rss", group: "community" },
  { name: "Reddit r/Kingshot — guide i spreadsheet (JSON)", url: "https://www.reddit.com/r/Kingshot/search.json?q=guide%20OR%20spreadsheet&restrict_sr=1&sort=new&limit=20&raw_json=1", format: "reddit", group: "community" },
  { name: "Reddit r/Kingshot — meta i bug (JSON)", url: "https://www.reddit.com/r/Kingshot/search.json?q=meta%20OR%20bug&restrict_sr=1&sort=new&limit=20&raw_json=1", format: "reddit", group: "community" },
  { name: "Reddit r/Kingshot — guide i meta (RSS)", url: "https://www.reddit.com/r/Kingshot/search.rss?q=guide%20OR%20spreadsheet%20OR%20meta&restrict_sr=1&sort=new&limit=20", format: "rss", group: "community" },
  { name: "Google News — Kingshot update, hero, event (RSS)", url: "https://news.google.com/rss/search?q=%22Kingshot%22%20game%20(update%20OR%20hero%20OR%20event)&hl=en-US&gl=US&ceid=US:en", format: "rss", group: "news" },
  { name: "DuckDuckGo — Kingshot update, hero, event (RSS)", url: "https://duckduckgo.com/rss/?q=%22Kingshot%22%20game%20update%20OR%20hero%20OR%20event", format: "rss", group: "news" },
  { name: "Oficjalne aktualności Kingshot", url: "https://playkingshot.com/news", format: "html", group: "official" },
  { name: "Community wiki — przewodniki", url: "https://kingshot.wiki/guides", format: "html", group: "wiki" },
  { name: "Community wiki — Hero Rally", url: "https://kingshot.wiki/events/hero-rally", format: "html", group: "wiki" },
  { name: "Community guide — Bear Hunt", url: "https://kingshotmastery.com/guides/bear-hunt", format: "html", group: "wiki" }
];

const SIGNALS = [
  {
    key: "heroes",
    title: "Bohaterowie i inwestycje",
    keywords: /\b(heroes?|hero|shards?|skill books?|skill|generation|roster)\b/i,
    proposal: "Kalkulator Hero ROI: porównanie kosztu odłamków i ksiąg umiejętności dla bohaterów dostępnych w danej generacji; wynik ma pokazać koszt do kolejnego progu i wymagane założenia do weryfikacji w grze."
  },
  {
    key: "events",
    title: "Eventy i planowanie",
    keywords: /\b(events?|event|hero rally|missions?|rewards?|gems?|schedule|rotation|governor|mobilization|kvk|svs)\b/i,
    proposal: "Event Planner: checklista dziennych misji i porównanie ścieżki darmowej z gemami dla Hero Rally; kalkulator pokazuje koszt poziomu/nagrody, a niepotwierdzone progi oznacza do sprawdzenia w aktywnym evencie."
  },
  {
    key: "war_academy",
    title: "T11 i War Academy",
    keywords: /\b(t11|war academy|truegold|research|researches|upgrade costs?)\b/i,
    proposal: "War Academy Accuracy Pass: tabela kosztu bieżący→docelowy poziom T11/War Academy, brakujące zasoby i czas; wartości oznaczone jako wymagające potwierdzenia, jeśli źródła nie podają pełnych kosztów."
  },
  {
    key: "bear_pvp",
    title: "Bear Hunt i PvP",
    keywords: /\b(bear hunt|bear trap|rally|joiner|formation|troop ratio|pvp|garrison|march|expedition skill)\b/i,
    proposal: "Bear Hunt Rally Planner: porównanie proporcji wojsk zależnie od generacji, liczebności marszu i pierwszej umiejętności ekspedycyjnej bohatera; oddzielne rekomendacje dla lidera i dołączającego, z linkiem do źródła."
  },
  {
    key: "ux",
    title: "Problemy graczy i UX",
    keywords: /\b(bugs?|broken|confus\w*|hard\s+to|pain\s+points?|issues?|errors?|missing|unclear|feedback)\b/i,
    proposal: "UX quality pass: przy polach dodać wskazówkę skąd wziąć wartość, walidację zakresu i komunikat naprawczy; wyniki kalkulatorów mają ujawniać źródło oraz datę aktualizacji."
  }
];

function decodeEntities(value) {
  return String(value || "")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code) => Number(code) <= 0x10ffff ? String.fromCodePoint(Number(code)) : "")
    .replace(/&#x([a-f\d]+);/gi, (_, code) => {
      const point = parseInt(code, 16);
      return point <= 0x10ffff ? String.fromCodePoint(point) : "";
    });
}

function cleanText(value) {
  return decodeEntities(String(value || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function safeUrl(value, base) {
  try {
    return new URL(decodeEntities(value), base).href;
  } catch {
    return base;
  }
}

function extractTag(fragment, tag) {
  const match = fragment.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}\\s*>`, "i"));
  return match ? cleanText(match[1]) : "";
}

function parseDate(value) {
  const time = Date.parse(value || "");
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function parseReddit(payload, source) {
  return (payload?.data?.children || []).map(({ data = {} }) => ({
    title: cleanText(data.title),
    text: cleanText(`${data.title || ""} ${data.selftext || ""}`),
    url: data.permalink ? safeUrl(data.permalink, "https://www.reddit.com") : safeUrl(data.url || source.url, source.url),
    createdUtc: data.created_utc ? parseDate(Number(data.created_utc) * 1000) : null,
    score: Number(data.score) || 0,
    comments: Number(data.num_comments) || 0,
    group: source.group,
    sourceName: source.name
  })).filter(item => item.title);
}

function parseRss(xml, source) {
  const records = [];
  const fragments = xml.match(/<(?:item|entry)\b[^>]*>[\s\S]*?<\/(?:item|entry)\s*>/gi) || [];
  for (const fragment of fragments) {
    const title = extractTag(fragment, "title");
    const linkText = extractTag(fragment, "link");
    const linkAttribute = fragment.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i)?.[1];
    const url = safeUrl(linkText || linkAttribute || source.url, source.url);
    const text = cleanText(`${title} ${extractTag(fragment, "description")} ${extractTag(fragment, "summary")} ${extractTag(fragment, "content:encoded")}`);
    const date = extractTag(fragment, "pubDate") || extractTag(fragment, "published") || extractTag(fragment, "updated");
    if (!title) continue;
    records.push({
      title,
      text,
      url,
      createdUtc: parseDate(date),
      score: 0,
      comments: 0,
      group: source.group,
      sourceName: source.name
    });
  }
  return records;
}

function parseHtml(html, source) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch ? cleanText(titleMatch[1]) : source.name;
  const records = [];
  const blocks = [...html.matchAll(/<(h[1-4]|p|li|a)\b[^>]*>[\s\S]*?<\/\1\s*>/gi)].map(match => match[0]);
  for (const block of blocks) {
    const text = cleanText(block);
    if (text.length < 24 || text.length > 500) continue;
    const href = block.match(/\bhref=["']([^"']+)["']/i)?.[1];
    records.push({
      title: text.slice(0, 160),
      text,
      url: href ? safeUrl(href, source.url) : source.url,
      createdUtc: null,
      score: 0,
      comments: 0,
      group: source.group,
      sourceName: source.name
    });
    if (records.length >= 35) break;
  }
  if (records.length === 0 && pageTitle && pageTitle !== source.url) {
    records.push({
      title: pageTitle,
      text: pageTitle,
      url: source.url,
      createdUtc: null,
      score: 0,
      comments: 0,
      group: source.group,
      sourceName: source.name
    });
  }
  return records;
}

async function fetchSource(source) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(source.url, {
      headers: {
        "User-Agent": USER_AGENT,
        "Accept": "application/json, application/rss+xml, application/xml, text/html;q=0.9, */*;q=0.8"
      },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.text();
    let records;
    if (source.format === "reddit") records = parseReddit(JSON.parse(body), source);
    else if (source.format === "rss") records = parseRss(body, source);
    else records = parseHtml(body, source);
    return { source, records, error: null };
  } catch (error) {
    const detail = error.cause?.code ? ` (${error.cause.code}: ${error.cause.message})` : "";
    return { source, records: [], error: error.name === "AbortError" ? "request timed out after 15s" : `${error.message}${detail}` };
  } finally {
    clearTimeout(timer);
  }
}

function uniqueEntries(results) {
  const seen = new Set();
  const entries = [];
  for (const result of results) {
    for (const entry of result.records) {
      const key = `${entry.url.replace(/#.*$/, "").toLowerCase()}|${entry.title.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push(entry);
    }
  }
  return entries;
}

function matchesFor(entries) {
  return SIGNALS.map(signal => ({
    ...signal,
    matches: entries.filter(entry => signal.keywords.test(`${entry.title} ${entry.text}`))
  }));
}

function priorityFor(count) {
  if (count >= 8) return "P1";
  if (count >= 4) return "P2";
  if (count >= 2) return "P3";
  return "P4";
}

function sortRecent(entries) {
  return [...entries].sort((a, b) => {
    const aTime = a.createdUtc ? Date.parse(a.createdUtc) : 0;
    const bTime = b.createdUtc ? Date.parse(b.createdUtc) : 0;
    return bTime - aTime || b.comments - a.comments || b.score - a.score;
  });
}

function linkedEntry(entry) {
  const date = entry.createdUtc ? ` — ${entry.createdUtc.slice(0, 10)}` : "";
  const engagement = entry.group === "community" ? ` (↑${entry.score}, komentarze: ${entry.comments})` : "";
  return `- [${entry.title.replace(/[[\]]/g, "")}](${entry.url})${date}${engagement} · ${entry.sourceName}`;
}

function makeIssue(results) {
  const entries = uniqueEntries(results);
  const topicSignals = matchesFor(entries);
  const matchedIds = new Set(topicSignals.flatMap(topic => topic.matches));
  const discussionsAndGuides = sortRecent(entries.filter(entry => entry.group === "community" || entry.group === "news")).slice(0, 10);
  const wikiReferences = entries.filter(entry => entry.group === "wiki").slice(0, 5);
  const sourceRows = results.map(({ source, records, error }) =>
    `- ${source.name}: ${error ? `błąd — ${error}` : `${records.length} materiałów`}\n  ${source.url}`
  );
  const topicRows = topicSignals.map(topic => {
    const examples = sortRecent(topic.matches).slice(0, 3);
    return [
      `- **${topic.title}** [${priorityFor(topic.matches.length)}] — ${topic.matches.length} dopasowań`,
      ...(examples.length ? examples.map(entry => `  ${linkedEntry(entry)}`) : ["  - Brak bezpośredniego dopasowania w tym skanie; propozycja pozostaje w bazowym backlogu."])
    ].join("\n");
  });
  const recommendations = topicSignals.map(topic => {
    const count = topic.matches.length;
    const priority = priorityFor(count);
    const evidence = count ? `${count} dopasowań źródłowych` : "propozycja bazowa";
    return `- [ ] **${topic.title} — ${priority} (${evidence}):** ${topic.proposal}`;
  });
  const recentRows = discussionsAndGuides.length
    ? discussionsAndGuides.map(linkedEntry)
    : ["- W tym przebiegu nie udało się pobrać wpisów z feedów dyskusji; sprawdź diagnostykę źródeł i wróć do skanu po przywróceniu dostępu."];
  const wikiRows = wikiReferences.length
    ? wikiReferences.map(linkedEntry)
    : ["- Community wiki nie zwróciło materiałów w tym przebiegu."];
  const failedSources = results.filter(result => result.error);
  const summary = `Zebrano **${entries.length} unikalnych materiałów**, w tym **${discussionsAndGuides.length} dyskusji/artykułów z feedów** i **${matchedIds.size} materiałów dopasowanych tematycznie**. Przy pustym feedzie propozycje bazowe pozostają jawnie oddzielone od sygnałów źródłowych.`;
  const issueBody = [
    "## Autonomous Kingshot player intel",
    "",
    `Skan wykonany: **${TIMESTAMP}**`,
    "",
    "### Podsumowanie",
    summary,
    "",
    "### Najnowsze dyskusje i przewodniki",
    ...recentRows,
    "",
    "### Priorytety i sygnały",
    ...topicRows,
    "",
    "### Community wiki — materiał referencyjny",
    ...wikiRows,
    "",
    "### Gotowe propozycje do wdrożenia (calculator + UX)",
    ...recommendations,
    "",
    "### Źródła i diagnostyka pobierania",
    ...sourceRows,
    ...(failedSources.length ? ["", `**Źródła niedostępne:** ${failedSources.length}/${results.length}. Błędy są pokazane jawnie; nie są liczone jako brak sygnałów.`] : []),
    "",
    "### Checklist wdrożenia",
    "- [ ] Zweryfikować niepotwierdzone wartości z aktualnym stanem gry i wskazanym źródłem.",
    "- [ ] Wybrać propozycje P1/P2 lub bazowe i przypisać ownerów.",
    "- [ ] Dodać testy behawioralne dla zaakceptowanych zmian.",
    "",
    "_Issue aktualizowany automatycznie przez workflow `.github/workflows/kingshot-intel.yml`._"
  ].join("\n");
  return { issueBody, entries: entries.length, matched: matchedIds.size, proposals: recommendations.length };
}

async function main() {
  const results = await Promise.all(SOURCES.map(fetchSource));
  const { issueBody, entries, matched, proposals } = makeIssue(results);
  fs.writeFileSync(TITLE_PATH, `🤖 Auto Intel: Priorytety graczy (${TIMESTAMP.slice(0, 10)})`, "utf8");
  fs.writeFileSync(BODY_PATH, issueBody, "utf8");
  console.log(`Intel report ready: ${entries} materials, ${matched} topical matches, ${proposals} actionable proposals.`);
  for (const { source, error } of results.filter(result => result.error)) {
    console.error(`Source unavailable: ${source.url} — ${error}`);
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
