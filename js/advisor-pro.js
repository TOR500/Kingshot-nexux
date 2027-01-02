(function () {
  "use strict";

  const HISTORY_KEY = "doa_advisor_pro_history_v1";
  const EVENT_WINDOW_KEY = "doa_advisor_pro_event_window_v1";
  const HISTORY_LIMIT = 5;
  const MAX_HISTORY_TEXT = 3000;
  const MAX_HISTORY_STORAGE_CHARS = 100000;
  const STOP_WORDS = new Set([
    "a", "an", "and", "are", "can", "do", "does", "for", "how", "i", "in", "is",
    "it", "me", "my", "of", "on", "please", "the", "to", "what", "when", "where",
    "which", "who", "with", "you", "your", "jak", "czy", "dla", "gdzie", "i", "ile",
    "mam", "mi", "na", "o", "co", "do", "w", "z"
  ]);
  const TOPICS = [
    {
      id: "resources",
      answer: "eventsSectionHint",
      title: "navEvents",
      tab: "events",
      target: "bagOut",
      link: "advisorProOpenResources",
      aliases: ["rss", "resources", "resource", "resource stock", "food", "wood", "coal", "iron", "surowce", "zasoby"]
    },
    {
      id: "bear",
      answer: "bearSimHint",
      title: "bearSimTitle",
      tab: "tactics",
      target: "bearOut",
      link: "advisorProOpenBear",
      aliases: ["bear", "bear trap", "trap", "bear hunt", "niedzwiedz", "niedzwiedź", "pułapka", "pulapka"]
    },
    {
      id: "vikings",
      answer: "allianceScheduleHint",
      title: "allianceScheduleTitle",
      tab: "tactics",
      target: "schedDisplay",
      link: "advisorProOpenVikings",
      aliases: ["viking", "vikings", "viking event", "wiking", "wikingowie"]
    },
    {
      id: "troops",
      answer: "troopTrainingHint",
      title: "troopTrainingTitle",
      tab: "tactics",
      target: "troopOut",
      link: "advisorProOpenTroops",
      aliases: ["troop", "troops", "army", "t10", "t11", "tier 10", "tier 11", "wojsko", "wojska", "oddzialy", "oddziały"]
    },
    {
      id: "heroes",
      answer: "heroMetaHint",
      title: "heroMetaTitle",
      tab: "optimizer",
      target: "heroMetaList",
      link: "advisorProOpenHeroes",
      aliases: ["hero", "heroes", "hero lineup", "hero roster", "bohater", "bohaterowie"]
    },
    {
      id: "shards",
      answer: "shardCalcHint",
      title: "shardCalcTitle",
      tab: "events",
      target: "shardOut",
      link: "advisorProOpenShards",
      aliases: ["shard", "shards", "hero shard", "mythic shard", "odłamek", "odłamki", "odlamek", "odlamki"]
    },
    {
      id: "formation",
      answer: "advisorFormation",
      title: "battleFormation",
      tab: "tactics",
      target: "marchOut",
      link: "advisorProOpenFormation",
      aliases: ["formation", "pvp", "svs", "garrison", "army formation", "formacja", "ustawienie"]
    },
    {
      id: "joiners",
      answer: "advisorJoiners",
      title: "bearRoleJoiner",
      tab: "tactics",
      target: "marchOut",
      link: "advisorProOpenJoiners",
      aliases: ["joiner", "joiners", "rally joiners", "join a rally", "dołączający", "rajd"]
    },
    {
      id: "enemy-report",
      answer: "enemyReportHint",
      title: "enemyReportTitle",
      tab: "audit",
      target: "enemyReportComparator",
      link: "advisorProOpenOcr",
      aliases: ["enemy report", "scout report", "counter", "enemy comparator", "raport wroga", "raport zwiadu"]
    },
    {
      id: "ocr",
      answer: "scanDescription",
      title: "scanTitle",
      tab: "audit",
      target: "multiImgInput",
      link: "advisorProOpenOcr",
      aliases: ["ocr", "scan", "scanner", "screenshot", "scan screenshot", "screenshot scan", "skan", "zrzut ekranu"]
    },
    {
      id: "healing",
      answer: "advisorHealing",
      title: "healCalcTitle",
      tab: "tactics",
      target: "healOut",
      link: "advisorProOpenHealing",
      aliases: ["heal", "healing", "wounded", "troop healing", "heal wounded troops", "ranni", "leczenie"]
    },
    {
      id: "gear",
      answer: "advisorGear",
      title: "navGearHeroes",
      tab: "optimizer",
      target: "top3Out",
      link: "advisorProOpenGear",
      aliases: ["gear", "equipment", "upgrade", "upgrades", "what gear", "ekwipunek", "ulepszenie"]
    },
    {
      id: "truegold",
      answer: "advisorTruegoldReference",
      title: "tabTruegold",
      tab: "events",
      target: "advancedTgOut",
      link: "advisorProOpenTruegold",
      aliases: ["truegold", "true gold", "tg", "tg5", "tg6", "tg7", "tg8", "tempered truegold", "gold true", "złoto prawdziwe"]
    },
    {
      id: "events",
      answer: "advisorKvkReference",
      title: "navEvents",
      tab: "events",
      target: "kvkOut",
      link: "advisorProOpenEvents",
      aliases: ["event", "events", "kvk", "hog", "hall of governors", "event schedule", "state vs state", "state versus state", "svs", "wydarzenie", "wydarzenia"]
    }
  ];
  const REPORT_TEMPLATES = {
    bear: "advisorProReportBear",
    "fort-sanctuary": "advisorProReportFortSanctuary",
    "kvk-shield": "advisorProReportKvkShield",
    "speedup-research": "advisorProReportSpeedupResearch",
    garrison: "advisorProReportGarrison"
  };
  let initialized = false;
  let sprintTimer = 0;
  let resultObserver = null;
  let observedResult = null;
  let observedDashboard = null;
  let auditCaptureTimer = 0;
  let lastSearchQuery = "";
  let reportHasBeenGenerated = false;
  let lastAuditFingerprint = "";
  let lastWargameFingerprint = "";
  let lastReportFingerprint = "";

  function translate(key, values) {
    const get = typeof window.t === "function" ? window.t : value => value;
    let message = get(key);
    if (values) {
      Object.entries(values).forEach(([name, value]) => {
        message = message.replaceAll(`{${name}}`, String(value));
      });
    }
    return message;
  }

  function normalize(value) {
    return String(value || "").normalize("NFKD").replace(/\p{M}/gu, "")
      .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
  }

  function language() {
    return document.documentElement.lang || "en";
  }

  function formatUtc(date) {
    return new Intl.DateTimeFormat(language(), {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
      timeZoneName: "short"
    }).format(date);
  }

  function nextUtcReset(now) {
    return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  }

  function countdown(seconds) {
    const value = Math.max(0, Math.floor(seconds));
    const hours = String(Math.floor(value / 3600)).padStart(2, "0");
    const minutes = String(Math.floor((value % 3600) / 60)).padStart(2, "0");
    const secs = String(value % 60).padStart(2, "0");
    return `${hours}:${minutes}:${secs}`;
  }

  function readHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY) || "[]";
      if (raw.length > MAX_HISTORY_STORAGE_CHARS) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(item =>
        item && (item.kind === "diagnosis" || item.kind === "report") &&
        typeof item.text === "string" && typeof item.createdAt === "string" &&
        item.text.length <= MAX_HISTORY_TEXT &&
        Number.isFinite(Date.parse(item.createdAt))
      ).slice(0, HISTORY_LIMIT);
    } catch {
      return [];
    }
  }

  function writeHistory(items) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, HISTORY_LIMIT)));
    } catch {
      return;
    }
  }

  function addHistory(kind, text) {
    const content = String(text || "").trim().slice(0, MAX_HISTORY_TEXT);
    if (!content) return;
    const history = readHistory();
    if (history.some(item => item.kind === kind && item.text === content)) return;
    history.unshift({ kind, text: content, createdAt: new Date().toISOString() });
    writeHistory(history);
    renderHistory();
  }

  function clearAdvisorHistory() {
    const dashboard = document.getElementById("auditDashboard");
    lastAuditFingerprint = dashboard && !dashboard.classList.contains("hidden") ?
      document.getElementById("auditShareText")?.value.trim() || "" : "";
    lastWargameFingerprint = document.getElementById("wargamePlan")?.textContent.trim() || "";
    lastReportFingerprint = document.getElementById("advisorReportPreview")?.textContent.trim() || "";
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {
      writeHistory([]);
    }
    renderHistory();
  }

  function clearAdvisorEventWindow() {
    try {
      localStorage.removeItem(EVENT_WINDOW_KEY);
    } catch {
      return;
    }
    const start = document.getElementById("advisorEventStart");
    const end = document.getElementById("advisorEventEnd");
    if (start) start.value = "";
    if (end) end.value = "";
    updateSprint();
  }

  function copyText(text) {
    if (!navigator.clipboard?.writeText) {
      if (typeof window.showToast === "function") window.showToast(translate("clipboardCopyError"), "error");
      return Promise.resolve(false);
    }
    return navigator.clipboard.writeText(text).then(() => true).catch(() => {
      if (typeof window.showToast === "function") window.showToast(translate("clipboardCopyError"), "error");
      return false;
    });
  }

  function renderHistory() {
    const list = document.getElementById("advisorProHistoryList");
    if (!list) return;
    const history = readHistory();
    list.replaceChildren();
    if (!history.length) {
      const empty = document.createElement("p");
      empty.textContent = translate("advisorProHistoryEmpty");
      list.append(empty);
    } else {
      history.forEach((item, index) => {
        const entry = document.createElement("details");
        entry.dataset.advisorHistoryEntry = "";
        const heading = document.createElement("h4");
        const kind = translate(item.kind === "report" ? "advisorProHistoryReport" : "advisorProHistoryDiagnosis");
        const time = formatUtc(new Date(item.createdAt));
        const summary = document.createElement("summary");
        summary.dataset.advisorHistoryShow = "";
        summary.textContent = `${kind} · ${translate("advisorProHistoryAt", { time })} · ${translate("advisorProHistoryShow")}`;
        heading.textContent = kind;
        const body = document.createElement("p");
        body.textContent = item.text;
        const copy = document.createElement("button");
        copy.type = "button";
        copy.className = "btn-sm";
        copy.dataset.advisorHistoryCopy = String(index);
        copy.textContent = translate("copyBtn");
        copy.setAttribute("aria-label", `${translate("advisorProHistoryCopy")} · ${time}`);
        copy.addEventListener("click", async () => {
          if (await copyText(item.text) && typeof window.showToast === "function") {
            window.showToast(translate("advisorProHistoryCopied"));
          }
        });
        entry.append(summary, heading, body, copy);
        list.append(entry);
      });
    }
    const copyLatest = document.getElementById("advisorProHistoryCopy");
    const clear = document.getElementById("advisorProHistoryClear");
    if (copyLatest) copyLatest.disabled = !history.length;
    if (clear) clear.disabled = !history.length;
  }

  function getLocalizedKeywords(topic) {
    const routes = translate("advisorKeywords").split(";");
    const entry = routes.map(route => route.split("=")).find(([name]) => name === topic.id);
    return entry?.[1] ? entry[1].split("|").map(normalize)
      .filter(keyword => keyword && !(topic.id === "truegold" && keyword === "t11")) : [];
  }

  function topicScore(topic, query) {
    const tokens = query.split(" ").filter(word => word.length > 1 && !STOP_WORDS.has(word));
    if (!tokens.length) return 0;
    if (topic.id === "formation" && tokens.includes("svs") &&
        !tokens.some(word => ["formation", "pvp", "garrison"].includes(word))) return 0;
    const phrases = [...topic.aliases, ...getLocalizedKeywords(topic)];
    let score = 0;
    for (const phrase of phrases) {
      const normalizedPhrase = normalize(phrase);
      if (!normalizedPhrase) continue;
      if (query.includes(normalizedPhrase)) {
        score = Math.max(score, 5 + normalizedPhrase.length);
        continue;
      }
      const phraseTokens = new Set(normalizedPhrase.split(" "));
      const matches = tokens.filter(token => phraseTokens.has(token)).length;
      if (matches) score = Math.max(score, matches * 2 + matches / tokens.length);
    }
    return score;
  }

  function normalizedWithSourceMap(text) {
    const units = [];
    let sourceIndex = 0;
    for (const character of text) {
      const start = sourceIndex;
      sourceIndex += character.length;
      if (/^\p{M}$/u.test(character) && units.length) {
        units[units.length - 1].value += character;
        units[units.length - 1].end = sourceIndex;
      } else {
        units.push({ value: character, start, end: sourceIndex });
      }
    }

    let value = "";
    const starts = [];
    const ends = [];
    const append = (character, unit) => {
      value += character;
      for (let index = 0; index < character.length; index++) {
        starts.push(unit.start);
        ends.push(unit.end);
      }
    };
    for (const unit of units) {
      const decomposed = unit.value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
      for (const character of decomposed) {
        if (/[\p{L}\p{N}]/u.test(character)) {
          append(character, unit);
        } else if (value && !value.endsWith(" ")) {
          append(" ", unit);
        }
      }
    }
    while (value.startsWith(" ")) {
      value = value.slice(1);
      starts.shift();
      ends.shift();
    }
    while (value.endsWith(" ")) {
      value = value.slice(0, -1);
      starts.pop();
      ends.pop();
    }
    return { value, starts, ends };
  }

  function makeHighlightedText(text, query, topic) {
    const mapped = normalizedWithSourceMap(text);
    const queryTerms = normalize(query).split(" ").filter(word => word.length > 1 && !STOP_WORDS.has(word));
    const candidates = queryTerms.some(term => mapped.value.includes(term)) ? queryTerms :
      topic.aliases.map(normalize).filter(Boolean);
    const ranges = [];
    for (const candidate of new Set(candidates)) {
      if (!candidate) continue;
      let index = mapped.value.indexOf(candidate);
      while (index >= 0) {
        const before = index === 0 || mapped.value[index - 1] === " ";
        const endIndex = index + candidate.length;
        const after = endIndex === mapped.value.length || mapped.value[endIndex] === " " ||
          (candidate === "tg" && /\d/.test(mapped.value[endIndex] || "")) ||
          (candidate.length >= 3 && /[\p{L}\p{N}]/u.test(mapped.value[endIndex] || ""));
        if (before && after && mapped.starts[index] !== undefined && mapped.ends[endIndex - 1] !== undefined) {
          ranges.push({ start: mapped.starts[index], end: mapped.ends[endIndex - 1] });
        }
        index = mapped.value.indexOf(candidate, index + 1);
      }
    }
    if (!ranges.length) return document.createTextNode(text);
    ranges.sort((a, b) => a.start - b.start || a.end - b.end);
    const merged = [];
    ranges.forEach(range => {
      const previous = merged[merged.length - 1];
      if (previous && range.start <= previous.end) previous.end = Math.max(previous.end, range.end);
      else merged.push({ ...range });
    });
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    merged.forEach(range => {
      if (range.start > cursor) fragment.append(document.createTextNode(text.slice(cursor, range.start)));
      const mark = document.createElement("mark");
      mark.textContent = text.slice(range.start, range.end);
      fragment.append(mark);
      cursor = range.end;
    });
    if (cursor < text.length) fragment.append(document.createTextNode(text.slice(cursor)));
    return fragment;
  }

  function searchKnowledge(query) {
    const container = document.getElementById("advisorProKnowledgeResults");
    if (!container) return;
    const normalizedQuery = normalize(query);
    container.replaceChildren();
    container.classList.remove("hidden");
    if (!normalizedQuery) {
      const empty = document.createElement("p");
      empty.textContent = translate("advisorProKnowledgeEmpty");
      container.append(empty);
      return;
    }
    const ranked = TOPICS.map(topic => ({ topic, score: topicScore(topic, normalizedQuery) }))
      .filter(item => item.score > 0).sort((a, b) => b.score - a.score);
    const matches = ranked.length ? ranked.filter(item => item.score >= ranked[0].score - 1).slice(0, 2) : [];
    if (!matches.length) {
      const unknown = document.createElement("p");
      unknown.textContent = translate("advisorUnknown");
      container.append(unknown);
      return;
    }
    matches.forEach(({ topic }) => {
      const card = document.createElement("article");
      card.dataset.advisorResult = topic.id;
      const title = document.createElement("h4");
      title.append(makeHighlightedText(translate(topic.title), normalizedQuery, topic));
      const answer = document.createElement("p");
      const answerText = translate(topic.answer);
      answer.append(makeHighlightedText(answerText, normalizedQuery, topic));
      const link = document.createElement("a");
      link.href = `#${topic.target}`;
      link.dataset.advisorCalculator = topic.id;
      link.dataset.tab = topic.tab;
      link.textContent = translate(topic.link);
      link.addEventListener("click", event => {
        event.preventDefault();
        if (typeof window.openTab === "function") window.openTab(topic.tab);
        const target = document.getElementById(topic.target);
        const eventSubtab = target?.closest(".evsub");
        if (eventSubtab?.classList.contains("hidden")) {
          const button = document.querySelector(`#tab-events .subtab[onclick*="${eventSubtab.id}"]`);
          if (typeof window.openEventSub === "function") window.openEventSub(eventSubtab.id, button);
        }
        const optimizerSubtab = target?.closest(".subsec");
        if (optimizerSubtab?.classList.contains("hidden")) {
          const button = document.querySelector(`#tab-optimizer .subtab[onclick*="${optimizerSubtab.id}"]`);
          if (typeof window.openSubTab === "function") window.openSubTab(optimizerSubtab.id, button);
        }
        const cardTarget = target?.closest(".card") || target;
        const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
        const behavior = reduceMotion ? "auto" : "smooth";
        cardTarget?.scrollIntoView({ behavior, block: "center" });
      });
      card.append(title, answer, link);
      container.append(card);
    });
  }

  function readEventWindow() {
    try {
      const value = JSON.parse(localStorage.getItem(EVENT_WINDOW_KEY) || "null");
      const start = Date.parse(value?.startUtc || "");
      const end = Date.parse(value?.endUtc || "");
      return Number.isFinite(start) && Number.isFinite(end) && end > start ? { start, end } : null;
    } catch {
      return null;
    }
  }

  function toUtcInputValue(utcMillis) {
    return new Date(utcMillis).toISOString().slice(0, 16);
  }

  function parseUtcInputValue(value) {
    if (typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(value)) return NaN;
    return Date.parse(`${value}Z`);
  }

  function updateSprint() {
    const progress = document.getElementById("advisorSprintProgress");
    const clock = document.getElementById("advisorSprintClock");
    const commandProgress = document.getElementById("commandSprintProgress");
    const commandClock = document.getElementById("commandSprintClock");
    if (!progress || !clock) return;
    const now = new Date();
    const secondsElapsed = now.getUTCHours() * 3600 + now.getUTCMinutes() * 60 + now.getUTCSeconds();
    progress.value = secondsElapsed;
    if (commandProgress) commandProgress.value = secondsElapsed;
    const resetSeconds = 86400 - secondsElapsed;
    clock.textContent = translate("advisorProResetCountdown", { time: countdown(resetSeconds) });
    if (commandClock) commandClock.textContent = clock.textContent;

    const eventStatus = document.getElementById("advisorSprintWindowStatus");
    const eventProgress = document.getElementById("advisorSprintWindowProgress");
    const commandStatus = document.getElementById("commandSprintStatus");
    if (!eventStatus || !eventProgress) return;
    const window = readEventWindow();
    if (!window) {
      eventStatus.textContent = translate("advisorProEventMissing");
      eventProgress.value = 0;
      if (commandStatus) commandStatus.textContent = eventStatus.textContent;
      return;
    }
    const startText = formatUtc(new Date(window.start));
    const endText = formatUtc(new Date(window.end));
    const nowMillis = now.getTime();
    if (nowMillis < window.start) {
      eventStatus.textContent = translate("advisorProEventUpcoming", { start: startText, end: endText });
      eventProgress.value = 0;
    } else if (nowMillis <= window.end) {
      eventStatus.textContent = translate("advisorProEventActive", { start: startText, end: endText });
      eventProgress.value = Math.min(100, Math.max(0, ((nowMillis - window.start) / (window.end - window.start)) * 100));
    } else {
      eventStatus.textContent = translate("advisorProEventEnded", { end: endText });
      eventProgress.value = 100;
    }
    if (commandStatus) commandStatus.textContent = eventStatus.textContent;
  }

  function saveEventWindow(event) {
    event.preventDefault();
    const startInput = document.getElementById("advisorEventStart");
    const endInput = document.getElementById("advisorEventEnd");
    const start = parseUtcInputValue(startInput?.value || "");
    const end = parseUtcInputValue(endInput?.value || "");
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      if (typeof window.showToast === "function") window.showToast(translate("advisorProEventInvalid"), "error");
      return;
    }
    try {
      localStorage.setItem(EVENT_WINDOW_KEY, JSON.stringify({
        startUtc: new Date(start).toISOString(),
        endUtc: new Date(end).toISOString()
      }));
      updateSprint();
      if (typeof window.showToast === "function") window.showToast(translate("advisorProEventSaved"));
    } catch {
      if (typeof window.showToast === "function") window.showToast(translate("advisorProEventInvalid"), "error");
    }
  }

  function selectedReportTime() {
    const now = new Date();
    const timing = document.getElementById("advisorReportTiming")?.value || "reset";
    return timing === "reset" ? formatUtc(new Date(nextUtcReset(now))) :
      formatUtc(new Date(now.getTime() + Number(timing) * 60000));
  }

  function renderReport(saveToHistory = true) {
    const select = document.getElementById("advisorReportTemplate");
    const timing = document.getElementById("advisorReportTiming");
    const preview = document.getElementById("advisorReportPreview");
    if (!select || !timing || !preview || !select.value) return;
    const templateKey = REPORT_TEMPLATES[select.value];
    if (!templateKey) return;
    const text = translate(templateKey, { time: selectedReportTime() });
    preview.textContent = text;
    preview.classList.remove("hidden");
    if (saveToHistory && text !== lastReportFingerprint) {
      lastReportFingerprint = text;
      addHistory("report", text);
    }
    reportHasBeenGenerated = true;
    const copy = document.getElementById("advisorReportCopy");
    if (copy) copy.disabled = false;
  }

  function resetReport() {
    const select = document.getElementById("advisorReportTemplate");
    const preview = document.getElementById("advisorReportPreview");
    if (select) select.selectedIndex = 0;
    if (preview) {
      preview.textContent = "";
      preview.classList.add("hidden");
    }
    const copy = document.getElementById("advisorReportCopy");
    if (copy) copy.disabled = true;
    reportHasBeenGenerated = false;
  }

  function observeAudit() {
    const result = document.getElementById("auditFindings");
    const dashboard = document.getElementById("auditDashboard");
    if (result === observedResult && dashboard === observedDashboard) return;
    resultObserver?.disconnect();
    resultObserver = null;
    observedResult = result;
    observedDashboard = dashboard;
    if (!result && !dashboard) return;
    resultObserver = new MutationObserver(() => {
      if (dashboard?.classList.contains("hidden")) {
        lastAuditFingerprint = "";
        return;
      }
      window.clearTimeout(auditCaptureTimer);
      auditCaptureTimer = window.setTimeout(captureAudit, 100);
    });
    if (result) resultObserver.observe(result, { childList: true, characterData: true, subtree: true });
    if (dashboard) resultObserver.observe(dashboard, { attributes: true, attributeFilter: ["class"] });
    captureAudit();
  }

  function captureAudit() {
    const dashboard = document.getElementById("auditDashboard");
    const badge = document.getElementById("profileModeBadge")?.textContent.trim();
    if (!dashboard || dashboard.classList.contains("hidden") ||
        !badge || badge === translate("profileModeDemo") ||
        badge === translate("profileModeEmpty")) return;
    const snapshot = document.getElementById("auditShareText")?.value.trim() || "";
    if (snapshot && snapshot !== lastAuditFingerprint) {
      lastAuditFingerprint = snapshot;
      addHistory("diagnosis", snapshot);
    }
  }

  function saveWargameSnapshot() {
    const text = typeof window.getWargamePlanText === "function" ?
      window.getWargamePlanText() : document.getElementById("wargamePlan")?.textContent || "";
    const snapshot = text.trim();
    if (snapshot && snapshot !== lastWargameFingerprint) {
      lastWargameFingerprint = snapshot;
      addHistory("diagnosis", snapshot);
    }
  }

  function bindEvents() {
    const form = document.getElementById("advisorProKnowledgeForm");
    if (form && form.dataset.advisorProBound !== "true") {
      form.dataset.advisorProBound = "true";
      form.addEventListener("submit", event => {
        event.preventDefault();
        const input = document.getElementById("advisorProKnowledgeInput");
        lastSearchQuery = input?.value || "";
        searchKnowledge(lastSearchQuery);
      });
    }
    const searchInput = document.getElementById("advisorProKnowledgeInput");
    if (searchInput && searchInput.dataset.advisorProBound !== "true") {
      searchInput.dataset.advisorProBound = "true";
      searchInput.addEventListener("input", () => {
        lastSearchQuery = searchInput.value || "";
        searchKnowledge(lastSearchQuery);
      });
    }
    const eventForm = document.getElementById("advisorSprintEventWindow");
    if (eventForm && eventForm.dataset.advisorProBound !== "true") {
      eventForm.dataset.advisorProBound = "true";
      eventForm.addEventListener("submit", saveEventWindow);
    }
    const clearEvent = document.getElementById("advisorProEventClear");
    if (clearEvent && clearEvent.dataset.advisorProBound !== "true") {
      clearEvent.dataset.advisorProBound = "true";
      clearEvent.addEventListener("click", clearAdvisorEventWindow);
    }
    const select = document.getElementById("advisorReportTemplate");
    if (select && select.dataset.advisorProBound !== "true") {
      select.dataset.advisorProBound = "true";
      select.addEventListener("change", () => {
        renderReport();
      });
    }
    const reportTiming = document.getElementById("advisorReportTiming");
    if (reportTiming && reportTiming.dataset.advisorProBound !== "true") {
      reportTiming.dataset.advisorProBound = "true";
      reportTiming.addEventListener("change", () => {
        if (reportHasBeenGenerated) renderReport();
      });
    }
    const copyReport = document.getElementById("advisorReportCopy");
    if (copyReport && copyReport.dataset.advisorProBound !== "true") {
      copyReport.dataset.advisorProBound = "true";
      copyReport.addEventListener("click", async () => {
        renderReport();
        const text = document.getElementById("advisorReportPreview")?.textContent || "";
        if (text && await copyText(text) && typeof window.showToast === "function") {
          window.showToast(translate("advisorProReportCopied"));
        }
      });
    }
    const reset = document.getElementById("advisorReportReset");
    if (reset && reset.dataset.advisorProBound !== "true") {
      reset.dataset.advisorProBound = "true";
      reset.addEventListener("click", resetReport);
    }
    ["wargameStage", "wargameProfile"].forEach(id => {
      const control = document.getElementById(id);
      if (control && control.dataset.advisorProBound !== "true") {
        control.dataset.advisorProBound = "true";
        control.addEventListener("change", saveWargameSnapshot);
      }
    });
    const copyHistory = document.getElementById("advisorProHistoryCopy");
    if (copyHistory && copyHistory.dataset.advisorProBound !== "true") {
      copyHistory.dataset.advisorProBound = "true";
      copyHistory.addEventListener("click", async () => {
        const latest = readHistory()[0];
        if (latest && await copyText(latest.text) && typeof window.showToast === "function") {
          window.showToast(translate("advisorProHistoryCopied"));
        }
      });
    }
    const clearHistory = document.getElementById("advisorProHistoryClear");
    if (clearHistory && clearHistory.dataset.advisorProBound !== "true") {
      clearHistory.dataset.advisorProBound = "true";
      clearHistory.addEventListener("click", clearAdvisorHistory);
    }
    const sprintJump = document.getElementById("commandSprintJump");
    if (sprintJump && sprintJump.dataset.advisorProBound !== "true") {
      sprintJump.dataset.advisorProBound = "true";
      sprintJump.addEventListener("click", () => {
        if (typeof window.openTab === "function") window.openTab("events");
        const eventSubtab = document.querySelector("#tab-events .subtab[onclick*=\"ev-kvk\"]");
        if (typeof window.openEventSub === "function") window.openEventSub("ev-kvk", eventSubtab);
        const target = document.getElementById("kvkOut");
        const cardTarget = target?.closest(".card") || target;
        const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
        cardTarget?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      });
    }
  }

  function initialize() {
    if (!document.getElementById("advisorPro")) {
      resultObserver?.disconnect();
      resultObserver = null;
      observedResult = null;
      observedDashboard = null;
      return;
    }
    bindEvents();
    observeAudit();
    const eventForm = document.getElementById("advisorSprintEventWindow");
    if (eventForm && eventForm.dataset.advisorProHydrated !== "true") {
      eventForm.dataset.advisorProHydrated = "true";
      const event = readEventWindow();
      if (event) {
        const start = document.getElementById("advisorEventStart");
        const end = document.getElementById("advisorEventEnd");
        if (start) start.value = toUtcInputValue(event.start);
        if (end) end.value = toUtcInputValue(event.end);
      }
    }
    renderHistory();
    updateSprint();
    const reportCopy = document.getElementById("advisorReportCopy");
    if (reportCopy) reportCopy.disabled = !reportHasBeenGenerated;
    if (!initialized) {
      initialized = true;
      sprintTimer = window.setInterval(updateSprint, 1000);
    }
  }

  function refresh() {
    initialize();
    renderHistory();
    updateSprint();
    if (lastSearchQuery) searchKnowledge(lastSearchQuery);
    const preview = document.getElementById("advisorReportPreview");
    if (preview && !preview.classList.contains("hidden")) renderReport(false);
  }

  window.initAdvisorPro = initialize;
  window.refreshAdvisorPro = refresh;
  window.clearAdvisorHistory = clearAdvisorHistory;
  window.clearAdvisorEventWindow = clearAdvisorEventWindow;
})();
