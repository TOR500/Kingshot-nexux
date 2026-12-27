const ASSET_VERSION = "6";
const localeCache = new Map();
let activeLangPack = {};
let configReady = Promise.resolve(false);
let partialsReady = Promise.resolve(false);
const LOGIN_INIT_TIMEOUT_MS = 3000;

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

async function loadPartials() {
  const mounts = Array.from(document.querySelectorAll("[data-partial]"));
  await Promise.all(mounts.map(async mount => {
    const partialPath = mount.getAttribute("data-partial");
    if (!partialPath) return;
    const response = await fetch(partialPath + "?v=" + ASSET_VERSION, { cache: "no-store" });
    if (!response.ok) throw new Error("Cannot load partial: " + partialPath);
    mount.innerHTML = await response.text();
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
let currentRole = null;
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
  const {
    memberPass: _legacyMemberPass,
    adminPasses: _legacyAdminPasses,
    adminPassHashes: _legacyAdminPassHashes,
    ...rest
  } = config;
  const hashes = config.rolePassHashes && typeof config.rolePassHashes === "object"
    ? config.rolePassHashes
    : {};
  const normalizeHash = value => {
    const hash = typeof value === "string" ? value.trim().toLowerCase() : "";
    return /^[a-f0-9]{64}$/.test(hash) ? hash : "";
  };
  return {
    ...rest,
    rolePassHashes: {
      admin: normalizeHash(hashes.admin),
      r4: normalizeHash(hashes.r4),
      member: normalizeHash(hashes.member)
    }
  };
}

function getRoleForHash(hash, rolePassHashes) {
  if (rolePassHashes.admin && hash === rolePassHashes.admin) return "admin";
  if (rolePassHashes.r4 && hash === rolePassHashes.r4) return "r4";
  if (rolePassHashes.member && hash === rolePassHashes.member) return "member";
  return null;
}

function hasAdminAccess() {
  return currentRole === "admin" || currentRole === "r4";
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
  const role = getRoleForHash(enteredHash, appConfig.rolePassHashes || {});
  if (!role) {
    currentRole = null;
    err.classList.remove("hidden");
    return;
  }
  currentRole = role;
  err.classList.add("hidden");
  showApp();
}

function logout() {
  currentRole = null;
  document.getElementById("passInput").value = "";
  document.getElementById("appScreen").classList.add("hidden");
  document.getElementById("logoutBtn").classList.add("hidden");
  document.getElementById("saveProfileBtn").classList.add("hidden");
  document.getElementById("loginScreen").classList.remove("hidden");
}

function showApp() {
  document.getElementById("loginScreen").classList.add("hidden");
  document.getElementById("appScreen").classList.remove("hidden");
  document.getElementById("logoutBtn").classList.remove("hidden");
  document.getElementById("saveProfileBtn").classList.remove("hidden");
  if (hasAdminAccess()) {
    document.getElementById("adminTabBtn").classList.remove("hidden");
    document.getElementById("adminMobileNavBtn").classList.remove("hidden");
    document.querySelector(".mobile-nav").classList.add("has-admin");
    loadAdminFields();
  } else {
    document.getElementById("adminTabBtn").classList.add("hidden");
    document.getElementById("adminMobileNavBtn").classList.add("hidden");
    document.querySelector(".mobile-nav").classList.remove("has-admin");
  }
  if (!sharedProfileLoaded) loadSavedProfile();
  applyConfigToUI();
  setLang(currentLang);
}

function openTab(tabId, btn) {
  document.querySelectorAll(".sec").forEach(s => s.classList.add("hidden"));
  document.querySelectorAll(".tab, .mobile-nav-btn").forEach(button => {
    button.classList.toggle("active", button.dataset.section === tabId);
  });
  document.getElementById("tab-" + tabId).classList.remove("hidden");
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

/* ==========================================================================
   CODES & GITHUB-BACKED ADMIN PANEL
   ========================================================================== */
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

function loadAdminFields() {
  document.getElementById("admBanner").value = appConfig.banner;
  document.getElementById("admSched").value = appConfig.schedule;
  document.getElementById("admRules").value = appConfig.rules;
  document.getElementById("admCodes").value = appConfig.codes.join(", ");
  document.getElementById("githubToken").value = localStorage.getItem("doa_github_token") || "";
  document.getElementById("discordWebhookUrl").value = localStorage.getItem("doa_discord_webhook") || "";
}

function readAdminFields() {
  return {
    banner: document.getElementById("admBanner").value.trim(),
    schedule: document.getElementById("admSched").value.trim(),
    rules: document.getElementById("admRules").value.trim(),
    codes: document.getElementById("admCodes").value.split(",").map(s => s.trim()).filter(Boolean)
  };
}

function saveAdminLocal() {
  appConfig = { ...appConfig, ...readAdminFields() };
  applyConfigToUI();
  const msg = document.getElementById("adminMsg");
  msg.classList.remove("hidden");
  msg.textContent = t("previewSaved");
}

function isValidDiscordWebhook(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      ["discord.com", "discordapp.com"].includes(url.hostname) &&
      !url.username && !url.password && !url.port &&
      /^\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+\/?$/.test(url.pathname) &&
      !url.search && !url.hash;
  } catch (error) {
    return false;
  }
}

function saveDiscordWebhook() {
  const message = document.getElementById("adminMsg");
  message.classList.remove("hidden", "danger");
  if (!hasAdminAccess()) {
    message.textContent = t("adminOnly");
    message.classList.add("danger");
    return;
  }
  const value = document.getElementById("discordWebhookUrl").value.trim();
  if (!isValidDiscordWebhook(value)) {
    message.textContent = t("webhookInvalid");
    message.classList.add("danger");
    return;
  }
  if (persistDiscordWebhook(value, message)) message.textContent = t("webhookSaved");
}

function limitDiscordText(value, maxLength) {
  const text = String(value || "").trim();
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 1) + "…";
}

function persistDiscordWebhook(value, message) {
  try {
    localStorage.setItem("doa_discord_webhook", value);
    return true;
  } catch (error) {
    message.textContent = t("webhookSaveFailed");
    message.classList.add("danger");
    console.error("Could not store the Discord webhook URL:", error);
    return false;
  }
}

function createDiscordAnnouncementEmbed(config) {
  return {
    title: limitDiscordText(t("discordEmbedTitle"), 256),
    description: limitDiscordText(config.banner || "—", 2048),
    color: 0xf59e0b,
    fields: [
      { name: limitDiscordText(t("discordCodesField"), 128), value: limitDiscordText(config.codes.join("\n") || t("discordNoCodes"), 900), inline: false },
      { name: limitDiscordText(t("discordScheduleField"), 128), value: limitDiscordText(config.schedule || "—", 900), inline: false },
      { name: limitDiscordText(t("discordRulesField"), 128), value: limitDiscordText(config.rules || "—", 900), inline: false }
    ],
    timestamp: new Date().toISOString()
  };
}

async function sendDiscordAnnouncement() {
  const message = document.getElementById("adminMsg");
  const button = document.getElementById("sendDiscordBtn");
  message.classList.remove("hidden", "danger");
  if (!hasAdminAccess()) {
    message.textContent = t("adminOnly");
    message.classList.add("danger");
    return;
  }
  const webhook = document.getElementById("discordWebhookUrl").value.trim();
  if (!isValidDiscordWebhook(webhook)) {
    message.textContent = webhook ? t("webhookInvalid") : t("discordWebhookMissing");
    message.classList.add("danger");
    return;
  }
  if (!persistDiscordWebhook(webhook, message)) return;
  const embed = createDiscordAnnouncementEmbed(readAdminFields());
  button.disabled = true;
  try {
    const response = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      referrerPolicy: "no-referrer",
      body: JSON.stringify({ embeds: [embed] })
    });
    if (!response.ok) throw new Error("Discord HTTP " + response.status);
    message.textContent = t("discordSendSuccess");
  } catch (error) {
    message.textContent = t("discordSendFailed");
    message.classList.add("danger");
    console.error("Discord webhook delivery failed:", error.message);
  } finally {
    button.disabled = false;
  }
}

async function saveAdminToGitHub() {
  const msg = document.getElementById("adminMsg");
  msg.classList.remove("hidden");
  try {
    if (!hasAdminAccess()) throw new Error(t("adminOnly"));
    const token = document.getElementById("githubToken").value.trim();
    if (!token) throw new Error(t("githubTokenMissing"));

    localStorage.setItem("doa_github_token", token);
    const apiUrl = "https://api.github.com/repos/TOR500/Kingshot-nexux/contents/data.json";
    const headers = {
      "Accept": "application/vnd.github+json",
      "Authorization": "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28"
    };
    const currentResponse = await fetch(apiUrl + "?ref=main", { headers });
    const current = await currentResponse.json();
    if (!currentResponse.ok) {
      throw new Error(current.message || tf("githubFetchFailed", { status: currentResponse.status }));
    }

    const config = readAdminFields();
    const bytes = new TextEncoder().encode(JSON.stringify(config, null, 2) + "\n");
    const content = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
    const updateResponse = await fetch(apiUrl, {
      method: "PUT",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "Update alliance announcements and rules",
        content,
        sha: current.sha,
        branch: "main"
      })
    });
    const result = await updateResponse.json();
    if (!updateResponse.ok) {
      throw new Error(result.message || tf("githubFileSaveFailed", { status: updateResponse.status }));
    }

    appConfig = { ...appConfig, ...config };
    applyConfigToUI();
    msg.textContent = t("githubSaved");
  } catch (error) {
    msg.textContent = tf("githubSaveError", { error: error.message });
    console.error(t("githubSaveConsoleError"), error);
  }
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
  partialsReady = loadPartials();
  await partialsReady;
  configReady = loadRemoteConfig();
  await setLang(currentLang);
  runSafeInitStep("initializeTacticalTools", () => initializeTacticalTools());
  runSafeInitStep("loadSharedProfileFromHash", () => loadSharedProfileFromHash());
  runSafeInitStep("compareHeroes", () => compareHeroes());
  const configLoaded = await configReady;
  window.__appReady = Boolean(configLoaded);
}

window.getCurrentLangPack = getCurrentLangPack;
bootstrapReady = bootstrapApp().catch(error => {
  console.error("App bootstrap failed:", error);
  window.__appReady = false;
  document.documentElement.classList.remove("i18n-loading");
  return false;
});
