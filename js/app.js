const ASSET_VERSION = "9";
const localeCache = new Map();
let activeLangPack = {};
let configReady = Promise.resolve(false);
let partialsReady = Promise.resolve(false);
const LOGIN_INIT_TIMEOUT_MS = 3000;
const MEMBER_SESSION_KEY = "doa_member_authenticated";
const PROTECTED_MODULES = [
  "js/ocr.js",
  "js/battle.js",
  "js/calc-configs.js",
  "js/calc-engine.js",
  "js/calculators.js"
];
let protectedModulesPromise = null;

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
  const browser = (navigator.languages && navigator.languages[0]) || navigator.language || "en";
  const base = browser.toLowerCase().split("-")[0];
  return SUPPORTED_LANGUAGES.includes(base) ? base : "en";
}
let currentLang = detectInitialLanguage();
let appConfig = DEFAULT_CONFIG;
let currentKvkDay = 1;
let sharedProfileLoaded = false;
let bootstrapReady = Promise.resolve();
const loginEncoder = new TextEncoder();

async function sha256Hex(value) {
  const data = loginEncoder.encode(String(value || ""));
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, "0")).join("");
}

async function normalizeAuthConfig(rawConfig) {
  const config = rawConfig && typeof rawConfig === "object" ? { ...rawConfig } : {};
  const normalizeHash = value => {
    const hash = typeof value === "string" ? value.trim().toLowerCase() : "";
    return /^[a-f0-9]{64}$/.test(hash) ? hash : "";
  };
  return {
    ...config,
    memberPassHash: normalizeHash(config.memberPassHash)
  };
}

function isMemberAuthenticated() {
  return Boolean(appConfig.memberPassHash) &&
    sessionStorage.getItem(MEMBER_SESSION_KEY) === appConfig.memberPassHash;
}

async function loadProtectedModules() {
  if (protectedModulesPromise) return protectedModulesPromise;
  protectedModulesPromise = (async () => {
    for (const modulePath of PROTECTED_MODULES) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = modulePath + "?v=" + ASSET_VERSION;
        script.onload = resolve;
        script.onerror = () => reject(new Error("Cannot load protected module: " + modulePath));
        document.body.appendChild(script);
      });
    }
  })();
  try {
    await protectedModulesPromise;
  } catch (error) {
    protectedModulesPromise = null;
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
  if (typeof renderCodes === "function") renderCodes();
  if (typeof calcBear === "function") calcBear();
  if (typeof calcMarch === "function") calcMarch();
  if (typeof showKvkDay === "function") showKvkDay(currentKvkDay);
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
  if (typeof calcBag === "function" && bagOut && !bagOut.classList.contains("hidden")) calcBag();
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
    document.documentElement.lang = currentLang;
    const direction = currentLang === "ar" ? "rtl" : "ltr";
    document.documentElement.dir = direction;
    document.body.dir = direction;
    const sel = document.getElementById("langSelect");
    if (sel) sel.value = currentLang;

    document.querySelectorAll("[data-i18n]").forEach(el => {
      const key = el.getAttribute("data-i18n");
      const translated = t(key);
      if (translated !== key) el.textContent = translated;
    });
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

    refreshLocalizedOutputs();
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

function togglePass() {
  const inp = document.getElementById("passInput");
  inp.type = (inp.type === "password") ? "text" : "password";
}

function waitWithTimeout(promise, timeoutMs) {
  return Promise.race([
    Promise.resolve(promise).catch(() => false),
    new Promise(resolve => setTimeout(resolve, timeoutMs))
  ]);
}

async function waitForLoginReadiness() {
  await Promise.resolve(partialsReady).catch(() => false);
  if (window.__appReady !== true) {
    await waitWithTimeout(configReady, LOGIN_INIT_TIMEOUT_MS);
  }
}

async function doLogin() {
  await waitForLoginReadiness();
  const passInput = document.getElementById("passInput");
  const err = document.getElementById("loginErr");
  if (!passInput || !err) return;
  const val = passInput.value.trim();
  if (!val || typeof crypto === "undefined" || !crypto.subtle) {
    err.classList.remove("hidden");
    return;
  }
  const enteredHash = await sha256Hex(val);
  if (!appConfig.memberPassHash || enteredHash !== appConfig.memberPassHash) {
    err.classList.remove("hidden");
    return;
  }
  try {
    sessionStorage.setItem(MEMBER_SESSION_KEY, enteredHash);
    if (!isMemberAuthenticated()) throw new Error("Member session validation failed");
    err.classList.add("hidden");
    await showApp();
  } catch (error) {
    sessionStorage.removeItem(MEMBER_SESSION_KEY);
    const appScreen = document.getElementById("appScreen");
    appScreen.replaceChildren();
    delete appScreen.dataset.protectedLoaded;
    appScreen.classList.add("hidden");
    const status = document.getElementById("configLoadStatus");
    if (status) {
      status.textContent = tf("configLoadError", { error: error.message || "unknown" });
      status.classList.remove("hidden");
    }
    console.error("Could not initialize the member application:", error);
  }
}

// Blokada sesji po 30 minutach bezczynności (czyści tylko sessionStorage, nie ustawienia gracza)
const INACTIVITY_LIMIT_MS = 30 * 60 * 1000;
let inactivityTimer = null;
function resetInactivityTimer() {
  clearTimeout(inactivityTimer);
  inactivityTimer = setTimeout(lockSession, INACTIVITY_LIMIT_MS);
}
["pointerdown", "keydown", "input", "touchstart", "scroll"].forEach(name => {
  window.addEventListener(name, () => {
    if (sessionStorage.getItem(MEMBER_SESSION_KEY)) resetInactivityTimer();
  }, { capture: true, passive: true });
});

function lockSession() {
  if (!sessionStorage.getItem(MEMBER_SESSION_KEY)) return;
  logout();
}

function logout() {
  saveFullPlayerState();
  sessionStorage.removeItem(MEMBER_SESSION_KEY);
  const appScreen = document.getElementById("appScreen");
  appScreen.replaceChildren();
  delete appScreen.dataset.protectedLoaded;
  document.getElementById("passInput").value = "";
  appScreen.classList.add("hidden");
  document.getElementById("logoutBtn").classList.add("hidden");
  document.getElementById("saveProfileBtn").classList.add("hidden");
  document.getElementById("stateTools").classList.add("hidden");
  document.getElementById("loginScreen").classList.remove("hidden");
}

async function showApp() {
  if (!isMemberAuthenticated()) throw new Error("Member authentication required");
  const appScreen = document.getElementById("appScreen");
  if (appScreen.dataset.protectedLoaded !== "true") {
    await loadProtectedModules();
    await loadPartialInto(appScreen, "partials/app-screen.html");
    await loadPartials("#appScreen [data-partial]");
    appScreen.dataset.protectedLoaded = "true";
    runSafeInitStep("initializeTacticalTools", () => initializeTacticalTools());
    runSafeInitStep("loadSharedProfileFromHash", () => loadSharedProfileFromHash());
    runSafeInitStep("compareHeroes", () => compareHeroes());
  }
  if (!isMemberAuthenticated()) {
    appScreen.replaceChildren();
    delete appScreen.dataset.protectedLoaded;
    throw new Error("Member authentication expired");
  }
  if (!sharedProfileLoaded) loadSavedProfile();
  restorePlayerState();
  applyConfigToUI();
  await setLang(currentLang);
  document.getElementById("loginScreen").classList.add("hidden");
  appScreen.classList.remove("hidden");
  document.getElementById("logoutBtn").classList.remove("hidden");
  document.getElementById("saveProfileBtn").classList.remove("hidden");
  document.getElementById("stateTools").classList.remove("hidden");
  resetInactivityTimer();
  openTab("audit");
}

function openTab(tabId, btn) {
  document.querySelectorAll(".sec").forEach(section => {
    section.classList.toggle("hidden", section.dataset.tab !== tabId);
  });
  document.querySelectorAll(".tab, .mobile-nav-btn").forEach(button => {
    button.classList.toggle("active", button.dataset.section === tabId);
  });
  if (tabId === "audit" && typeof runFullAudit === "function") runFullAudit();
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
}
const PERSIST_IDS = [
  "audNick","audPower","audVip","audTier",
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

function saveProfileManual(silent) {
  const data = {};
  PERSIST_IDS.forEach(id => {
    const el = document.getElementById(id);
    if (el) data[id] = el.value;
  });
  localStorage.setItem("doa_player_profile_v7", JSON.stringify(data));
  if (!silent) {
    const btn = document.getElementById("saveProfileBtn");
    const orig = btn.textContent;
    btn.textContent = t("profileSaved");
    setTimeout(() => { btn.textContent = orig; }, 1500);
  }
}

function loadSavedProfile() {
  const raw = localStorage.getItem("doa_player_profile_v7");
  if (!raw) return;
  try {
    const data = JSON.parse(raw);
    for (const [id, val] of Object.entries(data)) {
      const el = document.getElementById(id);
      if (el) el.value = val;
    }
  } catch (e) {}
}

const PLAYER_STATE_KEY = "doa_nexus_player_state_v2";
let playerStateTimer = null;
let playerStateRestoring = false;

function isStateField(el) {
  return el.id && el.closest("#appScreen") && !el.readOnly && !el.disabled &&
    !["file", "password", "button", "submit"].includes(el.type);
}

function collectPlayerState() {
  const fields = {};
  document.querySelectorAll("#appScreen input, #appScreen select, #appScreen textarea").forEach(el => {
    if (!isStateField(el)) return;
    fields[el.id] = el.type === "checkbox" || el.type === "radio" ? el.checked : el.value;
  });
  return { v: 2, lang: currentLang, fields };
}

function saveFullPlayerState() {
  clearTimeout(playerStateTimer);
  const appScreen = document.getElementById("appScreen");
  if (playerStateRestoring || !appScreen || appScreen.dataset.protectedLoaded !== "true") return;
  try {
    localStorage.setItem(PLAYER_STATE_KEY, JSON.stringify(collectPlayerState()));
  } catch (e) {}
}

function schedulePlayerStateSave(event) {
  if (!event.target.closest || !event.target.closest("#appScreen")) return;
  clearTimeout(playerStateTimer);
  playerStateTimer = setTimeout(saveFullPlayerState, 250);
}

function applyPlayerState(state) {
  if (!state || typeof state !== "object" || !state.fields || typeof state.fields !== "object") return false;
  playerStateRestoring = true;
  try {
    Object.entries(state.fields).forEach(([id, value]) => {
      const el = document.getElementById(id);
      if (!el || !isStateField(el)) return;
      if (el.type === "checkbox" || el.type === "radio") {
        el.checked = value === true;
      } else if (typeof value === "string" && value.length <= 4096) {
        if (el.tagName === "SELECT" && !Array.from(el.options).some(o => o.value === value)) return;
        el.value = value;
      }
    });
    if (SUPPORTED_LANGUAGES.includes(state.lang)) currentLang = state.lang;
  } finally {
    playerStateRestoring = false;
  }
  return true;
}

function restorePlayerState() {
  try {
    applyPlayerState(JSON.parse(localStorage.getItem(PLAYER_STATE_KEY) || "null"));
  } catch (e) {}
}

async function copyPlayerState() {
  saveFullPlayerState();
  const text = localStorage.getItem(PLAYER_STATE_KEY) || JSON.stringify(collectPlayerState());
  try {
    await navigator.clipboard.writeText(text);
    window.alert(t("stateCopied"));
  } catch (e) {
    window.prompt(t("stateCopyPrompt"), text);
  }
}

async function pastePlayerState() {
  const raw = window.prompt(t("statePastePrompt"), "");
  if (!raw) return;
  let state = null;
  try { state = JSON.parse(raw); } catch (e) {}
  if (!applyPlayerState(state)) return window.alert(t("statePasteInvalid"));
  saveFullPlayerState();
  await setLang(currentLang);
  document.querySelectorAll("#appScreen input, #appScreen select").forEach(el => {
    if (isStateField(el)) el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  window.alert(t("statePasted"));
}

function resetPlayerState() {
  if (!window.confirm(t("stateResetConfirm"))) return;
  clearTimeout(playerStateTimer);
  localStorage.removeItem(PLAYER_STATE_KEY);
  localStorage.removeItem("doa_player_profile_v7");
  window.location.reload();
}

document.addEventListener("input", schedulePlayerStateSave, true);
document.addEventListener("change", schedulePlayerStateSave, true);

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
  saveProfileManual(true);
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
        !Array.isArray(data.codes) || typeof data.banner !== "string" ||
        typeof data.schedule !== "string" || typeof data.rules !== "string") {
      throw new Error(t("configInvalidFormat"));
    }
    appConfig = await normalizeAuthConfig({ ...DEFAULT_CONFIG, ...data });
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
  document.getElementById("bannerDisplay").textContent = appConfig.banner;
  document.getElementById("schedDisplay").textContent = appConfig.schedule;
  document.getElementById("rulesDisplay").textContent = appConfig.rules;
  renderCodes();
}

function renderCodes() {
  const box = document.getElementById("codesDisplay");
  if (!box) return;
  box.innerHTML = "";
  appConfig.codes.forEach(code => {
    const clean = code.trim();
    if (!clean) return;
    const div = document.createElement("div");
    div.className = "code-pill";
    const span = document.createElement("span");
    span.textContent = clean;
    const btn = document.createElement("button");
    btn.className = "btn-sm";
    btn.textContent = t("copyBtn");
    btn.addEventListener("click", () => {
      navigator.clipboard.writeText(clean);
      btn.textContent = t("copied");
      setTimeout(() => { btn.textContent = t("copyBtn"); }, 1500);
    });
    div.appendChild(span);
    div.appendChild(btn);
    box.appendChild(div);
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
  partialsReady = loadPartials("#loginMount");
  await partialsReady;
  configReady = loadRemoteConfig();
  await configReady;
  await setLang(currentLang);
  if (isMemberAuthenticated()) await showApp();
  window.__appReady = true;
}

window.getCurrentLangPack = getCurrentLangPack;
bootstrapReady = bootstrapApp().catch(error => {
  console.error("App bootstrap failed:", error);
  window.__appReady = false;
  document.documentElement.classList.remove("i18n-loading");
  return false;
});
