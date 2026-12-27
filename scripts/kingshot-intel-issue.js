#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const TITLE_PATH = path.join(ROOT, ".intel-issue-title.txt");
const BODY_PATH = path.join(ROOT, ".intel-issue-body.md");
const TIMESTAMP = new Date().toISOString();
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 DOA-Kingshot-Intel/1.0";
const FETCH_TIMEOUT_MS = 15000;
const MAX_FETCH_ATTEMPTS = 3;
const SOURCES = [
  { name: "Reddit r/Kingshot — najnowsze (JSON)", url: "https://www.reddit.com/r/Kingshot/new.json?limit=30&raw_json=1", format: "reddit", group: "community", publisher: "reddit-kingshot", reliability: "społeczność" },
  { name: "Reddit r/Kingshot — najnowsze (RSS)", url: "https://www.reddit.com/r/Kingshot/new/.rss?limit=30", format: "rss", group: "community", publisher: "reddit-kingshot", reliability: "społeczność" },
  { name: "Reddit r/Kingshot — guide i spreadsheet (JSON)", url: "https://www.reddit.com/r/Kingshot/search.json?q=guide%20OR%20spreadsheet&restrict_sr=1&sort=new&limit=20&raw_json=1", format: "reddit", group: "community", publisher: "reddit-kingshot", reliability: "społeczność" },
  { name: "Reddit r/Kingshot — meta i bug (JSON)", url: "https://www.reddit.com/r/Kingshot/search.json?q=meta%20OR%20bug&restrict_sr=1&sort=new&limit=20&raw_json=1", format: "reddit", group: "community", publisher: "reddit-kingshot", reliability: "społeczność" },
  { name: "Reddit r/Kingshot — kody prezentowe (JSON)", url: "https://www.reddit.com/r/Kingshot/search.json?q=gift%20code%20OR%20redeem%20code&restrict_sr=1&sort=new&limit=20&raw_json=1", format: "reddit", group: "community", publisher: "reddit-kingshot", reliability: "społeczność" },
  { name: "Reddit r/Kingshot — aktualizacje i patch notes (JSON)", url: "https://www.reddit.com/r/Kingshot/search.json?q=patch%20notes%20OR%20update%20OR%20maintenance&restrict_sr=1&sort=new&limit=20&raw_json=1", format: "reddit", group: "community", publisher: "reddit-kingshot", reliability: "społeczność" },
  { name: "Reddit r/Kingshot — guide i meta (RSS)", url: "https://www.reddit.com/r/Kingshot/search.rss?q=guide%20OR%20spreadsheet%20OR%20meta&restrict_sr=1&sort=new&limit=20", format: "rss", group: "community", publisher: "reddit-kingshot", reliability: "społeczność" },
  { name: "Google News — Kingshot update, hero, event (RSS)", url: "https://news.google.com/rss/search?q=%22Kingshot%22%20game%20(update%20OR%20hero%20OR%20event)&hl=en-US&gl=US&ceid=US:en", format: "rss", group: "news", publisher: "google-news", reliability: "agregator" },
  { name: "Google News — Kingshot gift codes (RSS)", url: "https://news.google.com/rss/search?q=%22Kingshot%22%20(game%20OR%20gift)%20(code%20OR%20redeem)&hl=en-US&gl=US&ceid=US:en", format: "rss", group: "news", publisher: "google-news", reliability: "agregator" },
  { name: "Google News — Kingshot patch notes (RSS)", url: "https://news.google.com/rss/search?q=%22Kingshot%22%20(patch%20notes%20OR%20update%20OR%20maintenance)&hl=en-US&gl=US&ceid=US:en", format: "rss", group: "news", publisher: "google-news", reliability: "agregator" },
  { name: "DuckDuckGo — Kingshot update, hero, event (RSS)", url: "https://duckduckgo.com/rss/?q=%22Kingshot%22%20game%20update%20OR%20hero%20OR%20event", format: "rss", group: "news", publisher: "duckduckgo", reliability: "agregator" },
  { name: "Oficjalne aktualności Kingshot", url: "https://playkingshot.com/news", format: "html", group: "official", publisher: "playkingshot", reliability: "źródło oficjalne" },
  { name: "Community wiki — przewodniki", url: "https://kingshot.wiki/guides", format: "html", group: "wiki", publisher: "kingshot-wiki", reliability: "wiki społeczności" },
  { name: "Community wiki — Hero Rally", url: "https://kingshot.wiki/events/hero-rally", format: "html", group: "wiki", publisher: "kingshot-wiki", reliability: "wiki społeczności" },
  { name: "Community guide — Bear Hunt", url: "https://kingshotmastery.com/guides/bear-hunt", format: "html", group: "wiki", publisher: "kingshot-mastery", reliability: "poradnik społeczności" }
];

const SIGNALS = [
  {
    key: "heroes",
    title: "Bohaterowie i inwestycje",
    keywords: /\b(heroes?|hero|shards?|skill books?|skill|generation|roster)\b/i,
    proposal: "Porównanie kosztu odłamków i ksiąg umiejętności dla bohaterów z wybranej generacji.",
    acceptance: "Dla wskazanego bohatera i celu pokazuje osobno brakujące odłamki oraz księgi, a każda niepotwierdzona wartość jest jawnie oznaczona.",
    validation: "Porównać co najmniej jeden koszt z ekranem bohatera w grze; nie publikować kosztu, którego źródła nie potwierdzają."
  },
  {
    key: "gift_codes",
    title: "Kody prezentowe",
    keywords: /\b(gift\s*codes?|redeem(?:ption)?\s*codes?|(?:active|working|expired)\s+codes?|code\s+expired|code\s+validity)\b/i,
    proposal: "Śledzenie kodów prezentowych z datą weryfikacji, terminem ważności i odnośnikiem do pierwotnego ogłoszenia.",
    acceptance: "Każdy kod ma źródło, datę ostatniego potwierdzenia oraz jawny status aktywny/wygasły/niezweryfikowany; niezgłoszone kody nie są pokazywane jako działające.",
    validation: "Sprawdzić kod w oficjalnym ekranie realizacji oraz porównać go z ogłoszeniem wydawcy przed publikacją."
  },
  {
    key: "patch_changes",
    title: "Zmiany aktualizacji i patch notes",
    keywords: /\b(patch(?:es| notes?)?|update(?:\s+notes|\s+v?\d)|release notes|version\s+\d|maintenance|balance changes?)\b/i,
    proposal: "Zwięzłe zestawienie zmian aktualizacji wpływających na bohaterów, eventy, ekonomię lub walkę.",
    acceptance: "Każda zmiana wskazuje wersję/datę, link do notatek wydawcy i dotknięty kalkulator lub mechanikę; brak oficjalnego potwierdzenia jest oznaczony.",
    validation: "Porównać notatki z aktualną wersją gry i sprawdzić, czy zmiana wymaga aktualizacji mechaniki lub danych."
  },
  {
    key: "events",
    title: "Eventy i planowanie",
    keywords: /\b(events?|event|hero rally|missions?|rewards?|gems?|schedule|rotation|governor|mobilization|kvk|svs)\b/i,
    proposal: "Checklista misji i porównanie ścieżki darmowej z wydatkami na klejnoty dla wskazanego eventu.",
    acceptance: "Pokazuje wymagania i nagrody osobno dla każdego etapu; niepotwierdzone progi są oznaczone jako wymagające sprawdzenia.",
    validation: "Zweryfikować wymagania na ekranie aktywnego eventu przed użyciem wartości do obliczeń."
  },
  {
    key: "war_academy",
    title: "T11 i War Academy",
    keywords: /\b(t11|war academy|truegold|research|researches|upgrade costs?)\b/i,
    proposal: "Tabela kosztu od bieżącego do docelowego poziomu War Academy/T11 z brakującymi zasobami i czasem.",
    acceptance: "Sumuje zasoby dla wybranego zakresu poziomów i wskazuje, które pozycje kosztu są niepotwierdzone.",
    validation: "Porównać każdy etap z kosztami widocznymi w grze; braków w danych nie interpolować jako faktów."
  },
  {
    key: "bear_pvp",
    title: "Bear Hunt i PvP",
    keywords: /\b(bear hunt|bear trap|rally|joiner|formation|troop ratio|pvp|garrison|march|expedition skill)\b/i,
    proposal: "Porównanie ustawień marszu na Bear Hunt dla lidera rajdu i dołączającego, wraz z uzasadnieniem źródłowym.",
    acceptance: "Rozdziela rolę lidera od dołączającego i ujawnia przyjęte proporcje, limit marszu oraz umiejętności ekspedycyjne.",
    validation: "Oznaczyć rekomendacje społeczności jako hipotezy i sprawdzić je w kolejnych próbach rajdu."
  },
  {
    key: "ux",
    title: "Problemy graczy i UX",
    keywords: /\b(bugs?|broken|confus\w*|hard\s+to|pain\s+points?|issues?|errors?|missing|unclear|feedback)\b/i,
    proposal: "Naprawa najczęściej zgłaszanego problemu interfejsu w wybranym przepływie.",
    acceptance: "Opisuje konkretny krok odtworzenia, oczekiwany rezultat i jeden mierzalny warunek poprawnego działania.",
    validation: "Odtworzyć problem z linkowanego zgłoszenia i dodać asercję behawioralną dla poprawionego przepływu."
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

function sourceDetails(source) {
  return {
    group: source.group,
    publisher: source.publisher,
    reliability: source.reliability,
    sourceName: source.name,
    sourceUrl: source.url
  };
}

function parseReddit(payload, source) {
  return (payload?.data?.children || []).map(({ data = {} }) => ({
    title: cleanText(data.title),
    text: cleanText(`${data.title || ""} ${data.selftext || ""}`),
    url: data.permalink ? safeUrl(data.permalink, "https://www.reddit.com") : safeUrl(data.url || source.url, source.url),
    createdUtc: data.created_utc ? parseDate(Number(data.created_utc) * 1000) : null,
    score: Number(data.score) || 0,
    comments: Number(data.num_comments) || 0,
    ...sourceDetails(source)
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
      ...sourceDetails(source)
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
      ...sourceDetails(source)
    });
    if (records.length >= 35) break;
  }
  return records;
}

function retryDelay(response, attempt) {
  const retryAfter = response?.headers?.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    const requestedMs = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - Date.now();
    if (Number.isFinite(requestedMs) && requestedMs > 0) return Math.min(requestedMs, 30000);
  }
  return 500 * (2 ** (attempt - 1));
}

function isRetryable(error) {
  if (error.status) return [408, 425, 429, 500, 502, 503, 504].includes(error.status);
  return error.name === "AbortError" || error.name === "TypeError" || Boolean(error.cause?.code);
}

async function fetchSource(source, { request = fetch, pause = ms => new Promise(resolve => setTimeout(resolve, ms)), timeoutMs = FETCH_TIMEOUT_MS } = {}) {
  let body;
  let attempts = 0;
  for (let attempt = 1; attempt <= MAX_FETCH_ATTEMPTS; attempt += 1) {
    attempts = attempt;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await request(source.url, {
        headers: {
          "User-Agent": USER_AGENT,
          "Accept": "application/json, application/rss+xml, application/xml, text/html;q=0.9, */*;q=0.8"
        },
        signal: controller.signal
      });
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status}`);
        error.status = response.status;
        error.response = response;
        throw error;
      }
      body = await response.text();
      break;
    } catch (error) {
      if (!isRetryable(error) || attempt === MAX_FETCH_ATTEMPTS) {
        const detail = error.cause?.code ? ` (${error.cause.code}: ${error.cause.message})` : "";
        const message = error.name === "AbortError" ? `request timed out after ${timeoutMs / 1000}s` : `${error.message}${detail}`;
        return { source, records: [], error: `${message} after ${attempt} attempt${attempt === 1 ? "" : "s"}`, attempts };
      }
      await pause(retryDelay(error.response, attempt));
    } finally {
      clearTimeout(timer);
    }
  }

  try {
    const trimmedBody = body.trimStart();
    if (source.format !== "html" && /^(?:<!doctype\s+html|<html\b)/i.test(trimmedBody)) {
      throw new Error("unexpected HTML response for a feed (possible block page)");
    }
    let records;
    if (source.format === "reddit") records = parseReddit(JSON.parse(body), source);
    else if (source.format === "rss") records = parseRss(body, source);
    else records = parseHtml(body, source);
    return { source, records, error: null, attempts };
  } catch (error) {
    return { source, records: [], error: `response parse failed: ${error.message} after ${attempts} attempt${attempts === 1 ? "" : "s"}`, attempts };
  }
}

function uniqueEntries(results) {
  const seen = new Map();
  for (const result of results) {
    for (const entry of result.records) {
      const key = `${entry.url.replace(/#.*$/, "").toLowerCase()}|${entry.title.toLowerCase()}`;
      const existing = seen.get(key);
      if (existing) {
        if (!existing.sources.some(source => source.publisher === entry.publisher)) {
          existing.sources.push(sourceDetails(entry));
        }
        continue;
      }
      seen.set(key, { ...entry, sources: [sourceDetails(entry)] });
    }
  }
  return [...seen.values()];
}

function matchesFor(entries) {
  return SIGNALS.map(signal => ({
    ...signal,
    matches: entries.filter(entry => signal.keywords.test(`${entry.title} ${entry.text}`))
  }));
}

function evidenceFor(entries, now = Date.now()) {
  const publishers = new Set(entries.flatMap(entry => entry.sources.map(source => source.publisher)));
  const official = entries.filter(entry => entry.sources.some(source => source.group === "official")).length;
  const recent = entries.filter(entry => entry.createdUtc && now - Date.parse(entry.createdUtc) <= 30 * 24 * 60 * 60 * 1000).length;
  return { publishers: publishers.size, official, recent };
}

function priorityFor(evidence, count) {
  if ((evidence.official > 0 && evidence.recent > 0) || (evidence.publishers >= 4 && evidence.recent >= 2)) return "P1";
  if (evidence.publishers >= 2 && count >= 2) return "P2";
  if (count > 0) return "P3";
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
  const corroboration = entry.sources.length > 1 ? `; ${entry.sources.length} źródła` : "";
  return `- [${entry.title.replace(/[[\]]/g, "")}](${entry.url})${date}${engagement} · ${entry.sourceName} (${entry.reliability}${corroboration})`;
}

function makeIssue(results, timestamp = TIMESTAMP) {
  const entries = uniqueEntries(results);
  const topicSignals = matchesFor(entries);
  const matchedIds = new Set(topicSignals.flatMap(topic => topic.matches));
  const now = Date.parse(timestamp);
  const discussionsAndGuides = sortRecent(entries.filter(entry => entry.group === "community" || entry.group === "news")).slice(0, 10);
  const wikiReferences = entries.filter(entry => entry.group === "wiki").slice(0, 5);
  const sourceRows = results.map(({ source, records, error, attempts = 1 }) => {
    const status = error
      ? `NIEDOSTĘPNE — ${error}`
      : records.length
        ? `OK — ${records.length} materiałów`
        : "OK, lecz bez materiałów pasujących do parsera";
    const attemptNote = `próby: ${attempts}`;
    return `- **${source.name}** (${source.reliability || "nieokreślona wiarygodność"}): ${status} (${attemptNote})\n  ${source.url}`;
  });
  const topicRows = topicSignals.map(topic => {
    const examples = sortRecent(topic.matches).slice(0, 3);
    const evidence = evidenceFor(topic.matches, now);
    const priority = priorityFor(evidence, topic.matches.length);
    return [
      `- **${topic.title}** [${priority}] — ${topic.matches.length} unikalnych materiałów; ${evidence.publishers} niezależnych wydawców; ${evidence.official} materiałów oficjalnych; ${evidence.recent} z ostatnich 30 dni`,
      ...(examples.length ? examples.map(entry => `  ${linkedEntry(entry)}`) : ["  - Brak bezpośredniego dopasowania w tym skanie; propozycja pozostaje w bazowym backlogu."])
    ].join("\n");
  });
  const recommendations = topicSignals.filter(topic => topic.matches.length > 0).map(topic => {
    const count = topic.matches.length;
    const evidence = evidenceFor(topic.matches, now);
    const priority = priorityFor(evidence, count);
    const citations = sortRecent(topic.matches).slice(0, 3).map(entry =>
      `[${entry.title.replace(/[[\]]/g, "")}](${entry.url})`
    ).join("; ");
    return [
      `- [ ] **${topic.title} — ${priority}:** ${topic.proposal}`,
      `  - Sygnał: ${count} unikalnych materiałów z ${evidence.publishers} niezależnych wydawców (${evidence.recent} z ostatnich 30 dni; ${evidence.official} oficjalnych).`,
      `  - Kryterium akceptacji: ${topic.acceptance}`,
      `  - Weryfikacja przed wdrożeniem: ${topic.validation}`,
      `  - Dowody: ${citations}`
    ].join("\n");
  });
  const backlog = topicSignals.filter(topic => topic.matches.length === 0)
    .map(topic => `- **${topic.title}:** ${topic.proposal} _(brak potwierdzających materiałów w tym skanie; nie traktować jako sygnału graczy)._`);
  const recentRows = discussionsAndGuides.length
    ? discussionsAndGuides.map(linkedEntry)
    : ["- W tym przebiegu nie udało się pobrać wpisów z feedów dyskusji; sprawdź diagnostykę źródeł i wróć do skanu po przywróceniu dostępu."];
  const wikiRows = wikiReferences.length
    ? wikiReferences.map(linkedEntry)
    : ["- Community wiki nie zwróciło materiałów w tym przebiegu."];
  const failedSources = results.filter(result => result.error);
  const topicCount = topicSignals.filter(topic => topic.matches.length > 0).length;
  const summary = `Zebrano **${entries.length} unikalnych materiałów**, z których **${matchedIds.size}** pasuje do tematów produktu. Powstało **${recommendations.length} propozycji opartych na źródłach** w ${topicCount} obszarach; połączone kanały tego samego wydawcy nie są liczone jako niezależne potwierdzenia.`;
  const issueBody = [
    "## Autonomous Kingshot player intel",
    "",
    `Skan wykonany: **${timestamp}**`,
    "",
    "### Podsumowanie",
    summary,
    "",
    "### Jak oceniać źródła",
    "- Aktualności wydawcy gry są źródłem pierwotnym; wiki i poradniki są źródłami społecznościowymi; Reddit i agregatory są sygnałami, nie potwierdzeniem mechaniki.",
    "- Powtórki tego samego materiału są scalane, a kilka feedów jednego wydawcy liczy się jako jeden wydawca.",
    "- Priorytet zależy od niezależności wydawców, świeżości (30 dni) i obecności źródła oficjalnego. Nieznana data nie jest uznawana za świeżą.",
    "- Dane społecznościowe wymagają sprawdzenia w grze przed wdrożeniem; 0 materiałów oznacza tylko brak rekordów zwróconych przez źródło/parser w tym przebiegu, a nie potwierdzenie braku kodów, zmian lub problemów.",
    "- Ustawiony User-Agent nie gwarantuje dostępu: źródła mogą nadal ograniczać automatyczne żądania (np. 403/429), wymagać sesji, zwrócić stronę blokady z HTTP 200, zmienić format lub zakończyć połączenie; błędy przejściowe są ponawiane, a końcowe błędy pozostają widoczne.",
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
    "### Propozycje do weryfikacji i wdrożenia",
    ...(recommendations.length ? recommendations : ["- Brak propozycji popartych materiałami w tym przebiegu."]),
    "",
    "### Backlog bazowy — bez potwierdzenia w tym skanie",
    ...(backlog.length ? backlog : ["- Brak dodatkowych obszarów bazowych."]),
    "",
    "### Źródła i diagnostyka pobierania",
    ...sourceRows,
    ...(failedSources.length ? ["", `**Źródła niedostępne:** ${failedSources.length}/${results.length}. Błędy są pokazane jawnie; nie są liczone jako brak sygnałów.`] : []),
    "",
    "### Następne działania",
    "- [ ] Zweryfikować dowody i aktualny stan gry; odrzucić lub doprecyzować niepotwierdzone sygnały.",
    "- [ ] Wybrać propozycję P1/P2 dopiero po weryfikacji i przypisać ownera.",
    "- [ ] Przed implementacją ustalić zakres, kryterium akceptacji i test behawioralny.",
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

if (require.main === module) {
  main().catch(error => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { fetchSource, makeIssue, parseHtml, parseReddit, parseRss, priorityFor, uniqueEntries };
