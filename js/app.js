const ASSET_VERSION = "30.4.9";
const localeCache = new Map();
let activeLangPack = {};
const PLAYER_VIEW_KEY = "doa_player_view_v1";
const PLAYER_STATE_KEY = "doa_nexus_player_state_v2";
const ONBOARDING_KEY = "doa_onboarding_complete_v1";
const returningVisitor = Boolean(localStorage.getItem("doa_lang") || localStorage.getItem(PLAYER_STATE_KEY) || localStorage.getItem("doa_player_profile_v7"));
const PLAYER_STATE_MAX_BYTES = 1000000;
const PLAYER_STATE_MAX_FIELD_LENGTH = 10000;
const EVENT_RATE_MODES = ["kvk", "mobilization", "governor"];
const EVENT_RATE_KEYS = new Set([
  "speed", "tg", "ttg", "dust", "mythic", "epic", "essence", "hammer",
  "mithril", "widget", "charm", "gear"
]);
const KVK_CHECKLIST_VALUES = new Set(["shield", "scout", "healing", "speedups", "buffs", "rules"]);
const PLAYER_DIAGNOSIS_HISTORY_KEY = "doa_advisor_pro_history_v1";
const PLAYER_EVENT_WINDOW_KEY = "doa_advisor_pro_event_window_v1";
const PLAYER_DIAGNOSIS_HISTORY_LIMIT = 5;
const PLAYER_DIAGNOSIS_TEXT_LIMIT = 3000;
const APP_MODULES = [
  "js/kingshot-codex.js",
  "js/ocr.js",
  "js/tactical-advisor.js",
  "js/game-math.js",
  "js/battle.js",
  "js/calc-configs.js",
  "js/calc-engine.js",
  "js/calc-library.js",
  "js/calculators.js",
  "js/advisor-pro.js",
  "js/unified-advisor.js",
  "js/v15-tools.js",
  "js/unified-event.js",
  "js/commander-card.js",
  "js/tactical-ui.js"
];
let appModulesPromise = null;
let playerStateSaveTimer = null;
let playerStateStatusTimer = null;
let playerStatePersistenceReady = false;
let lastPlayerStateExportAt = 0;
let currentProfileMode = "empty";
let onboardingStep = 0;

function setPlayerView(view, persist = true) {
  const selected = view === "doa" ? "doa" : "global";
  document.getElementById("playerView").value = selected;
  document.querySelectorAll("[data-doa-only]").forEach(element => {
    element.classList.toggle("hidden", selected !== "doa");
  });
  if (persist) {
    try { localStorage.setItem(PLAYER_VIEW_KEY, selected); } catch (_) {}
  }
}

const QUICK_SEARCH_ALIASES = {
  kvkOut: "kvk svs state versus state",
  tgOut: "tg truegold true gold", advancedTgOut: "tg truegold true gold",
  vipOut: "vip", bearOut: "bear bear trap rally",
  raidSyncOut: "rally raid", marchOut: "garrison rally formation svs kvk",
  simOut: "rally garrison battle", heroCompareOut: "garrison rally bear"
};
const QUICK_SEARCH_GUIDE_ALIASES = {
  battleFormation: "formation rally garrison svs kvk",
  bearRoleJoiner: "bear rally",
  tabTruegold: "tg truegold true gold",
  navEvents: "kvk svs state versus state"
};
const CORE_CALCULATOR_IDS = ["bearOut", "simOut", "raidSyncOut", "marchOut", "heroCompareOut"];
const ALL_CALCULATOR_IDS = [
  "kvkOut", "tgOut", "advancedTgOut", "academyOut", "bagOut", "shardOut", "petOut", "vipOut",
  "top3Out", "widgetOut", "govOut", "ggOut", "troopOut", "healOut", "buildOut", "stOut",
  "bearOut", "heroCompareOut", "simOut", "raidSyncOut", "marchOut"
];

function normalizeQuickSearch(value) {
  return value.toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

function quickSearchNavigate(target) {
  const calculatorCard = target.closest(".calculator-card");
  const section = target.closest(".sec");
  if (section) openTab(section.dataset.tab);
  const eventSub = target.closest(".evsub");
  if (eventSub) openEventSub(eventSub.id, document.querySelector(`#tab-events .subtab[onclick*="${eventSub.id}"]`));
  const optimizerSub = target.closest(".subsec");
  if (optimizerSub) openSubTab(optimizerSub.id, document.querySelector(`#tab-optimizer .subtab[onclick*="${optimizerSub.id}"]`));
  for (let ancestor = target; ancestor; ancestor = ancestor.parentElement) {
    if (ancestor.tagName === "DETAILS") ancestor.open = true;
  }
  const quickSearchDialog = document.getElementById("quickSearchDialog");
  if (quickSearchDialog?.open) quickSearchDialog.close();
  target.scrollIntoView({ block: "center", behavior: "auto" });
  const primaryAction = calculatorCard && (
    [...calculatorCard.querySelectorAll("button.btn")].find(button =>
      button.getClientRects().length && getComputedStyle(button).visibility !== "hidden"
    ) ||
    [...calculatorCard.querySelectorAll("input:not([type='hidden']):not([disabled]), select:not([disabled]), textarea:not([disabled])")].find(control =>
      control.getClientRects().length && getComputedStyle(control).visibility !== "hidden"
    )
  );
  if (primaryAction) {
    const rect = primaryAction.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const hitTarget = document.elementFromPoint(x, y);
    const reachable = rect.top >= 0 && rect.bottom <= innerHeight &&
      hitTarget && (hitTarget === primaryAction || primaryAction.contains(hitTarget));
    if (!reachable) primaryAction.scrollIntoView({ block: "center", behavior: "auto" });
  }
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
}

function openAdvisorCalculator(id, mode) {
  const card = document.getElementById(id)?.closest(".calculator-card");
  if (!card) return;
  if (id === "kvkOut" && ["kvk", "mobilization"].includes(mode)) {
    const select = document.getElementById("kMode");
    if (select && select.value !== mode) {
      select.value = mode;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
  if (!document.getElementById("miniAndrzej")?.classList.contains("hidden")) toggleMiniAndrzej();
  quickSearchNavigate(card);
}

function renderCalculatorShortcuts() {
  const coreLinks = document.getElementById("coreCalculatorShortcuts");
  const allLinks = document.getElementById("allCalculatorShortcutLinks");
  if (!coreLinks || !allLinks) return;
  const wasOpen = document.getElementById("allCalculatorShortcuts")?.open || false;
  const makeLinks = ids => {
    const fragment = document.createDocumentFragment();
    ids.forEach(id => {
      const card = document.getElementById(id)?.closest(".calculator-card");
      const title = card?.querySelector("h2")?.textContent.trim();
      if (!card || !title) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn-sm";
      button.dataset.calculatorShortcut = id;
      button.textContent = title;
      button.addEventListener("click", () => quickSearchNavigate(card));
      fragment.appendChild(button);
    });
    return fragment;
  };
  coreLinks.replaceChildren(makeLinks(CORE_CALCULATOR_IDS));
  allLinks.replaceChildren(makeLinks(ALL_CALCULATOR_IDS));
  const drawer = document.getElementById("allCalculatorShortcuts");
  if (drawer) drawer.open = wasOpen;
}

function renderQuickSearch() {
  const query = normalizeQuickSearch(document.getElementById("quickSearchInput").value);
  const results = document.getElementById("quickSearchResults");
  results.replaceChildren();
  const items = [...document.querySelectorAll("#appScreen .calculator-card")].map(target => {
    const id = target.querySelector(".res[id]")?.id;
    const title = target.querySelector("h2")?.textContent.trim();
    return { id, target, title, aliases: QUICK_SEARCH_ALIASES[id] || "" };
  });
  document.querySelectorAll("#knowledgeHub details").forEach(target => {
    const summary = target.querySelector("summary");
    items.push({ target, title: summary?.textContent.trim(),
      aliases: `${target.textContent} ${QUICK_SEARCH_GUIDE_ALIASES[summary?.dataset.i18n] || ""}` });
  });
  (Array.isArray(appConfig.codes) ? appConfig.codes : []).forEach(code => {
    if (typeof code === "string" && code.trim()) items.push({
      target: document.querySelector(".gift-codes-drawer"), title: code.trim(), aliases: t("activeGiftCodes")
    });
  });
  items.filter(item => item.target && item.title &&
    normalizeQuickSearch(`${item.title} ${item.aliases}`).includes(query)).forEach(item => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn-sm";
    if (item.id) button.dataset.searchCalculator = item.id;
    button.textContent = item.title;
    button.addEventListener("click", () => quickSearchNavigate(item.target));
    results.appendChild(button);
  });
  if (!results.childElementCount) results.textContent = t("quickSearchEmpty");
}

function openQuickSearch() {
  const dialog = document.getElementById("quickSearchDialog");
  if (!dialog.open) dialog.showModal();
  document.getElementById("quickSearchInput").value = "";
  renderQuickSearch();
  document.getElementById("quickSearchInput").focus();
}

document.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    if (window.__appReady) openQuickSearch();
  }
});

function renderOnboarding() {
  const step = document.getElementById("onboardingStep");
  if (!step) return;
  step.textContent = t(["onboardingStep1", "onboardingStep2", "onboardingStep3"][onboardingStep]);
  document.getElementById("onboardingProgress").textContent = `${onboardingStep + 1} / 3`;
  document.getElementById("onboardingNext").textContent = t(onboardingStep === 2 ? "onboardingFinish" : "onboardingNext");
}

function openOnboarding() {
  const dialog = document.getElementById("onboardingDialog");
  if (!dialog || dialog.open) return;
  onboardingStep = 0;
  renderOnboarding();
  dialog.showModal();
}

function finishOnboarding() {
  localStorage.setItem(ONBOARDING_KEY, "1");
  const dialog = document.getElementById("onboardingDialog");
  if (dialog?.open) dialog.close();
}

function advanceOnboarding() {
  if (onboardingStep === 2) return finishOnboarding();
  onboardingStep++;
  renderOnboarding();
}

function getCurrentLangPack() {
  return activeLangPack;
}

async function loadLocalePack(lang) {
  if (localeCache.has(lang)) return localeCache.get(lang);
  const response = await fetch("./locales/" + lang + ".json?v=" + ASSET_VERSION, { cache: "no-store" });
  if (!response.ok) throw new Error("Missing locale file: " + lang);
  const data = await response.json();
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid locale format: " + lang);
  localeCache.set(lang, data);
  return data;
}

async function loadPartialInto(mount, partialPath) {
  const response = await fetch(partialPath + "?v=" + ASSET_VERSION, { cache: "no-store" });
  if (!response.ok) throw new Error("Cannot load partial: " + partialPath);
  mount.innerHTML = await response.text();
}

async function loadPartials(selector) {
  const mounts = Array.from(document.querySelectorAll(selector));
  await Promise.all(mounts.map(async mount => {
    const partialPath = mount.getAttribute("data-partial");
    if (partialPath) await loadPartialInto(mount, partialPath);
  }));
}

function detectInitialLanguage() {
  const saved = localStorage.getItem("doa_lang");
  if (SUPPORTED_LANGUAGES.includes(saved)) return saved;
  return window.SITE_CONFIG?.defaultLanguage || "en";
}
let currentLang = detectInitialLanguage();
let appConfig = DEFAULT_CONFIG;
let currentKvkDay = 1;
let sharedProfileLoaded = false;
let bootstrapReady = Promise.resolve();
async function loadAppModules() {
  if (appModulesPromise) return appModulesPromise;
  appModulesPromise = (async () => {
    for (const modulePath of APP_MODULES) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = modulePath + "?v=" + ASSET_VERSION;
        script.onload = resolve;
        script.onerror = () => reject(new Error("Cannot load application module: " + modulePath));
        document.body.appendChild(script);
      });
    }
  })();
  try {
    await appModulesPromise;
  } catch (error) {
    appModulesPromise = null;
    throw error;
  }
}

function t(key) {
  const pack = activeLangPack;
  if (!pack) return key;
  return pack[key] ?? key;
}

function tf(key, values) {
  return Object.entries(values).reduce(
    (message, [name, value]) => message.replaceAll(`{${name}}`, String(value)),
    t(key)
  );
}

let advisorTopic = "t11";
const ADVISOR_HEAL_FIELDS = ["wTotal", "hSpeed", "hHelps"];
const KVK_CHECKLIST_KEY = "doa_kvk_checklist_v1";
let advisorConfirmedHealFields = new Set();

function readKvkChecklist() {
  try {
    const saved = JSON.parse(localStorage.getItem(KVK_CHECKLIST_KEY) || "[]");
    return Array.isArray(saved) ? new Set(saved.filter(value =>
      ["shield", "scout", "healing", "speedups", "buffs", "rules"].includes(value)
    )) : new Set();
  } catch (error) {
    return new Set();
  }
}

function saveKvkChecklist() {
  const checkboxes = [...document.querySelectorAll("#miniAndrzej [data-kvk-check]")];
  const checked = checkboxes.filter(input => input.checked).map(input => input.dataset.kvkCheck);
  try {
    localStorage.setItem(KVK_CHECKLIST_KEY, JSON.stringify(checked));
  } catch (error) {
    // Checklist remains usable for the current session if storage is unavailable.
  }
  updateKvkChecklistProgress(checked.length, checkboxes.length);
}

function updateKvkChecklistProgress(checkedCount, totalCount) {
  const progress = document.getElementById("kvkChecklistProgress");
  const output = document.getElementById("kvkChecklistProgressText");
  if (!progress || !output) return;
  const percent = totalCount ? Math.round(checkedCount / totalCount * 100) : 0;
  progress.value = percent;
  progress.setAttribute("aria-valuenow", String(percent));
  output.textContent = tf("kvkChecklistProgress", {
    percent,
    checked: checkedCount,
    total: totalCount
  });
}

function initializeKvkChecklist() {
  const checkboxes = [...document.querySelectorAll("#miniAndrzej [data-kvk-check]")];
  if (!checkboxes.length) return;
  const saved = readKvkChecklist();
  checkboxes.forEach(input => {
    input.checked = saved.has(input.dataset.kvkCheck);
  });
  updateKvkChecklistProgress(saved.size, checkboxes.length);
}

function resetKvkChecklist() {
  document.querySelectorAll("#miniAndrzej [data-kvk-check]").forEach(input => {
    input.checked = false;
  });
  saveKvkChecklist();
}

function markAdvisorHealField(id) {
  if (ADVISOR_HEAL_FIELDS.includes(id)) advisorConfirmedHealFields.add(id);
}

function advisorHasPhrase(question, phrases, normalize) {
  return phrases.some(phrase => {
    const needle = normalize(phrase);
    if (!needle) return false;
    let index = question.indexOf(needle);
    while (index !== -1) {
      const before = question[index - 1] || "";
      const after = question[index + needle.length] || "";
      const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(needle);
      if (cjk || (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after))) return true;
      index = question.indexOf(needle, index + 1);
    }
    return false;
  });
}

function advisorCalculatorIntent(question, normalize) {
  const has = phrases => advisorHasPhrase(question, phrases, normalize);
  const calculate = has([
    "calculate", "calculator", "estimate", "how much", "how many", "cost", "costs",
    "oblicz", "kalkulator", "ile", "koszt", "berechnen", "rechner", "wie viel",
    "calculer", "calculatrice", "combien", "calcular", "calculadora", "cuanto",
    "calcolare", "calculadora", "сколько", "рассчитать", "hesapla", "hesaplayici",
    "كم", "احسب", "hitung", "berapa", "計算", "多少", "计算", "계산"
  ]);
  const t10 = has(["t10", "tier 10", "tier10"]);
  const bear = has(["bear", "bear trap", "bear hunt", "niedzwiedz", "niedzwiedzia", "oso", "ours",
    "bar", "urso", "orso", "медведь", "медведя", "ayi", "الدب", "beruang", "熊", "곰"]);
  const kvk = has(["kvk", "hog", "hall of governors", "state versus state", "state vs state"]);
  const points = has(["points", "point", "punkty", "punktow", "punkte", "puntos", "pontos",
    "punti", "очки", "очков", "puan", "نقاط", "poin", "ポイント", "积分", "점수"]);
  const resources = has(["resources", "resource", "rss", "surowce", "surowcow", "zasoby",
    "ressourcen", "ressources", "recursos", "risorse", "ресурсы", "ресурсов",
    "kaynak", "الموارد", "sumber daya", "資源", "资源", "자원"]);
  const protection = has(["protect", "protection", "protected", "loot", "lose", "loss", "storehouse",
    "ochrona", "ochronic", "strace", "magazyn", "schutz", "proteger", "protection",
    "защита", "потерять", "koruma", "حماية", "lindungi", "保護", "保护", "보호"]);
  const stronger = has(["stronger player", "stronger opponent", "stronger enemy", "stronger than me",
    "silniejszy gracz", "silniejszego gracza", "silniejszy przeciwnik", "silniejszego przeciwnika",
    "starkerer spieler", "joueur plus fort", "jugador mas fuerte", "jogador mais forte",
    "giocatore piu forte", "сильнее меня", "сильного игрока", "daha guclu oyuncu",
    "لاعب اقوى", "pemain lebih kuat", "強い相手", "更强的玩家", "더 강한 플레이어"]);
  const battle = has(["fight", "battle", "beat", "attack", "defend", "walka", "walczyc", "pokonac",
    "bitwa", "atak", "kampf", "combattre", "batalla", "luchar", "combate", "бой", "битва",
    "savas", "قتال", "melawan", "戦い", "战斗", "전투"]);
  if (t10 && (question === "t10" || calculate || resources ||
      has(["train", "training", "promote", "promotion", "szkolenie", "szkolic", "promocja"]))) return ["troopOut"];
  if (bear && (calculate || has(["rally", "formation", "damage", "hunt", "rajd", "formacja", "obrazenia",
    "caza", "degats", "伤害", "ダメージ", "피해"]))) return ["bearOut"];
  if (kvk && points && (calculate || has(["earn", "get", "zdobyc"]))) return ["kvkOut", "kvk"];
  if (resources && protection) return ["stOut"];
  if (stronger && (battle || calculate)) return ["simOut"];
  return null;
}

function routeAdvisorQuestion(event) {
  event.preventDefault();
  const normalize = value => value.normalize("NFKD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
  const question = normalize(document.getElementById("advisorQuestion")?.value.trim() || "");
  const routes = t("advisorKeywords").split(";").map(route => {
    const [topic, words] = route.split("=");
    return [topic, words ? words.split("|") : []];
  });
  const calculator = advisorCalculatorIntent(question, normalize);
  if (calculator) {
    openAdvisorCalculator(...calculator);
    return;
  }
  if (/\b(?:tg ?[5-8]|truegold (?:level|levels|cost|costs))\b/.test(question)) {
    showAdvisorTopic("truegold");
    return;
  }
  if (/\b(?:kvk|hog|hall of governors)\b/.test(question)) {
    showAdvisorTopic("events");
    return;
  }
  const stopWords = new Set(["a", "an", "and", "best", "do", "for", "how", "i", "is", "me", "my", "of", "please", "the", "to", "what", "where"]);
  const questionWords = question.split(" ").filter(word => word.length > 2 && !stopWords.has(word));
  for (const [topic, words] of routes) {
    const keywords = words.map(normalize);
    const topicWords = new Set(keywords.flatMap(keyword => keyword.split(" ")));
    const matches = question && keywords.some(keyword => {
      if (question === keyword) return true;
      return questionWords.length > 0 &&
        questionWords.every(word => topicWords.has(word)) &&
        questionWords.filter(word => topicWords.has(word)).length >= Math.min(2, questionWords.length);
    });
    if (matches) {
      if (topic === "t11") runMiniAndrzej();
      else showAdvisorTopic(topic);
      return;
    }
  }
  const calculatorRequest = advisorHasPhrase(question, ["calculator", "calculate", "kalkulator", "oblicz",
    "rechner", "berechnen", "calculatrice", "calculer", "calculadora", "calcular",
    "рассчитать", "hesapla", "احسب", "hitung", "計算", "计算", "계산"], normalize);
  if (calculatorRequest) {
    const targets = { healing: "healOut", formation: "marchOut", joiners: "marchOut", t11: "tgOut" };
    const matches = routes.filter(([topic, keywords]) => targets[topic] &&
      keywords.some(keyword => normalize(keyword).length > 2 && advisorHasPhrase(question, [keyword], normalize)));
    if (matches.length === 1) {
      openAdvisorCalculator(targets[matches[0][0]]);
      return;
    }
  }
  showAdvisorTopic("unknown");
}

function updateAdvisorTopics() {
  const activeTab = document.querySelector(".tabs .tab.active")?.dataset.section || "audit";
  document.querySelectorAll("#advisorTopics [data-advisor-tab]").forEach(button => {
    button.classList.toggle("hidden", button.dataset.advisorTab !== activeTab);
    button.setAttribute("aria-pressed", String(
      button.getAttribute("onclick") === `showAdvisorTopic('${advisorTopic}')`
    ));
  });
}

function getWargamePlanText() {
  const stage = document.getElementById("wargameStage")?.value || "pre";
  const profile = document.getElementById("wargameProfile")?.value || "f2p";
  const days = [
    "kvkDay1Label", "kvkDay2Label", "kvkDay3Label", "kvkDay4Label", "kvkDay5Label",
    "wargameEditionDay", "wargameEditionDay"
  ].map((key, index) => tf(key, { day: index + 1 }));
  const investment = t({
    pre: "wargameInvestmentPre",
    tg14: "wargameInvestmentTg14",
    tg58: "wargameInvestmentTg58"
  }[stage]);
  const gems = t({
    f2p: "wargameGemsF2p",
    low: "wargameGemsLow",
    leader: "wargameGemsLeader",
    garrison: "advisorFormation"
  }[profile]);
  return [
    t("wargameTacticalLabel"),
    `${t("wargameMoveOne")}: ${investment}`,
    `${t("wargameMoveTwo")}: ${t("advisorKvkReference")}`,
    `${t("wargameMoveThree")}: ${gems}`,
    `${t("wargamePlanTitle")}:`,
    ...days.map(day => `• ${day}`)
  ].join("\n");
}

function updateWargamePlan() {
  const plan = document.getElementById("wargamePlan");
  if (plan) plan.textContent = getWargamePlanText();
  window.refreshTacticalAdvisor?.();
}

async function copyWargamePlan() {
  try {
    await navigator.clipboard.writeText(getWargamePlanText());
    showToast(t("wargameCopied"));
  } catch (error) {
    showToast(t("clipboardCopyError"), "error");
  }
}

async function downloadCommanderCard() {
  window.openCommanderCard();
}

function updateBattleStatus() {
  const read = id => document.getElementById(id)?.value.trim() || "";
  const put = (id, value) => {
    const element = document.getElementById(id);
    if (element) element.textContent = value || "—";
  };
  const number = value => {
    if (!value) return "";
    const parsed = window.parseCompactNumber(value);
    return Number.isSafeInteger(parsed) && parsed >= 0 ?
      parsed.toLocaleString(currentLang) : "";
  };
  const name = read("audNick");
  const power = read("audPower");
  const furnace = read("audFurnace");
  const tier = read("audTier");
  const truegold = number(read("tgOwned"));
  const speedupIds = ["sp1m", "sp5m", "sp1h", "sp3h", "sp8h", "sp24h"];
  const speedupValues = speedupIds.map(id => read(id));
  let speedups = "";
  if (speedupValues.some(Boolean)) {
    const counts = Object.fromEntries(["m1", "m5", "h1", "h3", "h8", "h24"]
      .map((key, index) => [key, number(speedupValues[index]) || 0]));
    const minutes = window.DoaGameMath.speedupMinutes(counts);
    speedups = `${minutes.toLocaleString(currentLang)} ${t("minutes")}`;
  }
  const kvk = currentProfileMode !== "empty" &&
    !document.getElementById("auditDashboard")?.classList.contains("hidden") ?
    document.getElementById("audKvkReady")?.textContent.trim() : "";
  put("battleStatusName", name);
  put("battleStatusPower", power);
  put("battleStatusFurnace", furnace);
  put("battleStatusTier", tier);
  put("battleStatusTruegold", truegold);
  put("battleStatusSpeedups", speedups);
  put("battleStatusKvk", kvk);
  put("doaMemberName", name);
  put("doaMemberPower", power);
  put("doaProgressKvk", kvk);
  put("doaProgressScore", currentProfileMode !== "empty" &&
    !document.getElementById("auditDashboard")?.classList.contains("hidden") ?
    document.getElementById("audScoreVal")?.textContent.trim() : "");
  put("doaCardMode", t(currentProfileMode === "demo" ? "profileModeDemo" :
    currentProfileMode === "empty" ? "profileModeEmpty" : "profileModeUser"));
  const hasData = Boolean(name || power || furnace || tier || truegold || speedups || kvk);
  const copy = document.getElementById("copyAllianceReport");
  if (copy) copy.disabled = !hasData;
  const download = document.getElementById("downloadCommanderCard");
  if (download) download.disabled = !hasData;
  return { name, power, tier, truegold, speedups, kvk, hasData };
}

async function copyAllianceReport() {
  const status = updateBattleStatus();
  if (!status.hasData) return;
  const lines = [
    window.SITE_CONFIG.brand,
    t("subTitle"),
    currentProfileMode === "demo" && t("profileModeDemo"),
    `${t("commanderRankStatus")} ${document.getElementById("audRankBadge")?.textContent.trim() ||
      t(currentProfileMode === "demo" ? "profileModeDemo" : "profileModeUser")}`,
    status.name && `${t("auditNickname")} ${status.name}`,
    status.power && `${t("auditPower")} ${status.power}`,
    status.furnace && `${t("commanderFurnace")} ${status.furnace}`,
    status.tier && `${t("auditTroopTier")} ${status.tier}`,
    status.truegold && `${t("ownedTruegold")} ${status.truegold}`,
    status.speedups && `${t("pointsSpeed")} ${status.speedups}`,
    status.kvk && `${t("commanderReadiness")} ${status.kvk}`
  ].filter(Boolean);
  try {
    await navigator.clipboard.writeText(lines.join("\n"));
    showToast(t("auditCopied"));
  } catch (error) {
    console.error("Could not copy the alliance report:", error);
    showToast(t("clipboardCopyError"), "error");
  }
}

function advisorHealingAdvice() {
  let state;
  try {
    state = JSON.parse(localStorage.getItem(PLAYER_STATE_KEY));
  } catch {
    return t("advisorHealingMissing");
  }
  if (!state || ![2, 3].includes(state.version) || !state.fields ||
      state.profileMode !== currentProfileMode) return t("advisorHealingMissing");
  const confirmed = state.preferences?.advisorHealingConfirmed;
  const values = ADVISOR_HEAL_FIELDS.map(id => {
    const field = state.fields[id];
    const control = document.getElementById(id);
    if (!field || field.type !== "value" || typeof field.value !== "string" ||
        !control || control.value !== field.value || !field.value.trim()) return NaN;
    const explicitlyEntered = Array.isArray(confirmed) ? confirmed.includes(id) :
      field.value !== control.defaultValue && state.profileMode !== "demo";
    return explicitlyEntered ? window.parseCompactNumber(field.value) : NaN;
  });
  const [wounded, speed, helps] = values;
  if (!Number.isSafeInteger(wounded) || wounded < 1 ||
      !Number.isFinite(speed) || speed < 0 ||
      !Number.isInteger(helps) || helps < 1 || helps > 40) return t("advisorHealingMissing");
  const calculated = Math.floor(helps * 97 * (1 + speed / 100) / 3.2);
  if (!Number.isSafeInteger(calculated) || calculated < 1) return t("advisorHealingMissing");
  const batch = Math.min(wounded, calculated);
  const format = value => value.toLocaleString(currentLang, { maximumFractionDigits: 2 });
  const prefix = state.profileMode === "demo" ? t("profileModeDemo") + " — " : "";
  return prefix + tf("advisorHealingResult", {
    wounded: format(wounded), speed: format(speed), helps: format(helps),
    batch: format(batch), count: format(Math.ceil(wounded / batch))
  });
}

function updateAdvisorExample() {
  const example = document.getElementById("advisorExample");
  if (example) example.classList.toggle("hidden", !document.querySelector("#ev-bag:not(.hidden)") || !document.querySelector(".sec[data-tab='events']:not(.hidden)"));
}

function toggleMiniAndrzej() {
  const panel = document.getElementById("miniAndrzej");
  const toggle = document.getElementById("advisorToggle");
  if (!panel || !toggle) return;
  const open = panel.classList.toggle("hidden") === false;
  toggle.setAttribute("aria-expanded", String(open));
  if (open) updateBattleStatus();
  updateAdvisorTopics();
  updateAdvisorExample();
  if (open && !document.getElementById("advisorResult")?.classList.contains("hidden")) {
    if (advisorTopic === "t11") runMiniAndrzej();
    else showAdvisorTopic(advisorTopic);
  }
}

function runAdvisorExample() {
  const button = document.querySelector("#ev-bag:not(.hidden) [data-calc-action='demo']");
  if (!button || !document.querySelector(".sec[data-tab='events']:not(.hidden)")) return;
  button.click();
  toggleMiniAndrzej();
  document.getElementById("bagOut")?.scrollIntoView({ block: "nearest" });
}

function showAdvisorTopic(topic) {
  advisorTopic = topic;
  updateAdvisorTopics();
  const result = document.getElementById("advisorResult");
  if (!result) return;
  if (topic === "t11") return runMiniAndrzej();
  result.classList.remove("hidden");
  if (topic === "formation") result.textContent = t("advisorFormation");
  if (topic === "joiners") result.textContent = t("advisorJoiners");
  if (topic === "ocr") result.textContent = t("scanDescription");
  if (topic === "healing") result.textContent = t("advisorHealing") + " " + advisorHealingAdvice();
  if (topic === "gear") result.textContent = t("advisorGear");
  if (topic === "truegold") result.textContent = t("advisorTruegoldReference");
  if (topic === "events") result.textContent = t("advisorKvkReference");
  if (topic === "unknown") result.textContent = t("advisorUnknown");
}

function runMiniAndrzej() {
  advisorTopic = "t11";
  updateAdvisorTopics();
  const result = document.getElementById("advisorResult");
  if (!result) return;
  const raw = document.getElementById("tgOwned")?.value.trim() || "";
  const owned = raw ? window.parseCompactNumber(raw) : NaN;
  result.classList.remove("hidden");
  if (!Number.isSafeInteger(owned) || owned < 0) {
    result.textContent = t("advisorMissing");
    return;
  }
  const format = value => value.toLocaleString(currentLang);
  const advice = tf("advisorResult", {
    have: format(owned), need: format(10324), missing: format(Math.max(0, 10324 - owned)),
    dust: format(13421), gold: format(3974000)
  });
  const next = t(owned < 10324 ? "advisorShort" : "advisorEnough");
  result.textContent = (currentProfileMode === "demo" ? t("profileModeDemo") + " — " : "") + advice + " " + next;
}

function showToast(message, type = "info") {
  const region = document.getElementById("toastRegion");
  if (!region || !message) return;
  const toast = document.createElement("div");
  toast.className = "toast" + (type === "error" ? " error" : "");
  toast.textContent = message;
  region.replaceChildren(toast);
  window.setTimeout(() => {
    if (toast.parentElement === region) toast.remove();
  }, 4200);
}

function setProfileMode(mode) {
  if (currentProfileMode === "demo" && mode === "user") advisorConfirmedHealFields.clear();
  currentProfileMode = ["demo", "user"].includes(mode) ? mode : "empty";
  const badge = document.getElementById("profileModeBadge");
  const advisorBadge = document.getElementById("advisorProfileMode");
  const welcome = document.getElementById("profileWelcome");
  const editor = document.getElementById("manualProfileEditor");
  document.getElementById("auditLoadDemo")?.classList.toggle("hidden", currentProfileMode !== "empty");
  document.getElementById("auditDemoNotice")?.classList.toggle("hidden", currentProfileMode !== "demo");
  updateBattleStatus();
  if (editor && currentProfileMode !== "empty") editor.classList.remove("hidden");
  if (badge) {
    const key = currentProfileMode === "demo" ? "profileModeDemo" :
      currentProfileMode === "user" ? "profileModeUser" : "profileModeEmpty";
    badge.textContent = t(key);
    badge.classList.toggle("info", currentProfileMode === "empty");
    badge.classList.toggle("ok", currentProfileMode === "user");
    badge.classList.toggle("purple", currentProfileMode === "demo");
  }
  if (advisorBadge) {
    advisorBadge.textContent = t(currentProfileMode === "demo" ? "profileModeDemo" :
      currentProfileMode === "user" ? "profileModeUser" : "profileModeEmpty");
  }
  if (welcome) welcome.classList.toggle("hidden", currentProfileMode !== "empty");
  window.refreshV15Tools?.();
}

function openManualProfile() {
  const editor = document.getElementById("manualProfileEditor");
  if (!editor) return;
  editor.classList.remove("hidden");
  editor.scrollIntoView({ behavior: "smooth", block: "center" });
  document.getElementById("audPower")?.focus({ preventScroll: true });
}

function loadDemoProfile() {
  if (window.isTacticalOcrRunning?.()) {
    showToast(t("enemyReportOcrBusy"));
    return false;
  }
  advisorConfirmedHealFields.clear();
  const demoFields = {
    audNick: "Demo Commander", audPower: "65.5", audFurnace: "30", audVip: "8", audTier: "T10",
    infC: "60", infG: "58", infH: "40", infB: "40", infM: "6", infMi: "0",
    arcH: "65", arcB: "65", arcC: "45", arcG: "45", arcM: "7", arcMi: "0",
    cavH: "50", cavB: "50", cavC: "35", cavG: "35", cavM: "5", cavMi: "0",
    budHam: "120", budMit: "10", widOwned: "45",
    ch_inf_1: "4", ch_inf_2: "4", ch_inf_3: "4", ch_inf_4: "4", ch_inf_5: "3", ch_inf_6: "3",
    ch_arc_1: "5", ch_arc_2: "5", ch_arc_3: "5", ch_arc_4: "4", ch_arc_5: "4", ch_arc_6: "4",
    ch_cav_1: "3", ch_cav_2: "3", ch_cav_3: "3", ch_cav_4: "3", ch_cav_5: "3", ch_cav_6: "3",
    cGuides: "650", cDesigns: "580", cSecrets: "0", ggSatin: "25000", ggThreads: "350", ggVision: "40",
    trCount: "15000", wTotal: "120000", kSpeed: "4500", kTg: "150", kTtg: "5", kDust: "120",
    kMythic: "80", kEpic: "120", kEssence: "45", kHammer: "40", kMithril: "2", kWidget: "15",
    kCharmPts: "400", kGearPts: "600", tgOwned: "850", ttgOwned: "15",
    sp1m: "120", sp5m: "340", sp1h: "85", sp3h: "24", sp8h: "12", sp24h: "3",
    shOwned: "280", petFood: "18000", petMarks: "140", petMedals: "25", vipOwned: "45000",
    InfantryAttack: "84.5", InfantryDefense: "71.2", InfantryHealth: "68.4", InfantryLethality: "55.1",
    CavalryAttack: "91.3", CavalryDefense: "66.7", CavalryHealth: "62.8", CavalryLethality: "73.6",
    ArcherAttack: "105.2", ArcherDefense: "58.9", ArcherHealth: "54.3", ArcherLethality: "88.4",
    chiefGearSlot1: "gold", chiefGearSlot2: "gold1", chiefGearSlot3: "purple3",
    chiefGearSlot4: "purple2", chiefGearSlot5: "purple", chiefGearSlot6: "blue",
    inventoryAlloy: "42", inventoryPolish: "18", inventoryDesignPlans: "7"
  };
  const demoHeroes = [
    { name: "Jabel", stars: "5", gear: "42", weapon: "7" },
    { name: "Hilde", stars: "5", gear: "38", weapon: "6" },
    { name: "Marlin", stars: "5", gear: "40", weapon: "8" },
    { name: "Chenko", stars: "4", gear: "32", weapon: "5" },
    { name: "Amane", stars: "4", gear: "35", weapon: "4" }
  ];
  const demoStats = Object.fromEntries(Object.entries(demoFields).filter(([key]) =>
    /^(?:Infantry|Cavalry|Archer)(?:Attack|Defense|Health|Lethality)$/.test(key)));
  Object.entries(demoFields).forEach(([id, value]) => {
    const control = document.getElementById(id);
    if (control) control.value = value;
  });
  document.getElementById("manualProfileEditor")?.classList.remove("hidden");
  setProfileMode("demo");
  if (window.loadTacticalDemoSnapshot?.({ fields: demoFields, heroes: demoHeroes, stats: demoStats }) === false) {
    return false;
  }
  window.setTacticalGoal?.("bear");
  refreshLocalizedOutputs();
  if (typeof runFullAudit === "function") runFullAudit();
  savePlayerState(true);
  return true;
}

function tryDemoScannerFlow() {
  if (loadDemoProfile() === false) return;
  const target = document.getElementById("tacticalSquadBuilder");
  if (target) target.open = true;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const behavior = reducedMotion ? "auto" : "smooth";
  target?.scrollIntoView({ behavior, block: "start" });
}

const PROFILE_SOURCE_IDS = new Set([
  "audNick", "audPower", "audFurnace", "audVip", "audTier",
  "infC", "infG", "infH", "infB", "infM", "infMi",
  "arcH", "arcB", "arcC", "arcG", "arcM", "arcMi",
  "cavH", "cavB", "cavC", "cavG", "cavM", "cavMi",
  "ch_inf_1", "ch_inf_2", "ch_inf_3", "ch_inf_4", "ch_inf_5", "ch_inf_6",
  "ch_arc_1", "ch_arc_2", "ch_arc_3", "ch_arc_4", "ch_arc_5", "ch_arc_6",
  "ch_cav_1", "ch_cav_2", "ch_cav_3", "ch_cav_4", "ch_cav_5", "ch_cav_6",
  "chiefGearSlot1", "chiefGearSlot2", "chiefGearSlot3",
  "chiefGearSlot4", "chiefGearSlot5", "chiefGearSlot6"
]);

function markProfileAsUserData(target) {
  if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) {
    if (PROFILE_SOURCE_IDS.has(target.id) && target.value.trim() !== "") setProfileMode("user");
  }
}

/* Zegar UTC na żywo i odliczanie do resetu 00:00 UTC */
function updateUtcClock() {
  const now = new Date();
  const hh = String(now.getUTCHours()).padStart(2, "0");
  const mm = String(now.getUTCMinutes()).padStart(2, "0");
  const ss = String(now.getUTCSeconds()).padStart(2, "0");
  const clockEl = document.getElementById("utcClock");
  if (clockEl) clockEl.textContent = "UTC " + hh + ":" + mm + ":" + ss;

  const remSec = 86400 - (now.getUTCHours() * 3600 + now.getUTCMinutes() * 60 + now.getUTCSeconds());
  const rh = String(Math.floor(remSec / 3600)).padStart(2, "0");
  const rm = String(Math.floor((remSec % 3600) / 60)).padStart(2, "0");
  const rs = String(remSec % 60).padStart(2, "0");
  const cdEl = document.getElementById("resetCountdown");
  if (cdEl) cdEl.textContent = tf("resetCountdown", { time: rh + ":" + rm + ":" + rs });
}
setInterval(updateUtcClock, 1000);
updateUtcClock();

function refreshLocalizedOutputs() {
  window.refreshAdvisorPro?.();
  window.refreshCommanderCard?.();
  const advisorResult = document.getElementById("advisorResult");
  if (advisorResult && !advisorResult.classList.contains("hidden")) {
    if (advisorTopic === "t11") runMiniAndrzej();
    else showAdvisorTopic(advisorTopic);
  }
  if (typeof renderCodes === "function") renderCodes();
  if (typeof renderDetectedFields === "function") renderDetectedFields();
  if (typeof calcBear === "function") calcBear();
  if (typeof renderHeroMetaGuide === "function") renderHeroMetaGuide();
  if (typeof calcMarch === "function") calcMarch();
  if (typeof showKvkDay === "function") showKvkDay(currentKvkDay);
  if (typeof updateKvkPrepTracker === "function") updateKvkPrepTracker();
  if (typeof renderWarAcademyRows === "function") {
    renderWarAcademyRows();
    const academyOut = document.getElementById("academyOut");
    if (academyOut && !academyOut.classList.contains("hidden")) calcWarAcademy();
  }
  const advancedOut = document.getElementById("advancedTgOut");
  if (typeof calcAdvancedTruegold === "function" && advancedOut && !advancedOut.classList.contains("hidden")) calcAdvancedTruegold();
  const raidOut = document.getElementById("raidSyncOut");
  if (typeof calcRaidSync === "function" && raidOut && !raidOut.classList.contains("hidden")) calcRaidSync();
  const ministryOut = document.getElementById("ministryOut");
  if (typeof generateMinistrySchedule === "function" && ministryOut && !ministryOut.classList.contains("hidden")) generateMinistrySchedule();
  const kvkOut = document.getElementById("kvkOut");
  if (typeof calcKvk === "function" && kvkOut && !kvkOut.classList.contains("hidden")) calcKvk();
  const tgOut = document.getElementById("tgOut");
  if (typeof calcTruegold === "function" && tgOut && !tgOut.classList.contains("hidden")) calcTruegold();
  const bagOut = document.getElementById("bagOut");
  if (bagOut && !bagOut.classList.contains("hidden")) {
    if (bagOut.dataset.calcDemo === "true" && typeof calculateBagDemo === "function") calculateBagDemo();
    else if (typeof calcBag === "function") calcBag();
  }
  const shardOut = document.getElementById("shardOut");
  if (typeof calcShards === "function" && shardOut && !shardOut.classList.contains("hidden")) calcShards();
  const petOut = document.getElementById("petOut");
  if (typeof calcPets === "function" && petOut && !petOut.classList.contains("hidden")) calcPets();
  const vipOut = document.getElementById("vipOut");
  if (typeof calcVip === "function" && vipOut && !vipOut.classList.contains("hidden")) calcVip();
  const healOut = document.getElementById("healOut");
  if (typeof calcHeal === "function" && healOut && !healOut.classList.contains("hidden")) calcHeal();
  const top3Out = document.getElementById("top3Out");
  if (typeof calcTop3Gear === "function" && top3Out && !top3Out.classList.contains("hidden")) calcTop3Gear();
  const widgetOut = document.getElementById("widgetOut");
  if (typeof calcWidgets === "function" && widgetOut && !widgetOut.classList.contains("hidden")) calcWidgets();
  const govOut = document.getElementById("govOut");
  if (typeof calcGovCharms === "function" && govOut && !govOut.classList.contains("hidden")) calcGovCharms();
  const ggOut = document.getElementById("ggOut");
  if (typeof calcGovGear === "function" && ggOut && !ggOut.classList.contains("hidden")) calcGovGear();
  const troopOut = document.getElementById("troopOut");
  if (typeof calcTroops === "function" && troopOut && !troopOut.classList.contains("hidden")) calcTroops();
  const buildOut = document.getElementById("buildOut");
  if (typeof calcBuild === "function" && buildOut && !buildOut.classList.contains("hidden")) calcBuild();
  const stOut = document.getElementById("stOut");
  if (typeof calcStorehouse === "function" && stOut && !stOut.classList.contains("hidden")) calcStorehouse();
  if (typeof compareHeroes === "function") compareHeroes();
  const auditDashboard = document.getElementById("auditDashboard");
  if (auditDashboard && !auditDashboard.classList.contains("hidden")) runFullAudit();
}

async function setLang(lang) {
  try {
    currentLang = SUPPORTED_LANGUAGES.includes(lang) ? lang : "en";
    activeLangPack = await loadLocalePack(currentLang);
    localStorage.setItem("doa_lang", currentLang);
    if (playerStatePersistenceReady) schedulePlayerStateSave();
    document.documentElement.lang = currentLang;
    const direction = currentLang === "ar" ? "rtl" : "ltr";
    document.documentElement.dir = direction;
    document.body.dir = direction;
    const sel = document.getElementById("langSelect");
    if (sel) sel.value = currentLang;
    const prelaunchSelect = document.getElementById("prelaunchLanguage");
    if (prelaunchSelect) prelaunchSelect.value = currentLang;

    document.querySelectorAll("[data-i18n]").forEach(el => {
      const key = el.getAttribute("data-i18n");
      const translated = t(key);
      if (translated !== key) el.textContent = translated;
    });
    document.getElementById("prelaunchSubtitle").textContent = t("subTitle");
    document.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
      const key = el.getAttribute("data-i18n-placeholder");
      const translated = t(key);
      if (translated !== key) el.placeholder = translated;
    });
    document.querySelectorAll("[data-i18n-aria-label]").forEach(el => {
      const key = el.getAttribute("data-i18n-aria-label");
      const translated = t(key);
      if (translated !== key) el.setAttribute("aria-label", translated);
    });
    document.querySelectorAll("[data-i18n-title]").forEach(el => {
      const translated = t(el.getAttribute("data-i18n-title"));
      if (translated !== el.getAttribute("data-i18n-title")) el.title = translated;
    });

    setProfileMode(currentProfileMode);
    window.refreshV15Tools?.();
    refreshLocalizedOutputs();
    initializeKvkChecklist();
    updateWargamePlan();
    renderOnboarding();
    window.refreshCalculatorLibrary?.();
    window.refreshTacticalScanner?.();
    window.refreshUnifiedEvent?.();
    renderCalculatorShortcuts();
  } catch (error) {
    console.warn("setLang failed, applying safe fallback:", error);
    currentLang = "en";
    document.documentElement.lang = currentLang;
    document.documentElement.dir = "ltr";
    document.body.dir = "ltr";
    const sel = document.getElementById("langSelect");
    if (sel) sel.value = currentLang;
  } finally {
    document.documentElement.classList.remove("i18n-loading");
  }
}

async function showApp() {
  const appScreen = document.getElementById("appScreen");
  if (appScreen.dataset.appLoaded !== "true") {
    await loadAppModules();
    await loadPartialInto(appScreen, "partials/app-screen.html");
    await loadPartials("#appScreen [data-partial]");
    appScreen.dataset.appLoaded = "true";
    runSafeInitStep("initializeTacticalTools", () => initializeTacticalTools());
    runSafeInitStep("loadSharedProfileFromHash", () => loadSharedProfileFromHash());
    runSafeInitStep("initializeTacticalScanner", () => window.initializeTacticalScanner?.());
    runSafeInitStep("compareHeroes", () => compareHeroes());
    runSafeInitStep("initAdvisorPro", () => window.initAdvisorPro());
    runSafeInitStep("initUnifiedEvent", () => window.initUnifiedEvent?.());
    runSafeInitStep("initUnifiedAdvisor", () => window.UnifiedAdvisor?.init());
    runSafeInitStep("initV15Tools", () => window.V15Tools?.init());
    runSafeInitStep("refreshTacticalIcons", () => window.refreshTacticalIcons());
  }
  initializePlayerStatePersistence();
  restorePlayerState();
  setProfileMode(currentProfileMode);
  applyConfigToUI();
  await setLang(currentLang);
  window.refreshRallySync?.();
  renderCalculatorShortcuts();
  appScreen.classList.remove("hidden");
  setPlayerView(localStorage.getItem(PLAYER_VIEW_KEY), false);
  ["stateSaveBtn", "stateExportBtn", "stateImportBtn", "stateResetBtn"].forEach(id => {
    const control = document.getElementById(id);
    if (control) control.classList.remove("hidden");
  });
  openTab("audit");
  if (!document.documentElement.classList.contains("prelaunch-locked") && !localStorage.getItem(ONBOARDING_KEY)) {
    if (returningVisitor) localStorage.setItem(ONBOARDING_KEY, "1");
    else {
      const dialog = document.getElementById("onboardingDialog");
      dialog.addEventListener("cancel", finishOnboarding, { once: true });
      openOnboarding();
    }
  }
}

function openTab(tabId, btn) {
  document.querySelectorAll("#appScreen > .sec").forEach(section => {
    section.classList.toggle("hidden", section.dataset.tab !== tabId);
  });
  document.querySelectorAll(".tabs .tab").forEach(button => {
    const active = button.dataset.section === tabId;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  updateAdvisorExample();
  updateAdvisorTopics();
  updateBattleStatus();
  if (tabId === "audit" && typeof runFullAudit === "function" && currentProfileMode !== "empty") runFullAudit();
  if (tabId === "audit") {
    requestAnimationFrame(() => {
      const action = document.getElementById("scanApplyVerified");
      const navigation = document.querySelector(".tabs.primary-nav");
      const actionRect = action?.getBoundingClientRect();
      const navigationRect = navigation?.getBoundingClientRect();
      if (!actionRect || !navigationRect || !actionRect.height || !navigationRect.height) return;
      if (actionRect.bottom > navigationRect.top && actionRect.top < navigationRect.bottom) {
        window.scrollBy({ top: actionRect.bottom - navigationRect.top + 16, behavior: "auto" });
      }
    });
  }
}

function openSubTab(subId, btn) {
  document.querySelectorAll(".subsec").forEach(s => s.classList.add("hidden"));
  document.querySelectorAll("#tab-optimizer .subtab").forEach(b => b.classList.remove("active"));
  document.getElementById(subId).classList.remove("hidden");
  if (btn) btn.classList.add("active");
}

function openEventSub(subId, btn) {
  document.querySelectorAll(".evsub").forEach(s => s.classList.add("hidden"));
  document.querySelectorAll("#tab-events .subtab").forEach(b => b.classList.remove("active"));
  document.getElementById(subId).classList.remove("hidden");
  if (btn) btn.classList.add("active");
  updateAdvisorExample();
}
const PERSIST_IDS = [
  "audNick","audPower","audFurnace","audVip","audTier",
  "mCap","mMode","infC","infG","infH","infB","infM","infMi",
  "arcH","arcB","arcC","arcG","arcM","arcMi",
  "cavH","cavB","cavC","cavG","cavM","cavMi","budHam","budMit",
  "ch_inf_1","ch_inf_2","ch_inf_3","ch_inf_4","ch_inf_5","ch_inf_6",
  "ch_arc_1","ch_arc_2","ch_arc_3","ch_arc_4","ch_arc_5","ch_arc_6",
  "ch_cav_1","ch_cav_2","ch_cav_3","ch_cav_4","ch_cav_5","ch_cav_6",
  "cGuides","cDesigns","cSecrets","ggSatin","ggThreads","ggVision",
  "trCount","trSpeed","wTotal","wBatch","hSpeed","hHelps","healAutoWindow",
  "heroAName","heroAGen","heroAClass","heroAAttack","heroALethality","heroADamage",
  "heroBName","heroBGen","heroBClass","heroBAttack","heroBLethality","heroBDamage",
  "sp1m","sp5m","sp1h","sp3h","sp8h","sp24h","tgOwned","ttgOwned","shOwned",
  "petFood","petMarks","petMedals","vipCur","vipTar","vipOwned"
];

function getPlayerStateControls() {
  const appScreen = document.getElementById("appScreen");
  const controls = appScreen ? Array.from(appScreen.querySelectorAll("input, select, textarea")) : [];
  const language = document.getElementById("langSelect");
  if (language) controls.push(language);
  return controls.filter(control => control.id &&
    !["file", "password", "button", "submit", "reset", "image"].includes(control.type) &&
    !control.hasAttribute("data-playstyle") &&
    !control.hasAttribute("data-profile-exclude") &&
    !["titanScenarioCalculator", "titanOpponent"].includes(control.id) &&
    !control.readOnly && !["playerStateImportInput", "playerTransferCode", "advisorQuestion"].includes(control.id));
}

function getControlStateType(control) {
  if (control.tagName === "SELECT") return "select";
  if (control.type === "checkbox" || control.type === "radio") return control.type;
  return "value";
}

function getEventRatePreferences() {
  const eventRates = {};
  EVENT_RATE_MODES.forEach(mode => {
    const stored = localStorage.getItem("doa_event_rates_" + mode);
    if (!stored) return;
    try {
      const rates = JSON.parse(stored);
      if (!rates || typeof rates !== "object" || Array.isArray(rates)) return;
      const safeRates = {};
      Object.entries(rates).forEach(([key, value]) => {
        const number = Number(value);
        if (EVENT_RATE_KEYS.has(key) && Number.isFinite(number) && number >= 0 && number <= 1e12) {
          safeRates[key] = number;
        }
      });
      eventRates[mode] = safeRates;
    } catch (error) {
      console.warn("Could not include saved event rates in player state:", error);
    }
  });
  return eventRates;
}

function getPlayerDiagnosisHistory() {
  try {
    const raw = localStorage.getItem(PLAYER_DIAGNOSIS_HISTORY_KEY) || "[]";
    if (raw.length > 100000) return [];
    const history = JSON.parse(raw);
    if (!Array.isArray(history)) return [];
    return history.filter(item =>
      item && (item.kind === "diagnosis" || item.kind === "report") &&
      typeof item.text === "string" && item.text.length <= PLAYER_DIAGNOSIS_TEXT_LIMIT &&
      typeof item.createdAt === "string" && Number.isFinite(Date.parse(item.createdAt))
    ).slice(0, PLAYER_DIAGNOSIS_HISTORY_LIMIT);
  } catch {
    return [];
  }
}

function getPlayerEventWindow() {
  try {
    const windowValue = JSON.parse(localStorage.getItem(PLAYER_EVENT_WINDOW_KEY) || "null");
    const start = Date.parse(windowValue?.startUtc || "");
    const end = Date.parse(windowValue?.endUtc || "");
    return Number.isFinite(start) && Number.isFinite(end) && end > start ?
      { startUtc: new Date(start).toISOString(), endUtc: new Date(end).toISOString() } : null;
  } catch {
    return null;
  }
}

function getKvkChecklistPreferences() {
  try {
    const checked = JSON.parse(localStorage.getItem(KVK_CHECKLIST_KEY) || "[]");
    return Array.isArray(checked) ?
      [...new Set(checked.filter(value => KVK_CHECKLIST_VALUES.has(value)))] : [];
  } catch {
    return [];
  }
}

function capturePlayerState() {
  const fields = {};
  getPlayerStateControls().forEach(control => {
    const type = getControlStateType(control);
    const value = type === "checkbox" || type === "radio" ? control.checked :
      (control.tagName === "SELECT" && control.multiple ?
        Array.from(control.selectedOptions, option => option.value) : control.value);
    if (typeof value === "string" && value.length > PLAYER_STATE_MAX_FIELD_LENGTH) return;
    fields[control.id] = { type, value };
  });
  return {
    version: 3,
    savedAt: new Date().toISOString(),
    profileMode: currentProfileMode,
    language: currentLang,
    fields,
    preferences: {
      eventRates: getEventRatePreferences(),
      eventMode: EVENT_RATE_MODES.includes(localStorage.getItem("doa_event_mode")) ?
        localStorage.getItem("doa_event_mode") : null,
      advisorHealingConfirmed: [...advisorConfirmedHealFields],
      kvkChecklist: getKvkChecklistPreferences(),
      advisorEventWindow: getPlayerEventWindow()
    },
    diagnosisHistory: getPlayerDiagnosisHistory()
  };
}

function setPlayerStateStatus(key) {
  const status = document.getElementById("stateStatus");
  if (!status) return;
  clearTimeout(playerStateStatusTimer);
  status.textContent = t(key);
  status.classList.remove("hidden");
  playerStateStatusTimer = setTimeout(() => status.classList.add("hidden"), 3000);
}

function savePlayerState(silent = true) {
  try {
    localStorage.setItem(PLAYER_STATE_KEY, JSON.stringify(capturePlayerState()));
    if (!silent) setPlayerStateStatus("stateSaved");
    return true;
  } catch (error) {
    console.error("Could not save player state:", error);
    if (!silent) setPlayerStateStatus("stateSaveError");
    return false;
  }
}

function schedulePlayerStateSave() {
  if (!playerStatePersistenceReady) return;
  clearTimeout(playerStateSaveTimer);
  playerStateSaveTimer = setTimeout(() => {
    playerStateSaveTimer = null;
    savePlayerState(true);
    if (currentProfileMode !== "empty" || advisorTopic === "healing") refreshLocalizedOutputs();
  }, 250);
}

function initializePlayerStatePersistence() {
  if (playerStatePersistenceReady) return;
  const saveOnChange = event => {
    if (event.target instanceof Element &&
        event.target.closest("#appScreen, #langSelect")) {
      if (window.__calcDemoFilling || event.target.closest("[data-calc-demo-active]")) return;
      if (event.target.closest("[data-calc-demo-panel]")) return;
      if (event.target.id === "advisorQuestion") return;
      markProfileAsUserData(event.target);
      markAdvisorHealField(event.target.id);
      updateBattleStatus();
      if (event.target.id === "tgOwned" && advisorTopic === "t11" && !document.getElementById("advisorResult")?.classList.contains("hidden")) runMiniAndrzej();
      if (PROFILE_SOURCE_IDS.has(event.target.id) && currentProfileMode !== "empty" &&
          typeof runFullAudit === "function") runFullAudit();
      schedulePlayerStateSave();
    }
  };
  document.addEventListener("input", saveOnChange);
  document.addEventListener("change", saveOnChange);
  window.addEventListener("beforeunload", () => {
    if (playerStatePersistenceReady) savePlayerState(true);
  });
  playerStatePersistenceReady = true;
}

function restorePlayerStateFields(fields) {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) return 0;
  const controls = new Map(getPlayerStateControls().map(control => [control.id, control]));
  let restored = 0;
  Object.entries(fields).forEach(([id, field]) => {
    const control = controls.get(id);
    if (!control || !field || typeof field !== "object" ||
        field.type !== getControlStateType(control)) return;
    if (field.type === "checkbox" || field.type === "radio") {
      if (typeof field.value !== "boolean") return;
      control.checked = field.value;
    } else if (field.type === "select") {
      const values = control.multiple ? field.value : [field.value];
      if (!Array.isArray(values) || values.some(value =>
        typeof value !== "string" ||
        !Array.from(control.options).some(option => option.value === value))) return;
      if (control.multiple) {
        Array.from(control.options).forEach(option => { option.selected = values.includes(option.value); });
      } else {
        control.value = values[0];
      }
    } else {
      if (typeof field.value !== "string" || field.value.length > PLAYER_STATE_MAX_FIELD_LENGTH) return;
      if (control.type === "number" && field.value !== "") {
        const number = Number(field.value);
        const min = control.min === "" ? -Infinity : Number(control.min);
        const max = control.max === "" ? Infinity : Number(control.max);
        if (!Number.isFinite(number) || number < min || number > max) return;
      }
      control.value = field.value;
    }
    restored++;
  });
  return restored;
}

function hasRestorablePlayerStateField(fields) {
  const controls = new Map(getPlayerStateControls().map(control => [control.id, control]));
  return Object.entries(fields).some(([id, field]) => {
    const control = controls.get(id);
    if (!control || !field || typeof field !== "object" ||
        field.type !== getControlStateType(control)) return false;
    if (field.type === "checkbox" || field.type === "radio") return typeof field.value === "boolean";
    if (field.type === "select") {
      const values = control.multiple ? field.value : [field.value];
      return Array.isArray(values) && !values.some(value =>
        typeof value !== "string" ||
        !Array.from(control.options).some(option => option.value === value));
    }
    if (typeof field.value !== "string" || field.value.length > PLAYER_STATE_MAX_FIELD_LENGTH) return false;
    if (control.type !== "number" || field.value === "") return true;
    const number = Number(field.value);
    const min = control.min === "" ? -Infinity : Number(control.min);
    const max = control.max === "" ? Infinity : Number(control.max);
    return Number.isFinite(number) && number >= min && number <= max;
  });
}

function restoreEventRatePreferences(preferences) {
  if (!preferences || typeof preferences !== "object" || !preferences.eventRates ||
      typeof preferences.eventRates !== "object" || Array.isArray(preferences.eventRates)) return false;
  let restored = false;
  EVENT_RATE_MODES.forEach(mode => {
    const rates = preferences.eventRates[mode];
    if (rates === undefined || !rates || typeof rates !== "object" || Array.isArray(rates)) return;
    const safeRates = {};
    Object.entries(rates).forEach(([key, value]) => {
      if (EVENT_RATE_KEYS.has(key) && typeof value === "number" &&
          Number.isFinite(value) && value >= 0 && value <= 1e12) safeRates[key] = value;
    });
    localStorage.setItem("doa_event_rates_" + mode, JSON.stringify(safeRates));
    restored = true;
  });
  return restored;
}

function sanitizePlayerDiagnosisHistory(history) {
  if (!Array.isArray(history) || history.length > PLAYER_DIAGNOSIS_HISTORY_LIMIT) return null;
  const safeHistory = [];
  for (const item of history) {
    if (!item || !["diagnosis", "report"].includes(item.kind) ||
        typeof item.text !== "string" || !item.text.trim() ||
        item.text.length > PLAYER_DIAGNOSIS_TEXT_LIMIT ||
        typeof item.createdAt !== "string" || !Number.isFinite(Date.parse(item.createdAt))) return null;
    safeHistory.push({ kind: item.kind, text: item.text, createdAt: new Date(item.createdAt).toISOString() });
  }
  return safeHistory;
}

function sanitizePlayerEventWindow(windowValue) {
  if (windowValue === null) return null;
  if (!windowValue || typeof windowValue !== "object" || Array.isArray(windowValue) ||
      typeof windowValue.startUtc !== "string" || typeof windowValue.endUtc !== "string") return undefined;
  const start = Date.parse(windowValue.startUtc);
  const end = Date.parse(windowValue.endUtc);
  return Number.isFinite(start) && Number.isFinite(end) && end > start ?
    { startUtc: new Date(start).toISOString(), endUtc: new Date(end).toISOString() } : undefined;
}

function validatePlayerState(data, options = {}) {
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      ![2, 3].includes(data.version) || !data.fields || typeof data.fields !== "object" ||
      Array.isArray(data.fields) || !hasRestorablePlayerStateField(data.fields)) return 0;
  if (data.version === 3 &&
      (!SUPPORTED_LANGUAGES.includes(data.language) || !Array.isArray(data.diagnosisHistory) ||
       !data.preferences || typeof data.preferences !== "object" || Array.isArray(data.preferences) ||
       !data.preferences.eventRates || typeof data.preferences.eventRates !== "object" ||
       Array.isArray(data.preferences.eventRates))) return 0;
  if (data.preferences !== undefined &&
      (!data.preferences || typeof data.preferences !== "object" || Array.isArray(data.preferences))) return 0;

  const history = data.diagnosisHistory === undefined ? undefined :
    sanitizePlayerDiagnosisHistory(data.diagnosisHistory);
  if (data.diagnosisHistory !== undefined && history === null) return 0;
  const preferences = data.preferences || {};
  if (preferences.eventMode !== undefined && preferences.eventMode !== null &&
      !EVENT_RATE_MODES.includes(preferences.eventMode)) return 0;
  if (preferences.advisorHealingConfirmed !== undefined &&
      !Array.isArray(preferences.advisorHealingConfirmed)) return 0;
  if (preferences.kvkChecklist !== undefined &&
      (!Array.isArray(preferences.kvkChecklist) || preferences.kvkChecklist.length > KVK_CHECKLIST_VALUES.size)) return 0;
  const eventWindow = preferences.advisorEventWindow === undefined ? undefined :
    sanitizePlayerEventWindow(preferences.advisorEventWindow);
  if (preferences.advisorEventWindow !== undefined && eventWindow === undefined) return 0;

  const restored = restorePlayerStateFields(data.fields);
  if (["empty", "demo", "user"].includes(data.profileMode)) setProfileMode(data.profileMode);
  const confirmed = preferences.advisorHealingConfirmed;
  advisorConfirmedHealFields = new Set(Array.isArray(confirmed) ?
    confirmed.filter(id => ADVISOR_HEAL_FIELDS.includes(id)) :
    ADVISOR_HEAL_FIELDS.filter(id => data.profileMode !== "demo" && data.fields[id]?.value &&
      data.fields[id].value !== document.getElementById(id)?.defaultValue));
  const legacyLanguage = data.fields.langSelect;
  const language = data.language || (legacyLanguage?.type === "select" ? legacyLanguage.value : "");
  if (SUPPORTED_LANGUAGES.includes(language)) currentLang = language;
  const restoreSupplemental = options.restoreSupplemental || data.version === 2;
  const ratesRestored = restoreSupplemental ? restoreEventRatePreferences(preferences) : false;
  if (restoreSupplemental && data.version === 3 && preferences.eventRates &&
      typeof preferences.eventRates === "object" && !Array.isArray(preferences.eventRates)) {
    EVENT_RATE_MODES.forEach(mode => {
      if (preferences.eventRates[mode] === undefined) localStorage.removeItem("doa_event_rates_" + mode);
    });
  }
  if (restoreSupplemental && EVENT_RATE_MODES.includes(preferences.eventMode)) {
    localStorage.setItem("doa_event_mode", preferences.eventMode);
    const mode = document.getElementById("kMode");
    if (mode) mode.value = preferences.eventMode;
  }
  if ((restoreSupplemental || !localStorage.getItem(KVK_CHECKLIST_KEY)) &&
      Array.isArray(preferences.kvkChecklist)) {
    const checklist = [...new Set(preferences.kvkChecklist.filter(value => KVK_CHECKLIST_VALUES.has(value)))];
    localStorage.setItem(KVK_CHECKLIST_KEY, JSON.stringify(checklist));
    const checkboxes = [...document.querySelectorAll("#miniAndrzej [data-kvk-check]")];
    checkboxes.forEach(input => { input.checked = checklist.includes(input.dataset.kvkCheck); });
    updateKvkChecklistProgress(checklist.length, checkboxes.length);
  }
  if ((restoreSupplemental || !localStorage.getItem(PLAYER_EVENT_WINDOW_KEY)) &&
      preferences.advisorEventWindow !== undefined) {
    if (eventWindow) localStorage.setItem(PLAYER_EVENT_WINDOW_KEY, JSON.stringify(eventWindow));
    else localStorage.removeItem(PLAYER_EVENT_WINDOW_KEY);
  }
  if (history && (options.restoreSupplemental || !localStorage.getItem(PLAYER_DIAGNOSIS_HISTORY_KEY))) {
    localStorage.setItem(PLAYER_DIAGNOSIS_HISTORY_KEY, JSON.stringify(history));
  }
  const mode = document.getElementById("kMode");
  if (mode && EVENT_RATE_MODES.includes(mode.value)) {
    if (restoreSupplemental && (data.version !== 3 || !EVENT_RATE_MODES.includes(preferences.eventMode))) {
      localStorage.setItem("doa_event_mode", mode.value);
    }
    if ((ratesRestored || EVENT_RATE_MODES.includes(preferences.eventMode)) &&
        typeof loadKvkRates === "function") loadKvkRates();
  }
  if ((history && (options.restoreSupplemental || !localStorage.getItem(PLAYER_DIAGNOSIS_HISTORY_KEY))) ||
      preferences.advisorEventWindow !== undefined) window.refreshAdvisorPro?.();
  return restored;
}

function applyPlayerState(data, options = {}) {
  return validatePlayerState(data, options);
}

function restorePlayerState() {
  const stored = localStorage.getItem(PLAYER_STATE_KEY);
  if (!stored) return false;
  if (stored.length > PLAYER_STATE_MAX_BYTES) {
    console.error("Saved player state exceeds the supported size limit.");
    return false;
  }
  try {
    const state = JSON.parse(stored);
    if (applyPlayerState(state) === 0) {
      console.warn("Saved player state has no supported fields.");
      return false;
    }
    return true;
  } catch (error) {
    console.error("Could not restore player state:", error);
    return false;
  }
}

function exportPlayerState() {
  const now = Date.now();
  if (now - lastPlayerStateExportAt < 500) return;
  lastPlayerStateExportAt = now;
  const contents = JSON.stringify(capturePlayerState(), null, 2);
  const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
  const download = document.createElement("a");
  download.href = url;
  download.download = "doa-nexus-player-state.json";
  document.body.appendChild(download);
  download.click();
  download.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setPlayerStateStatus("stateExported");
}

async function importPlayerState(files) {
  const input = document.getElementById("playerStateImportInput");
  try {
    if (!files || files.length !== 1 || files[0].size > PLAYER_STATE_MAX_BYTES) {
      throw new Error("Unsupported player state file.");
    }
    await importPlayerStateData(JSON.parse(await files[0].text()));
  } catch (error) {
    console.error("Could not import player state:", error);
    setPlayerStateStatus("stateImportError");
  } finally {
    if (input) input.value = "";
  }
}

async function importPlayerStateData(state) {
  if (!state || ![2, 3].includes(state.version)) throw new Error("Unsupported player state version.");
  if (applyPlayerState(state, { restoreSupplemental: true }) === 0) throw new Error("Player state contains no supported fields.");
  await setLang(currentLang);
  if (!savePlayerState(true)) throw new Error("Could not persist imported player state.");
  setPlayerStateStatus("stateImported");
}

async function copyPlayerTransferCode() {
  try {
    const bytes = new TextEncoder().encode(JSON.stringify(capturePlayerState()));
    if (bytes.length > PLAYER_STATE_MAX_BYTES) throw new Error("Player state too large.");
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
    const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
    let binary = "";
    for (let i = 0; i < compressed.length; i += 8192) {
      binary += String.fromCharCode(...compressed.subarray(i, i + 8192));
    }
    await navigator.clipboard.writeText("DN1:" + btoa(binary));
    setPlayerStateStatus("transferCopied");
  } catch (error) {
    console.error("Could not copy transfer code:", error);
    setPlayerStateStatus("transferError");
  }
}

async function importPlayerTransferCode() {
  try {
    const input = document.getElementById("playerTransferCode");
    const code = input.value.trim();
    if (!/^DN1:[A-Za-z0-9+/]+={0,2}$/.test(code) || code.length > 1400000) throw new Error("Invalid transfer code.");
    const binary = atob(code.slice(4));
    const compressed = Uint8Array.from(binary, char => char.charCodeAt(0));
    const reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
    const chunks = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > PLAYER_STATE_MAX_BYTES) {
        await reader.cancel();
        throw new Error("Player state too large.");
      }
      chunks.push(value);
    }
    const contents = await new Blob(chunks).text();
    await importPlayerStateData(JSON.parse(contents));
    input.value = "";
  } catch (error) {
    setPlayerStateStatus("stateImportError");
  }
}

function requestResetPlayerState() {
  const dialog = document.getElementById("resetDialog");
  if (dialog && typeof dialog.showModal === "function") dialog.showModal();
}

function confirmResetPlayerState() {
  const dialog = document.getElementById("resetDialog");
  if (dialog && dialog.open) dialog.close();
  resetPlayerState();
}

function resetPlayerState() {
  clearTimeout(playerStateSaveTimer);
  window.clearCommanderCard?.();
  window.clearCalculatorScenarios?.();
  window.clearCalculatorLibrary?.();
  window.resetV15Tools?.();
  advisorConfirmedHealFields.clear();
  const language = document.getElementById("langSelect");
  const languageBeforeReset = language ? language.value : currentLang;
  localStorage.removeItem(PLAYER_STATE_KEY);
  localStorage.removeItem("doa_tactical_snapshot_v16a");
  localStorage.removeItem("doa_tactical_snapshot_previous_v19");
  localStorage.removeItem("doa_tactical_goal_v16a");
  localStorage.removeItem("doa_scanner_snapshot_v29");
  window.resetTacticalScanner?.();
  localStorage.removeItem("titan_playstyle_v1");
  window.UnifiedAdvisor?.resetPlaystyle();
  localStorage.removeItem("doa_player_profile_v7");
  EVENT_RATE_MODES.forEach(mode => localStorage.removeItem("doa_event_rates_" + mode));
  localStorage.removeItem("doa_event_mode");
  getPlayerStateControls().forEach(control => {
    if (control.tagName === "SELECT") {
      Array.from(control.options).forEach(option => { option.selected = option.defaultSelected; });
      if (!control.multiple && control.selectedIndex < 0 && control.options.length) control.selectedIndex = 0;
    } else if (control.type === "checkbox" || control.type === "radio") {
      control.checked = control.defaultChecked;
    } else {
      control.value = control.defaultValue;
    }
  });
  if (language && SUPPORTED_LANGUAGES.includes(languageBeforeReset)) language.value = languageBeforeReset;
  PROFILE_SOURCE_IDS.forEach(id => {
    const control = document.getElementById(id);
    if (!control) return;
    if (control instanceof HTMLSelectElement) control.value = "";
    else control.value = "";
  });
  if (typeof loadKvkRates === "function") loadKvkRates();
  EVENT_RATE_MODES.forEach(mode => localStorage.removeItem("doa_event_rates_" + mode));
  localStorage.removeItem("doa_event_mode");
  sharedProfileLoaded = false;
  setProfileMode("empty");
  document.getElementById("manualProfileEditor")?.classList.add("hidden");
  const dashboard = document.getElementById("auditDashboard");
  if (dashboard) dashboard.classList.add("hidden");
  window.clearAdvisorEventWindow?.();
  window.clearAdvisorHistory?.();
  refreshLocalizedOutputs();
  setPlayerStateStatus("stateResetDone");
}

function saveProfileManual() {
  savePlayerState(true);
}

function applySharedProfileFields(fields) {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) return 0;
  let applied = 0;
  PERSIST_IDS.forEach(id => {
    if (!Object.prototype.hasOwnProperty.call(fields, id)) return;
    const el = document.getElementById(id);
    const value = fields[id];
    if (!el || (typeof value !== "string" && typeof value !== "number")) return;
    const stringValue = String(value);
    if (stringValue.length > 512) return;
    if (el.tagName === "SELECT") {
      if (!Array.from(el.options).some(option => option.value === stringValue)) return;
    } else if (el.type === "number") {
      const numberValue = Number(stringValue);
      if (!Number.isFinite(numberValue)) return;
      const min = el.min === "" ? -Infinity : Number(el.min);
      const max = el.max === "" ? Infinity : Number(el.max);
      if (numberValue < min || numberValue > max) return;
    }
    el.value = stringValue;
    applied++;
  });
  if (applied > 0) {
    document.getElementById("manualProfileEditor")?.classList.remove("hidden");
    setProfileMode("user");
  }
  return applied;
}

function clearSharedProfileHash() {
  history.replaceState(history.state, "", window.location.pathname + window.location.search);
}

function loadSharedProfileFromHash() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const encoded = params.get("profile");
  if (!params.has("profile")) return;
  const status = document.getElementById("sharedProfileStatus");
  try {
    if (encoded.length > 16000 || !/^[A-Za-z0-9_-]+$/.test(encoded)) throw new Error("Invalid profile encoding");
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    if (!payload || payload.version !== 1) throw new Error("Unsupported profile version");
    const count = applySharedProfileFields(payload.fields);
    if (count === 0) throw new Error("No valid profile fields");
    sharedProfileLoaded = true;
    status.textContent = t("profileLoaded");
    status.classList.remove("hidden");
  } catch (error) {
    console.warn("Could not load the shared player profile:", error);
    status.textContent = t("profileShareInvalid");
    status.classList.remove("hidden");
  } finally {
    clearSharedProfileHash();
  }
}

async function sharePlayerProfile() {
  saveProfileManual();
  const fields = {};
  PERSIST_IDS.forEach(id => {
    const el = document.getElementById(id);
    if (el) fields[id] = el.value;
  });
  const bytes = new TextEncoder().encode(JSON.stringify({ version: 1, fields }));
  const base64 = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
  const encoded = base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  const result = document.getElementById("profileShareResult");
  const input = document.getElementById("profileShareUrl");
  const status = document.getElementById("profileShareStatus");
  result.classList.remove("hidden");
  status.classList.remove("hidden", "danger");
  if (encoded.length > 16000) {
    input.value = "";
    status.textContent = t("profileShareInvalid");
    status.classList.add("danger");
    return;
  }
  const url = new URL(window.location.href);
  url.hash = "profile=" + encoded;
  input.value = url.href;
  try {
    await navigator.clipboard.writeText(url.href);
    status.textContent = t("profileShareCopied");
  } catch (error) {
    status.textContent = t("profileShareCopyFailed");
    status.classList.add("danger");
  }
}

async function loadRemoteConfig() {
  try {
    const response = await fetch("./data.json?t=" + Date.now(), { cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    if (!data || typeof data !== "object" || Array.isArray(data) ||
        !Array.isArray(data.codes) ||
        typeof data.schedule !== "string" || typeof data.rules !== "string") {
      throw new Error(t("configInvalidFormat"));
    }
    appConfig = { ...DEFAULT_CONFIG, ...data };
    return true;
  } catch (error) {
    const status = document.getElementById("configLoadStatus");
    const errorMessage = error && error.message ? error.message : "unknown";
    if (status) {
      status.textContent = tf("configLoadError", { error: errorMessage });
      status.classList.remove("hidden");
    }
    console.error(t("configLoadConsoleError"), error);
    return false;
  }
}

function applyConfigToUI() {
  document.getElementById("schedDisplay").textContent = appConfig.schedule;
  document.getElementById("rulesDisplay").textContent = appConfig.rules;
  renderCodes();
}

function renderCodes() {
  const box = document.getElementById("announcementCodesDisplay");
  if (!box) return;
  box.replaceChildren();
  const codes = (Array.isArray(appConfig.codes) ? appConfig.codes : [])
    .map(code => typeof code === "string" ? code.trim() : "").filter(Boolean);
  const count = document.getElementById("giftCodesCount");
  if (count) count.textContent = `(${codes.length})`;
  codes.forEach(clean => {
    const item = document.createElement("div");
    item.className = "gift-code-item";
    const label = document.createElement("span");
    label.textContent = clean;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn-sm";
    button.textContent = t("copyBtn");
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(clean);
        button.textContent = t("copied");
        window.setTimeout(() => { button.textContent = t("copyBtn"); }, 1500);
      } catch (error) {
        console.error("Could not copy gift code:", error);
        showToast(t("clipboardCopyError"), "error");
      }
    });
    item.append(label, button);
    box.appendChild(item);
  });
}

function runSafeInitStep(stepName, step) {
  try {
    step();
  } catch (error) {
    console.warn("App init step failed: " + stepName, error);
  }
}

async function bootstrapApp() {
  window.__appReady = false;
  document.documentElement.classList.add("i18n-loading");
  await setLang(currentLang);
  await loadRemoteConfig();
  await showApp();
  window.__appReady = true;
  document.getElementById("quickSearchOpen").disabled = false;
}

function registerOfflineApp() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js").catch(error => {
    console.warn("Offline app support could not be registered:", error);
  });
}

window.getCurrentLangPack = getCurrentLangPack;
registerOfflineApp();
bootstrapReady = bootstrapApp().catch(error => {
  console.error("App bootstrap failed:", error);
  window.__appReady = false;
  document.documentElement.classList.remove("i18n-loading");
  return false;
});
