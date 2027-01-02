/* ==========================================================================
   MULTI-CDN OCR ENGINE v2 + CANVAS CONTRAST PREPROCESSOR (iOS & ANDROID)
   ========================================================================== */
let scanQueue = [];
let scanQueueGeneration = 0;
const scanFingerprints = new Set();
const scanPendingFingerprints = new Set();
const scanPerceptualHashes = new Set();
const scanPendingPerceptualHashes = new Set();
let pendingImageBatches = 0;
let detectedData = {};
let detectedStats = {};
let detectedHeroes = [];
let detectedConfidence = {};
let detectedHeroConfidence = {};
let detectedProvenance = {};
let detectedIsDemo = false;
let scannerHasDraft = false;
let rosterSelections = new Set();
let correctedDetectedFields = new Set();
let correctedHeroFields = new Set();
let ocrRerunRequested = false;
const SCREENSHOT_CATEGORIES = [
  ["profile", "scanMockProfile"],
  ["combat", "scanMockCombat"],
  ["heroes", "scanScreenHeroesWeapon"],
  ["chiefGear", "scanMockChiefGear"],
  ["charms", "scanMockCharms"],
  ["backpack", "scanMockBackpack"]
];
const RADAR_PILLARS = [
  { id: "heroes", label: "scanRadarPillarHeroes", total: 3,
    count: snapshot => snapshot.heroes.filter(hero => hero.name && hero.stars).length,
    fix: "scanRadarFixHeroes" },
  { id: "weapons", label: "scanRadarPillarWeapons", total: 3,
    count: snapshot => snapshot.heroes.filter(hero => hero.name && hero.weapon !== "").length,
    fix: "scanRadarFixWeapons" },
  { id: "chiefGear", label: "scanMockChiefGear", total: 6,
    count: snapshot => Array.from({ length: 6 }, (_, index) =>
      snapshot.fields[`chiefGearSlot${index + 1}`]).filter(Boolean).length,
    fix: "scanRadarFixChiefGear" },
  { id: "charms", label: "scanMockCharms", total: 18,
    count: snapshot => Object.keys(snapshot.fields).filter(key => /^ch_(?:inf|arc|cav)_\d+$/.test(key)).length,
    fix: "scanRadarFixCharms" },
  { id: "stats", label: "scanRadarPillarStats", total: 9,
    count: snapshot => ["Infantry", "Cavalry", "Archer"].reduce((total, troop) =>
      total + ["Attack", "Defense", "Health"].filter(stat =>
        Number.isFinite(snapshot.fields[`${troop}${stat}`])).length, 0),
    fix: "scanRadarFixStats" }
];
const TACTICAL_SNAPSHOT_KEY = "doa_tactical_snapshot_v16a";
const TACTICAL_PREVIOUS_SNAPSHOT_KEY = "doa_tactical_snapshot_previous_v19";
const TACTICAL_GOAL_KEY = "doa_tactical_goal_v16a";
const SCANNER_VAULT_KEY = "doa_scanner_snapshot_v29";
const SCANNER_VAULT_LIMIT = 5;
const COMBAT_STAT_LABELS = {
  InfantryAttack: "ocrStatInfantryAttack",
  InfantryDefense: "ocrStatInfantryDefense",
  InfantryHealth: "ocrStatInfantryHealth",
  InfantryLethality: "ocrStatInfantryLethality",
  CavalryAttack: "ocrStatCavalryAttack",
  CavalryDefense: "ocrStatCavalryDefense",
  CavalryHealth: "ocrStatCavalryHealth",
  CavalryLethality: "ocrStatCavalryLethality",
  ArcherAttack: "ocrStatArcherAttack",
  ArcherDefense: "ocrStatArcherDefense",
  ArcherHealth: "ocrStatArcherHealth",
  ArcherLethality: "ocrStatArcherLethality",
  AvailableMarches: "ocrStatAvailableMarches",
  HealingSpeed: "ocrStatHealingSpeed",
  TrainingSpeed: "ocrStatTrainingSpeed",
  TeamAttack: "ocrStatTeamAttack",
  TeamDefense: "ocrStatTeamDefense",
  TeamLethality: "ocrStatTeamLethality",
  TrainingCapacity: "ocrStatTrainingCapacity",
  MarchSpeed: "ocrStatMarchSpeed"
};
const OCR_LANGUAGE_BY_LOCALE = {
  en: "eng", pl: "pol", de: "deu", fr: "fra", es: "spa", pt: "por", it: "ita",
  ru: "rus", tr: "tur", ar: "ara", id: "ind", ko: "kor", ja: "jpn", zh: "chi_sim"
};
const STRING_DETECTED_KEYS = new Set([
  "audTier", "chiefGearSlot1", "chiefGearSlot2", "chiefGearSlot3",
  "chiefGearSlot4", "chiefGearSlot5", "chiefGearSlot6"
]);
const OCR_TIMEOUT_MS = 7000;
const OCR_IMAGE_TIMEOUT_MS = 30000;
const OCR_SCRIPT_URLS = [
  "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js",
  "https://unpkg.com/tesseract.js@5/dist/tesseract.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/5.1.1/tesseract.min.js"
];
const OCR_WORKER_PATHS = [
  "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/worker.min.js",
  "https://unpkg.com/tesseract.js@5/dist/worker.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/5.1.1/worker.min.js"
];
const OCR_CORE_PATHS = [
  "https://cdn.jsdelivr.net/npm/tesseract.js-core@5/tesseract-core.wasm.js",
  "https://unpkg.com/tesseract.js-core@5/tesseract-core.wasm.js"
];
const OCR_LANG_PATHS = [
  "https://cdn.jsdelivr.net/gh/naptha/tessdata@gh-pages/4.0.0_fast/",
  "https://tessdata.projectnaptha.com/4.0.0_fast/"
];
let ocrWorker = null;
let ocrWorkerLanguage = "";
let ocrWorkerGeneration = 0;
let ocrRetryBtn = null;
let isOcrRunning = false;
let preserveOcrCorrections = false;
let ocrCurrentIndex = 0;
let ocrCurrentTotal = 0;
const OCR_PHASH_SIZE = 8;
const OCR_PHASH_NEAR_DUPLICATE_DISTANCE = 2;
const OCR_FIELD_CONFIDENCE_FALLBACK = 35;
const OCR_DIAGNOSTIC_MAX_LENGTH = 96;
let latestEnemyReportContext = null;

const CHIEF_PROFILE_SLOTS = [
  { slot: 1, troop: "cav", side: "left", cx: 0.24, cy: 0.24 },
  { slot: 2, troop: "cav", side: "right", cx: 0.76, cy: 0.24 },
  { slot: 3, troop: "inf", side: "left", cx: 0.24, cy: 0.45 },
  { slot: 4, troop: "inf", side: "right", cx: 0.76, cy: 0.45 },
  { slot: 5, troop: "arc", side: "left", cx: 0.24, cy: 0.66 },
  { slot: 6, troop: "arc", side: "right", cx: 0.76, cy: 0.66 }
];

function getOcrText(key) {
  return t(key);
}

function getOcrLanguageSelection(value) {
  const selected = String(value || "eng").toLowerCase();
  if (selected === "eng") return "eng";
  const parts = selected.split("+").filter(Boolean);
  const normalized = [...new Set(["eng", ...parts.filter(part => part !== "eng")])];
  return normalized.join("+");
}

function toOcrDiagnostic(error, stageHint = "worker") {
  const message = (error && (error.message || error.code)) ? String(error.message || error.code) : String(error || "unknown");
  const normalized = message.replace(/\s+/g, " ").trim();
  let stage = stageHint;
  if (/script|cdn|network|load/i.test(normalized)) stage = "script";
  if (/worker|terminate/i.test(normalized)) stage = "worker";
  if (/wasm/i.test(normalized)) stage = "wasm";
  if (/lang|traineddata|language/i.test(normalized)) stage = "lang";
  const compact = normalized.slice(0, OCR_DIAGNOSTIC_MAX_LENGTH);
  return `${stage}:${compact || "unknown"}`;
}

function withOcrDiagnostic(baseMessage, error, stageHint) {
  return `${baseMessage} [${toOcrDiagnostic(error, stageHint)}]`;
}

function normalizeOcrDigits(value) {
  return String(value).replace(/[٠-٩۰-۹０-９]/g, digit => {
    const code = digit.codePointAt(0);
    const zero = code >= 0x06f0 && code <= 0x06f9 ? 0x06f0 :
      code >= 0xff10 && code <= 0xff19 ? 0xff10 : 0x0660;
    return String(code - zero);
  });
}

function parseOcrNumericValue(raw, suffix = "") {
  let value = normalizeOcrDigits(raw).replace(/[\s%]/g, "");
  const multiplier = { K: 1e3, M: 1e6, B: 1e9 }[suffix.toUpperCase()] || 1;
  const lastDot = value.lastIndexOf(".");
  const lastComma = value.lastIndexOf(",");
  const separator = Math.max(lastDot, lastComma);
  if (lastDot >= 0 && lastComma >= 0) {
    const fractionDigits = value.length - separator - 1;
    value = fractionDigits <= 2 ?
      value.slice(0, separator).replace(/[.,]/g, "") + "." + value.slice(separator + 1) :
      value.replace(/[.,]/g, "");
  } else if (separator >= 0) {
    const fractionDigits = value.length - separator - 1;
    value = fractionDigits > 0 && fractionDigits <= 2 ?
      value.slice(0, separator).replace(/[.,]/g, "") + "." + value.slice(separator + 1) :
      value.replace(/[.,]/g, "");
  }
  const parsed = Number(value) * multiplier;
  return Number.isFinite(parsed) ? (multiplier > 1 ? Math.round(parsed) : parsed) : null;
}

function extractOcrNumericTokens(text) {
  const normalized = normalizeOcrDigits(text);
  const pattern = /(?<![\p{L}\p{N}])(\d(?:[\d\s.,]*\d)?)(?:\s*([KMB]))?\s*(%)?(?![\p{L}\p{N}])/giu;
  return Array.from(normalized.matchAll(pattern), match => ({
    raw: match[0].trim(),
    value: parseOcrNumericValue(match[1], match[2] || ""),
    percent: Boolean(match[3]),
    assignedKey: ""
  }));
}

const LATIN_STAT_TERMS = {
  infantry: ["infantry", "piechoty", "infanterie", "infantería", "infanteria", "fanteria", "piyade", "infanteri", "пехота", "пехоты", "步兵", "보병", "歩兵", "مشاة"],
  cavalry: ["cavalry", "kawalerii", "kavallerie", "cavalerie", "caballería", "caballeria", "cavalaria", "cavalleria", "süvari", "suvari", "kavaleri", "кавалерия", "кавалерии", "骑兵", "기병", "騎兵", "فرسان"],
  marksman: ["archer", "marksman", "łuczników", "lucznikow", "schützen", "schutzen", "tireur d'élite", "tirador", "atirador", "tiratore", "nişancı", "nisanci", "penembak", "лучники", "лучник", "弓兵", "궁병", "弓兵", "رامي", "رماة"],
  attack: ["attack", "atk", "atak", "angriff", "attaque", "ataque", "attacco", "saldırı", "saldiri", "serangan", "атака", "урон", "攻击", "공격", "攻撃", "هجوم", "الهجوم"],
  defense: ["defense", "defence", "obrona", "verteidigung", "défense", "defensa", "defesa", "difesa", "savunma", "pertahanan", "защита", "оборона", "防御", "방어", "防御", "دفاع", "الدفاع"],
  health: ["health", "hp", "zdrowie", "gesundheit", "santé", "salud", "saúde", "salute", "sağlık", "saglik", "kesehatan", "здоровье", "живучесть", "生命", "생명", "体力", "الصحة", "حياة"],
  lethality: ["lethality", "zabójczość", "zabojczosc", "letalität", "letalitat", "tödlichkeit", "todlichkeit", "létalité", "letalidad", "letalidade", "letalità", "ölümcüllük", "mematikan", "смертоносность", "летальность", "致命", "치명", "致命性", "فتك", "الفتك"],
  squad: ["team", "squad", "drużyny", "druzyny", "trupp", "escouade", "escuadrón", "escuadron", "esquadrão", "esquadrao", "squadra", "takım", "takim", "pasukan", "отряд", "команда", "部队", "팀", "部隊", "فريق", "الفرقة"],
  healing: ["healing", "leczenia", "heilung", "soin", "curación", "curacion", "cura", "guarigione", "iyileştirme", "iyilestirme", "penyembuhan", "лечение", "исцеление", "治疗", "치유", "治療", "شفاء", "العلاج"],
  training: ["training", "szkolenia", "ausbildung", "entraînement", "entrainement", "entrenamiento", "treinamento", "addestramento", "eğitim", "egitim", "pelatihan", "обучение", "тренировка", "训练", "훈련", "訓練", "تدريب", "التدريب"],
  march: ["march", "marszu", "marsch", "marche", "marcha", "marcia", "yürüyüş", "yuruyus", "pawai", "марш", "поход", "行军", "행군", "行軍", "مسير", "المسير"]
};

function buildLatinStatAliases() {
  const aliases = {};
  const unitTerms = {
    Infantry: LATIN_STAT_TERMS.infantry,
    Cavalry: LATIN_STAT_TERMS.cavalry,
    Archer: LATIN_STAT_TERMS.marksman
  };
  const statTerms = {
    Attack: LATIN_STAT_TERMS.attack,
    Defense: LATIN_STAT_TERMS.defense,
    Health: LATIN_STAT_TERMS.health,
    Lethality: LATIN_STAT_TERMS.lethality
  };
  for (const [unit, unitAliases] of Object.entries(unitTerms)) {
    for (const [stat, statAliases] of Object.entries(statTerms)) {
      aliases[`${unit}${stat}`] = unitAliases.flatMap(unitAlias =>
        statAliases.flatMap(statAlias => [`${unitAlias} ${statAlias}`, `${statAlias} ${unitAlias}`]));
    }
  }
  aliases.TeamAttack = LATIN_STAT_TERMS.squad.flatMap(unit =>
    LATIN_STAT_TERMS.attack.map(stat => `${unit} ${stat}`));
  aliases.TeamDefense = LATIN_STAT_TERMS.squad.flatMap(unit =>
    LATIN_STAT_TERMS.defense.map(stat => `${unit} ${stat}`));
  aliases.TeamLethality = LATIN_STAT_TERMS.squad.flatMap(unit =>
    LATIN_STAT_TERMS.lethality.map(stat => `${unit} ${stat}`));
  aliases.TeamAttack.push("team attack", "squad attack", "atak drużyny", "truppangriff",
    "attaque d'escouade", "ataque de escuadrón", "ataque de esquadrão", "attacco di squadra",
    "takım saldırısı", "serangan pasukan");
  aliases.TeamDefense.push("team defense", "squad defense", "obrona drużyny", "truppverteidigung",
    "défense d'escouade", "defensa de escuadrón", "defesa de esquadrão", "difesa di squadra",
    "takım savunması", "pertahanan pasukan");
  aliases.TeamLethality.push("team lethality", "squad lethality", "zabójczość drużyny",
    "tödlichkeit der truppe", "létalité d'escouade", "letalidad de escuadrón",
    "letalidade de esquadrão", "letalità di squadra", "takım ölümcüllüğü", "daya mematikan pasukan");
  aliases.HealingSpeed = [
    "healing speed", "predkosc leczenia", "heilungsgeschwindigkeit", "vitesse de guérison",
    "velocidad de curación", "velocidade de cura", "velocità di guarigione",
    "iyileştirme hızı", "kecepatan penyembuhan"
  ];
  aliases.TrainingSpeed = [
    "training speed", "predkosc szkolenia", "ausbildungsgeschwindigkeit", "vitesse d'entraînement",
    "velocidad de entrenamiento", "velocidade de treinamento", "velocità di addestramento",
    "eğitim hızı", "kecepatan pelatihan"
  ];
  aliases.MarchSpeed = [
    "march speed", "przyspieszenie marszu", "marschgeschwindigkeit", "vitesse de marche",
    "velocidad de marcha", "velocidade de marcha", "velocità di marcia",
    "yürüyüş hızı", "kecepatan pawai"
  ];
  aliases.TrainingCapacity = [
    "maximum training capacity", "max training capacity", "maks liczba szkolen",
    "maximale ausbildungskapazität", "capacité max d'entraînement",
    "capacidad máxima de entrenamiento", "capacidade máxima de treinamento",
    "capacità massima di addestramento", "maksimum eğitim kapasitesi",
    "kapasitas pelatihan maksimum"
  ];
  return aliases;
}

const LATIN_STAT_ALIASES = buildLatinStatAliases();

function normalizeOcrLabelText(text) {
  return normalizeOcrDigits(text).normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .replace(/[łŁ]/g, "l").replace(/[ıİ]/g, "i");
}

function extractLabeledStats(text, labels) {
  text = normalizeOcrLabelText(text);
  const stats = {};
  for (const [key, aliases] of Object.entries(labels)) {
    const alternation = [...new Set(aliases.map(normalizeOcrLabelText))]
      .sort((a, b) => b.length - a.length)
      .map(label => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("|");
    const match = text.match(new RegExp(
      `(?:^|[^a-z])(?:${alternation})[^0-9]{0,30}(\\d[\\d\\s,.]*\\d|\\d)\\s*(?:([KMB])(?![\\p{L}\\p{N}_]))?\\s*%?`, "iu"));
    if (!match) continue;
    const value = parseOcrNumericValue(match[1], match[2] || "");
    if (value !== null) stats[key] = value;
  }
  return stats;
}

function withTimeout(promise, ms, errorCode) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(errorCode)), ms);
    })
  ]).finally(() => clearTimeout(timer));
}

function updateOcrProgress(progress) {
  if (!ocrCurrentTotal) return;
  const progFill = document.getElementById("ocrProgressFill");
  const statusTxt = document.getElementById("ocrStatusText");
  const pctTxt = document.getElementById("ocrPctText");
  const item = scanQueue[ocrCurrentIndex];
  if (!progFill || !statusTxt || !pctTxt || !item) return;
  const imageProgress = Math.max(0, Math.min(1, Number(progress) || 0));
  const percent = Math.round(((ocrCurrentIndex + imageProgress) / ocrCurrentTotal) * 100);
  progFill.style.width = percent + "%";
  pctTxt.textContent = (ocrCurrentIndex + 1) + "/" + ocrCurrentTotal + " · " + percent + "%";
  statusTxt.textContent = tf("scanProcessing", {
    current: ocrCurrentIndex + 1,
    total: ocrCurrentTotal,
    name: item.name
  });
}

function ensureOcrRetryButton() {
  if (ocrRetryBtn) return ocrRetryBtn;
  const wrap = document.getElementById("ocrProgressWrap");
  if (!wrap) return null;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "scanRetryBtn";
  btn.className = "btn-sm danger hidden";
  btn.style.marginTop = "8px";
  btn.textContent = getOcrText("scanRetry");
  btn.addEventListener("click", () => {
    btn.classList.add("hidden");
    runMultiOCR();
  });
  wrap.appendChild(btn);
  ocrRetryBtn = btn;
  return btn;
}

function hideOcrRetryButton() {
  const btn = ensureOcrRetryButton();
  if (btn) btn.classList.add("hidden");
}

function showOcrErrorWithRetry(message) {
  const progWrap = document.getElementById("ocrProgressWrap");
  const statusTxt = document.getElementById("ocrStatusText");
  const pctTxt = document.getElementById("ocrPctText");
  const progFill = document.getElementById("ocrProgressFill");
  if (progWrap) progWrap.classList.remove("hidden");
  if (statusTxt) statusTxt.textContent = message;
  if (pctTxt) pctTxt.textContent = "0%";
  if (progFill) progFill.style.width = "0%";
  const btn = ensureOcrRetryButton();
  if (btn) btn.classList.remove("hidden");
}

function loadScriptFromUrl(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.crossOrigin = "anonymous";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("SCRIPT_LOAD_FAILED"));
    document.head.appendChild(script);
  });
}

async function loadOcrEngineFallback() {
  if (typeof Tesseract !== "undefined") return;
  let lastError = null;
  for (const src of OCR_SCRIPT_URLS) {
    try {
      await withTimeout(loadScriptFromUrl(src), OCR_TIMEOUT_MS, "SCRIPT_TIMEOUT");
      if (typeof Tesseract !== "undefined") return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("CDN_BLOCKED");
}

async function initOcrWorker() {
  const selectedLanguage = document.getElementById("ocrLanguage")?.value || "eng";
  const language = getOcrLanguageSelection(selectedLanguage);
  if (ocrWorker && ocrWorkerLanguage === language) return ocrWorker;
  if (ocrWorker) await resetOcrWorker();
  const generation = ocrWorkerGeneration;
  await loadOcrEngineFallback();
  if (generation !== ocrWorkerGeneration) throw new Error("OCR_CANCELLED");

  const attempts = [];
  OCR_WORKER_PATHS.forEach(workerPath => {
    OCR_CORE_PATHS.forEach(corePath => {
      OCR_LANG_PATHS.forEach(langPath => {
        attempts.push({ workerPath, corePath, langPath });
      });
    });
  });
  attempts.push({});

  let lastError = null;
  for (const options of attempts) {
    if (generation !== ocrWorkerGeneration) throw new Error("OCR_CANCELLED");
    try {
      const workerPromise = Tesseract.createWorker(language, 1, {
        ...options,
        logger: message => {
          if (message && message.status === "recognizing text") updateOcrProgress(message.progress);
        }
      }).then(worker => {
        if (generation !== ocrWorkerGeneration) {
          Promise.resolve(worker.terminate?.()).catch(() => {});
          throw new Error("OCR_CANCELLED");
        }
        return worker;
      });
      ocrWorker = await withTimeout(workerPromise, OCR_IMAGE_TIMEOUT_MS, "WORKER_TIMEOUT");
      ocrWorkerLanguage = language;
      return ocrWorker;
    } catch (error) {
      lastError = error;
      if (ocrWorker && typeof ocrWorker.terminate === "function") {
        try {
          await ocrWorker.terminate();
        } catch (terminateError) {
          console.warn("OCR worker terminate error:", terminateError);
        }
      }
      ocrWorker = null;
    }
  }
  throw lastError || new Error("WORKER_INIT_FAILED");
}

async function resetOcrWorker() {
  ocrWorkerGeneration++;
  const worker = ocrWorker;
  ocrWorker = null;
  ocrWorkerLanguage = "";
  if (!worker || typeof worker.terminate !== "function") return;
  try {
    await worker.terminate();
  } catch (error) {
    console.warn("OCR worker reset error:", error);
  }
}

function selectOcrLanguage(select) {
  if (select) select.dataset.autoLanguage = "false";
  return resetOcrWorker();
}

function syncOcrLanguageToUi() {
  const select = document.getElementById("ocrLanguage");
  if (!select || select.dataset.autoLanguage === "false") return;
  const language = OCR_LANGUAGE_BY_LOCALE[document.documentElement.lang] || "eng";
  if (select.value !== language) {
    select.value = language;
    if (!isOcrRunning) resetOcrWorker();
  }
}

function loadImageFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("IMAGE_LOAD_FAILED"));
    };
    img.src = url;
  });
}

async function prevalidateImageForOCR(file) {
  const image = await loadImageFromBlob(file);
  if (image.width < 360 || image.height < 240) return "ocrLowResolution";
  const scale = Math.min(1, 48 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let total = 0;
  let squares = 0;
  const count = pixels.length / 4;
  for (let index = 0; index < pixels.length; index += 4) {
    const level = 0.299 * pixels[index] + 0.587 * pixels[index + 1] + 0.114 * pixels[index + 2];
    total += level;
    squares += level * level;
  }
  const average = total / count;
  const deviation = Math.sqrt(Math.max(0, squares / count - average * average));
  if (average < 35 || average > 230) return "ocrLowBrightness";
  if (deviation < 18) return "ocrLowContrast";
  return "";
}

function getOcrSafeCrop(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error("INVALID_IMAGE_DIMENSIONS");
  }
  const ratio = height / width;
  const mobile = width >= 360 && height >= 640 && ratio >= 1.85 && ratio <= 2.6;
  const top = mobile ? Math.round(Math.min(height * 0.055, width * 0.12)) : 0;
  const bottom = mobile ? Math.round(Math.min(height * 0.035, width * 0.09)) : 0;
  return { x: 0, y: top, width, height: height - top - bottom };
}

async function preprocessImageForOCR(file, options = {}) {
  const img = await loadImageFromBlob(file);
  const safeCrop = options.safeCrop ?? document.getElementById("ocrSafeCrop")?.checked ?? true;
  const crop = safeCrop ? getOcrSafeCrop(img.width, img.height) :
    { x: 0, y: 0, width: img.width, height: img.height };
  const scale = Math.min(1, 1200 / Math.max(crop.width, crop.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(crop.width * scale));
  canvas.height = Math.max(1, Math.round(crop.height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("CANVAS_CONTEXT_UNAVAILABLE");
  ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = imgData.data;
  const pixelCount = pixels.length / 4;
  const grayscale = new Uint8ClampedArray(pixelCount);
  const histogram = new Uint32Array(256);
  for (let i = 0; i < pixels.length; i += 4) {
    const gray = Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]);
    grayscale[i / 4] = gray;
    histogram[gray]++;
  }
  const percentile = target => {
    let count = 0;
    for (let value = 0; value < histogram.length; value++) {
      count += histogram[value];
      if (count >= target) return value;
    }
    return 255;
  };
  const low = percentile(pixelCount * 0.02);
  const high = percentile(pixelCount * 0.98);
  const hasContrastRange = high > low;
  const contrastLow = hasContrastRange ? low : 0;
  const range = hasContrastRange ? high - low : 255;
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const index = y * canvas.width + x;
      const center = Math.min(255, Math.max(0, ((grayscale[index] - contrastLow) * 255) / range));
      const left = ((grayscale[y * canvas.width + Math.max(0, x - 1)] - contrastLow) * 255) / range;
      const right = ((grayscale[y * canvas.width + Math.min(canvas.width - 1, x + 1)] - contrastLow) * 255) / range;
      const above = ((grayscale[Math.max(0, y - 1) * canvas.width + x] - contrastLow) * 255) / range;
      const below = ((grayscale[Math.min(canvas.height - 1, y + 1) * canvas.width + x] - contrastLow) * 255) / range;
      const localMean = (left + right + above + below) / 4;
      const localThreshold = 128 + (localMean - 128) * 0.25;
      const thresholded = 128 + (center - localThreshold) * 1.1;
      const sharpened = Math.min(255, Math.max(0, thresholded + (center - localMean) * 0.2));
      const pixel = index * 4;
      pixels[pixel] = sharpened;
      pixels[pixel + 1] = sharpened;
      pixels[pixel + 2] = sharpened;
      pixels[pixel + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

async function fingerprintImage(file) {
  if (!window.crypto?.subtle || typeof file.arrayBuffer !== "function") return "";
  const digest = await window.crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function hammingDistance(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== hexB.length) return Number.POSITIVE_INFINITY;
  const nibbleBits = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
  let distance = 0;
  for (let index = 0; index < hexA.length; index++) {
    const a = Number.parseInt(hexA[index], 16);
    const b = Number.parseInt(hexB[index], 16);
    if (!Number.isInteger(a) || !Number.isInteger(b)) return Number.POSITIVE_INFINITY;
    distance += nibbleBits[a ^ b];
  }
  return distance;
}

async function perceptualHashImage(file) {
  const image = await loadImageFromBlob(file);
  const canvas = document.createElement("canvas");
  canvas.width = OCR_PHASH_SIZE;
  canvas.height = OCR_PHASH_SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return "";
  ctx.drawImage(image, 0, 0, OCR_PHASH_SIZE, OCR_PHASH_SIZE);
  const pixels = ctx.getImageData(0, 0, OCR_PHASH_SIZE, OCR_PHASH_SIZE).data;
  const grayscale = [];
  for (let index = 0; index < pixels.length; index += 4) {
    grayscale.push(0.299 * pixels[index] + 0.587 * pixels[index + 1] + 0.114 * pixels[index + 2]);
  }
  const average = grayscale.reduce((sum, value) => sum + value, 0) / grayscale.length;
  let bits = "";
  grayscale.forEach(value => { bits += value >= average ? "1" : "0"; });
  let hex = "";
  for (let index = 0; index < bits.length; index += 4) {
    hex += Number.parseInt(bits.slice(index, index + 4), 2).toString(16);
  }
  return `${hex}:${image.width}:${image.height}`;
}

function isNearDuplicatePerceptualHash(hash) {
  if (!hash) return false;
  const [candidateHash, candidateWidthRaw, candidateHeightRaw] = String(hash).split(":");
  const candidateWidth = Number(candidateWidthRaw);
  const candidateHeight = Number(candidateHeightRaw);
  if (!Number.isFinite(candidateWidth) || !Number.isFinite(candidateHeight)) return false;
  if (candidateWidth < 360 || candidateHeight < 240) return false;
  const known = [...scanPerceptualHashes, ...scanPendingPerceptualHashes];
  return known.some(existing => {
    const [existingHash, existingWidthRaw, existingHeightRaw] = String(existing).split(":");
    const existingWidth = Number(existingWidthRaw);
    const existingHeight = Number(existingHeightRaw);
    if (!existingHash || !candidateHash ||
        !Number.isFinite(existingWidth) || !Number.isFinite(existingHeight) ||
        !Number.isFinite(candidateWidth) || !Number.isFinite(candidateHeight)) return false;
    const widthDelta = Math.abs(existingWidth - candidateWidth) / Math.max(1, existingWidth);
    const heightDelta = Math.abs(existingHeight - candidateHeight) / Math.max(1, existingHeight);
    if (widthDelta > 0.15 || heightDelta > 0.15) return false;
    return hammingDistance(existingHash, candidateHash) <= OCR_PHASH_NEAR_DUPLICATE_DISTANCE;
  });
}

function updateFieldProvenance(field, sourceImageName, rawToken, confidence) {
  detectedProvenance[field] = {
    sourceImageName: sourceImageName || "",
    rawToken: rawToken || "",
    confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(100, Math.round(confidence))) : null
  };
}

function resolveDetectedFieldMerge(field, candidateValue, candidateMeta = {}) {
  if (!DETECTED_FIELD_KEYS.has(field)) return;
  const existingValue = detectedData[field];
  const existingConfidence = Number.isFinite(detectedConfidence[field]) ?
    detectedConfidence[field] : null;
  const candidateConfidence = Number.isFinite(candidateMeta.confidence) ?
    candidateMeta.confidence : OCR_FIELD_CONFIDENCE_FALLBACK;
  const hasExisting = existingValue !== undefined && existingValue !== null && existingValue !== "";
  const editedByUser = correctedDetectedFields.has(field);
  const shouldKeepExisting = editedByUser ||
    (hasExisting && Number.isFinite(existingConfidence) && existingConfidence > candidateConfidence);
  if (shouldKeepExisting) return;
  detectedData[field] = candidateValue;
  if (Object.hasOwn(COMBAT_STAT_LABELS, field)) detectedStats[field] = candidateValue;
  detectedConfidence[field] = Number.isFinite(candidateMeta.confidence) ? Math.round(candidateMeta.confidence) : null;
  updateFieldProvenance(field, candidateMeta.sourceImageName, candidateMeta.rawToken, candidateMeta.confidence);
}
const dropZone = document.getElementById("dropZone");
if (dropZone) {
  dropZone.addEventListener("dragover", e => {
    e.preventDefault();
    dropZone.classList.add("dragover");
  });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"));
  dropZone.addEventListener("drop", e => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
    if (e.dataTransfer.files && e.dataTransfer.files.length) {
      handleMultiFiles(e.dataTransfer.files);
    }
  });
}

document.addEventListener("paste", e => {
  const clip = e.clipboardData || (e.originalEvent && e.originalEvent.clipboardData);
  if (!clip || !clip.items) return;
  const files = [];
  for (let i = 0; i < clip.items.length; i++) {
    if (clip.items[i].type.indexOf("image") !== -1) {
      files.push(clip.items[i].getAsFile());
    }
  }
  if (files.length > 0) {
    const image = files.find(Boolean);
    if (image && e.target instanceof Element && e.target.closest("#enemyReportText")) {
      e.preventDefault();
      void runEnemyReport(image);
      return;
    }
    handleMultiFiles(files);
    const scannerTab = document.querySelector(".tab[data-section='audit']");
    if (scannerTab && !document.getElementById("appScreen").classList.contains("hidden")) {
      openTab("audit", scannerTab);
    }
  }
});

async function handleMultiFiles(fileList) {
  const generation = scanQueueGeneration;
  const files = Array.from(fileList).filter(file => file && file.type.startsWith("image/"));
  if (!files.length) return;
  pendingImageBatches++;
  let duplicates = 0;
  let added = false;
  const warnings = [];
  const staged = files.map((file, index) => ({
    file,
    url: URL.createObjectURL(file),
    name: file.name || (t("scanImageNamePrefix") + "_" + (scanQueue.length + index + 1) + ".png"),
    type: t("scanConnecting"),
    screenType: "",
    screenTypes: [],
    confidence: null,
    fingerprint: "",
    perceptualHash: "",
    validationState: "pending"
  }));
  scanQueue.push(...staged);
  renderScanGallery();
  renderScanCoverage();
  const smartHint = document.getElementById("scanSmartHint");
  if (smartHint) smartHint.textContent = t("scanConnecting");
  updateScannerApplyState();
  const input = document.getElementById("multiImgInput");
  if (input) input.value = "";

  let nextIndex = 0;
  const rejected = new Set();
  try {
    await Promise.all(Array.from({ length: Math.min(3, staged.length) }, async () => {
      while (nextIndex < staged.length) {
        const item = staged[nextIndex++];
        let warning = "";
        try {
          warning = await prevalidateImageForOCR(item.file);
        } catch (_) {
          warning = "ocrLowResolution";
        }
        if (generation !== scanQueueGeneration) continue;
        let fingerprint = "";
        let perceptualHash = "";
        try {
          fingerprint = await fingerprintImage(item.file);
        } catch (_) {}
        try {
          perceptualHash = await perceptualHashImage(item.file);
        } catch (_) {}
        if (generation !== scanQueueGeneration) continue;
        const duplicateBySha = fingerprint &&
          (scanFingerprints.has(fingerprint) || scanPendingFingerprints.has(fingerprint));
        const duplicateByPerceptual = isNearDuplicatePerceptualHash(perceptualHash);
        if (duplicateBySha || duplicateByPerceptual) {
          duplicates++;
          rejected.add(item);
          continue;
        }
        if (fingerprint) scanPendingFingerprints.add(fingerprint);
        if (perceptualHash) scanPendingPerceptualHashes.add(perceptualHash);
        item.fingerprint = fingerprint;
        item.perceptualHash = perceptualHash;
        item.type = warning ? `${t("scanTypeReady")} · ${t(warning)}` : t("scanTypeReady");
        item.validationState = "ready";
        if (warning) warnings.push(t(warning));
        if (fingerprint) scanFingerprints.add(fingerprint);
        if (fingerprint) scanPendingFingerprints.delete(fingerprint);
        if (perceptualHash) scanPerceptualHashes.add(perceptualHash);
        if (perceptualHash) scanPendingPerceptualHashes.delete(perceptualHash);
        added = true;
      }
    }));
    if (generation !== scanQueueGeneration) return;
    if (rejected.size) {
      scanQueue = scanQueue.filter(item => !rejected.has(item));
      rejected.forEach(item => URL.revokeObjectURL(item.url));
    }
    if (added) document.getElementById("scanSummaryBox")?.classList.add("hidden");
    renderScanGallery();
    renderScanCoverage();
    if (warnings.length) showToast([...new Set(warnings)].join(" "), "error");
    if (duplicates) showToast(tf("scanDuplicateIgnored", { count: duplicates }), "info");
  } finally {
    staged.forEach(item => {
      if (item.fingerprint) scanPendingFingerprints.delete(item.fingerprint);
      if (item.perceptualHash) scanPendingPerceptualHashes.delete(item.perceptualHash);
    });
    pendingImageBatches = Math.max(0, pendingImageBatches - 1);
    updateScannerApplyState();
  }
  if (!added && smartHint) smartHint.textContent = "";
  if (added) runMultiOCR();
}

function renderScanGallery() {
  const gal = document.getElementById("scanGallery");
  if (!gal) return;
  gal.innerHTML = "";
  scanQueue.forEach((item, idx) => {
    const div = document.createElement("div");
    div.className = "scan-thumb";

    const img = document.createElement("img");
    img.src = item.url;
    img.alt = item.name;
    const preview = document.createElement("button");
    preview.type = "button";
    preview.className = "scan-thumb-preview";
    preview.appendChild(img);
    preview.addEventListener("click", () => {
      const dialog = document.getElementById("scanPreview");
      if (!dialog) return;
      const image = document.createElement("img");
      image.src = item.url;
      image.alt = item.name;
      dialog.querySelector(".dialog-content").appendChild(image);
      dialog.addEventListener("close", () => image.remove(), { once: true });
      dialog.setAttribute("aria-label", item.name);
      dialog.showModal();
    });

    const title = document.createElement("div");
    title.style.cssText = "font-weight:700;color:var(--accent);white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
    title.textContent = (idx + 1) + ". " + item.name;

    const status = document.createElement("div");
    status.style.cssText = "color:var(--info);margin-top:2px";
    status.textContent = item.validationState === "pending" ? item.type : item.screenTypes?.length ?
      item.screenTypes.map(id => t(SCREENSHOT_CATEGORIES.find(([category]) => category === id)?.[1] || "scanTypeReady")).join(" · ") :
      item.type;
    if (Number.isFinite(item.confidence)) {
      status.textContent += ` · ${tf("scanConfidenceLabel", { confidence: item.confidence })}`;
    }

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-sm danger scan-thumb-remove";
    delBtn.setAttribute("aria-label", `${t("scanDelete")}: ${item.name}`);
    delBtn.textContent = "✕";
    delBtn.disabled = isOcrRunning || pendingImageBatches > 0;
    delBtn.addEventListener("click", () => {
      removeScanImage(idx);
    });

    div.appendChild(preview);
    div.appendChild(title);
    div.appendChild(status);
    if (item.showNumericTokens && item.numericTokens?.length) {
      const fallback = document.createElement("section");
      fallback.className = "scan-fallback-values";
      const hint = document.createElement("p");
      hint.textContent = t("scanFallbackValues");
      const target = document.createElement("select");
      target.setAttribute("aria-label", t("scanAssignTarget"));
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = t("scanAssignTarget");
      target.appendChild(placeholder);
      SCAN_ASSIGNABLE_FIELDS.forEach(key => {
        const option = document.createElement("option");
        option.value = key;
        option.textContent = getDetectedFieldLabel(key);
        target.appendChild(option);
      });
      target.value = item.assignTarget || "";
      const chips = document.createElement("div");
      chips.className = "scan-value-chips";
      item.numericTokens.forEach(token => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "scan-value-chip";
        chip.textContent = token.raw;
        chip.disabled = token.value === null || Boolean(token.assignedKey) || !target.value;
        chip.setAttribute("aria-label", token.assignedKey ?
          tf("scanAssignedValue", { value: token.raw, target: getDetectedFieldLabel(token.assignedKey) }) :
          tf("scanAssignValue", { value: token.raw, target: target.value ? getDetectedFieldLabel(target.value) : t("scanAssignTarget") }));
        chip.addEventListener("click", () => {
          const key = target.value;
          if (!key || token.value === null || token.assignedKey) return;
          detectedData[key] = token.value;
          if (Object.prototype.hasOwnProperty.call(COMBAT_STAT_LABELS, key)) detectedStats[key] = token.value;
          token.assignedKey = key;
          scannerHasDraft = true;
          document.getElementById("scanSummaryBox")?.classList.remove("hidden");
          renderDetectedFields();
          refreshScannerDraftPreview();
          renderScanGallery();
        });
        chips.appendChild(chip);
      });
      target.addEventListener("change", () => {
        item.assignTarget = target.value;
        renderScanGallery();
      });
      fallback.append(hint, target, chips);
      div.appendChild(fallback);
    }
    div.appendChild(delBtn);
    gal.appendChild(div);
  });
}

function removeScanImage(index) {
  if (isOcrRunning || pendingImageBatches > 0 || !scanQueue[index]) return;
  document.getElementById("scanPreview")?.close();
  if (scanQueue[index].fingerprint) scanFingerprints.delete(scanQueue[index].fingerprint);
  if (scanQueue[index].perceptualHash) scanPerceptualHashes.delete(scanQueue[index].perceptualHash);
  URL.revokeObjectURL(scanQueue[index].url);
  scanQueue.splice(index, 1);
  detectedData = {};
  detectedStats = {};
  detectedHeroes = [];
  scannerHasDraft = false;
  rosterSelections.clear();
  detectedIsDemo = false;
  detectedConfidence = {};
  detectedHeroConfidence = {};
  detectedProvenance = {};
  correctedDetectedFields.clear();
  correctedHeroFields.clear();
  renderScanGallery();
  renderScanCoverage();
  renderStatFocus();
  renderHeroRoster();
  document.getElementById("scanSummaryBox")?.classList.add("hidden");
  if (scanQueue.length) {
    runMultiOCR();
  } else {
    document.getElementById("scanSummaryBox")?.classList.add("hidden");
    renderTacticalReadiness();
    updateScannerApplyState();
  }
}

function renderScanCoverage() {
  const checklist = document.getElementById("scanCoverageChecklist");
  const message = document.getElementById("scanCoverageMessage");
  if (!checklist || !message) return;
  const found = new Set(scanQueue.flatMap(item => item.screenTypes?.length ?
    item.screenTypes : item.screenType ? [item.screenType] : []));
  checklist.replaceChildren();
  SCREENSHOT_CATEGORIES.forEach(([id, labelKey]) => {
    const item = document.createElement("li");
    item.dataset.scanCategory = id;
    item.classList.toggle("is-present", found.has(id));
    item.classList.toggle("is-missing", !found.has(id));
    item.textContent = `${found.has(id) ? "✓" : "○"} ${t(labelKey)} · ${t(found.has(id) ? "scanCoveragePresent" : "scanCoverageMissingLabel")}`;
    checklist.appendChild(item);
  });
  if (found.size === SCREENSHOT_CATEGORIES.length) {
    message.textContent = t("scanCoverageComplete");
    message.dataset.state = "complete";
    const smartHint = document.getElementById("scanSmartHint");
    if (smartHint) smartHint.textContent = "";
    return;
  }
  const goal = document.querySelector("[data-tactical-mode][aria-pressed='true']")?.dataset.tacticalMode || "";
  const goalPriority = {
    bear: ["combat", "heroes", "backpack", "chiefGear", "charms", "profile"],
    solo: ["combat", "heroes", "charms", "backpack", "chiefGear", "profile"],
    hybrid: ["combat", "heroes", "chiefGear", "charms", "backpack", "profile"],
    arena: ["combat", "heroes", "chiefGear", "charms", "backpack", "profile"],
    garrison: ["combat", "chiefGear", "heroes", "charms", "backpack", "profile"]
  };
  const categoryLabels = new Map(SCREENSHOT_CATEGORIES);
  const priorities = goalPriority[goal] || ["combat", "heroes", "backpack", "chiefGear", "charms", "profile"];
  const missing = priorities.find(id => !found.has(id));
  const screenLabel = t(categoryLabels.get(missing) || "scanTypeReady");
  message.textContent = missing === "backpack" ?
    t("scanBackpackMissing") :
    tf("scanCoverageMissing", { screen: screenLabel });
  message.dataset.state = "incomplete";
  const smartHint = document.getElementById("scanSmartHint");
  const classified = scanQueue.some(item => item.screenTypes?.length || item.screenType);
  if (smartHint) smartHint.textContent = classified ? tf("scanSmartHint", { screen: screenLabel }) : "";
}

function renderStatFocus() {
  const list = document.getElementById("scanStatFocusList");
  if (!list) return;
  list.replaceChildren();
  if (detectedIsDemo) {
    const item = document.createElement("li");
    item.textContent = t("scanStatFocusDemo");
    list.appendChild(item);
    return;
  }
  const snapshot = scannerHasDraft ? null : readTacticalSnapshot();
  const stats = Object.fromEntries(Object.keys(COMBAT_STAT_LABELS)
    .filter(key => /^(?:Infantry|Cavalry|Archer)(?:Attack|Defense|Health|Lethality)$/.test(key))
    .map(key => {
      if (scannerHasDraft) return [key, detectedStats[key]];
      const inputValue = document.getElementById(key)?.value.trim();
      const entered = inputValue ? Number(inputValue) : NaN;
      return [key, Number.isFinite(entered) && entered >= 0 ? entered : snapshot?.fields?.[key]];
    }).filter(([, value]) => Number.isFinite(value)));
  const troops = ["Infantry", "Cavalry", "Archer"];
  const statTypes = ["Attack", "Defense", "Health", "Lethality"];
  const goal = document.querySelector("[data-tactical-mode][aria-pressed='true']")?.dataset.tacticalMode || "";
  const referenceKey = { bear: "bear", solo: "pvp", garrison: "garrison" }[goal];
  const reference = referenceKey ? window.KINGSHOT_CODEX?.referenceFormations?.[referenceKey] : null;
  const candidates = [];
  statTypes.forEach((stat, statIndex) => {
    const values = troops.map((troop, troopIndex) => ({
      troop, value: stats[`${troop}${stat}`], weight: reference ? reference[troopIndex] / 100 : 1
    })).filter(item => Number.isFinite(item.value));
    if (values.length < 2) return;
    const highest = Math.max(...values.map(item => item.value));
    if (highest <= 0) return;
    values.forEach(item => {
      const gap = (highest - item.value) / highest;
      const score = gap * item.weight;
      if (score > 0) candidates.push({ ...item, stat, statIndex, gap, score });
    });
  });
  candidates.sort((left, right) => right.score - left.score ||
    left.statIndex - right.statIndex || left.troop.localeCompare(right.troop));
  if (!candidates.length) {
    const item = document.createElement("li");
    item.textContent = t("scanStatFocusNeedStats");
    list.appendChild(item);
    return;
  }
  candidates.slice(0, 3).forEach(candidate => {
    const item = document.createElement("li");
    item.className = "backpack-priority-item stat-focus-item";
    const title = document.createElement("strong");
    title.textContent = `${t(COMBAT_STAT_LABELS[`${candidate.troop}${candidate.stat}`])}: ` +
      `${candidate.value.toLocaleString(currentLang, { maximumFractionDigits: 2 })}%`;
    const detail = document.createElement("span");
    detail.textContent = tf("scanStatFocusGap", {
      gap: (candidate.gap * 100).toLocaleString(currentLang, { maximumFractionDigits: 1 }),
      weight: Math.round(candidate.weight * 100)
    });
    item.append(title, detail);
    list.appendChild(item);
  });
}

function readScannerVault() {
  try {
    const raw = localStorage.getItem(SCANNER_VAULT_KEY);
    if (!raw || raw.length > 600000) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, SCANNER_VAULT_LIMIT).map(entry => {
      const name = typeof entry?.name === "string" ? entry.name.trim().slice(0, 40) : "";
      const snapshot = normalizeTacticalSnapshot(entry?.snapshot);
      return name && snapshot && !snapshot.demo ? {
        name, savedAt: typeof entry.savedAt === "string" ? entry.savedAt : "", snapshot
      } : null;
    }).filter(Boolean);
  } catch (_) {
    return [];
  }
}

function renderScannerVault() {
  const select = document.getElementById("scanVaultSelect");
  if (!select) return;
  const selected = select.value;
  select.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = t("scanVaultSelectPrompt");
  select.appendChild(placeholder);
  readScannerVault().forEach((entry, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = entry.name;
    select.appendChild(option);
  });
  if (Array.from(select.options).some(option => option.value === selected)) select.value = selected;
}

function setScannerVaultStatus(key) {
  const status = document.getElementById("scanVaultStatus");
  if (status) status.textContent = t(key);
}

function saveScannerVaultSnapshot() {
  const nameInput = document.getElementById("scanVaultName");
  const name = nameInput?.value.trim().slice(0, 40) || "";
  const snapshot = readTacticalSnapshot();
  if (!snapshot || snapshot.demo) {
    setScannerVaultStatus("scanVaultNeedsVerified");
    return;
  }
  if (!name) {
    setScannerVaultStatus("scanVaultNeedsName");
    nameInput?.focus();
    return;
  }
  const entries = readScannerVault().filter(entry => entry.name.toLocaleLowerCase() !== name.toLocaleLowerCase());
  entries.unshift({ name, savedAt: new Date().toISOString(), snapshot });
  try {
    localStorage.setItem(SCANNER_VAULT_KEY, JSON.stringify(entries.slice(0, SCANNER_VAULT_LIMIT)));
    renderScannerVault();
    const select = document.getElementById("scanVaultSelect");
    if (select) select.value = "0";
    setScannerVaultStatus("scanVaultSaved");
  } catch (_) {
    setScannerVaultStatus("scanVaultSaveFailed");
  }
}

function selectedScannerVaultEntry() {
  const selected = document.getElementById("scanVaultSelect")?.value || "";
  if (!/^\d+$/.test(selected)) return null;
  const index = Number(selected);
  return Number.isInteger(index) && index >= 0 ? readScannerVault()[index] || null : null;
}

function loadScannerVaultSnapshot() {
  if (isOcrRunning) {
    setScannerVaultStatus("scanVaultBusy");
    return;
  }
  const entry = selectedScannerVaultEntry();
  if (!entry) {
    setScannerVaultStatus("scanVaultSelectPrompt");
    return;
  }
  scanQueueGeneration++;
  scanQueue.forEach(item => item?.url && URL.revokeObjectURL(item.url));
  scanQueue = [];
  scanFingerprints.clear();
  scanPendingFingerprints.clear();
  document.getElementById("scanGallery")?.replaceChildren();
  detectedData = { ...entry.snapshot.fields };
  detectedStats = Object.fromEntries(Object.entries(detectedData).filter(([key, value]) =>
    Object.hasOwn(COMBAT_STAT_LABELS, key) && Number.isFinite(value)));
  detectedHeroes = entry.snapshot.heroes.map(hero => ({ ...hero }));
  detectedIsDemo = false;
  scannerHasDraft = true;
  detectedConfidence = {};
  detectedHeroConfidence = {};
  correctedDetectedFields.clear();
  correctedHeroFields.clear();
  document.querySelectorAll("[data-tactical-mode]").forEach(button =>
    button.setAttribute("aria-pressed", String(button.dataset.tacticalMode === entry.snapshot.goal)));
  const modeSelect = document.getElementById("mMode");
  if (modeSelect && entry.snapshot.marchMode) modeSelect.value = entry.snapshot.marchMode;
  if (entry.snapshot.customFormation) {
    ["custInf", "custCav", "custArc"].forEach((id, index) => {
      const input = document.getElementById(id);
      if (input) input.value = String(entry.snapshot.customFormation[index]);
    });
  }
  const summary = document.getElementById("scanSummaryBox");
  if (summary) summary.classList.remove("hidden");
  renderDetectedFields();
  renderHeroFields();
  renderHeroRoster();
  refreshScannerDraftPreview();
  setScannerVaultStatus("scanVaultLoaded");
}

function compareScannerVaultSnapshot() {
  const entry = selectedScannerVaultEntry();
  const current = readTacticalSnapshot();
  const target = document.getElementById("scanVaultComparison");
  if (!target) return;
  target.replaceChildren();
  if (!entry || !current || current.demo) {
    window.UnifiedAdvisor?.compareSnapshot(null, null);
    setScannerVaultStatus("scanVaultCompareNeedsTwo");
    return;
  }
  window.UnifiedAdvisor?.compareSnapshot(entry.snapshot, current);
  const changes = [];
  const keys = new Set([...Object.keys(entry.snapshot.fields), ...Object.keys(current.fields)]);
  keys.forEach(key => {
    const before = entry.snapshot.fields[key];
    const after = current.fields[key];
    if (before === after) return;
    const format = value => value === undefined ? t("scanVaultMissing") :
      typeof value === "number" ? value.toLocaleString(currentLang, { maximumFractionDigits: 2 }) : String(value);
    changes.push({
      label: getDetectedFieldLabel(key),
      before: format(before),
      after: format(after)
    });
  });
  const beforeHeroes = new Map(entry.snapshot.heroes.filter(hero => hero.name)
    .map(hero => [hero.name.toLocaleLowerCase(), hero]));
  const afterHeroes = new Map(current.heroes.filter(hero => hero.name)
    .map(hero => [hero.name.toLocaleLowerCase(), hero]));
  new Set([...beforeHeroes.keys(), ...afterHeroes.keys()]).forEach(name => {
    const before = beforeHeroes.get(name);
    const after = afterHeroes.get(name);
    if (!before || !after) {
      changes.push({
        label: before?.name || after?.name || "",
        before: before ? t("scanVaultPresent") : t("scanVaultMissing"),
        after: after ? t("scanVaultPresent") : t("scanVaultMissing")
      });
      return;
    }
    ["stars", "gear", "weapon"].forEach(key => {
      if (before[key] === after[key]) return;
      changes.push({
        label: `${before.name} · ${t({ stars: "scanHeroStars", gear: "scanHeroGear", weapon: "scanHeroWeapon" }[key])}`,
        before: before[key] || "—",
        after: after[key] || "—"
      });
    });
  });
  const summary = document.createElement("p");
  summary.textContent = tf("scanVaultCompareSummary", {
    before: entry.name,
    after: t("scanVaultCurrent"),
    count: changes.length
  });
  target.appendChild(summary);
  changes.slice(0, 30).forEach(change => {
    const item = document.createElement("p");
    item.textContent = `${change.label}: ${change.before} → ${change.after}`;
    target.appendChild(item);
  });
  setScannerVaultStatus(changes.length ? "scanVaultCompared" : "scanVaultNoChanges");
}

function initializeScannerVault() {
  renderScannerVault();
  document.getElementById("scanVaultSave")?.addEventListener("click", saveScannerVaultSnapshot);
  document.getElementById("scanVaultLoad")?.addEventListener("click", loadScannerVaultSnapshot);
  document.getElementById("scanVaultCompare")?.addEventListener("click", compareScannerVaultSnapshot);
}

function initializeScannerHotkeys() {
  if (document.documentElement.dataset.scannerHotkeysInitialized === "true") return;
  document.documentElement.dataset.scannerHotkeysInitialized = "true";
  document.addEventListener("keydown", event => {
    if (!/^[1-5]$/.test(event.key) || event.repeat || event.ctrlKey || event.metaKey ||
        event.altKey || event.shiftKey || !window.matchMedia("(min-width: 768px)").matches ||
        document.querySelector("dialog[open]")) return;
    const isEditable = node => node instanceof Element &&
      (node.isContentEditable || node.closest("input, textarea, select, [contenteditable]"));
    if (event.composedPath().some(isEditable) || isEditable(document.activeElement)) return;
    if (document.getElementById("appScreen")?.classList.contains("hidden")) return;
    const goal = ["bear", "solo", "hybrid", "arena", "garrison"][Number(event.key) - 1];
    event.preventDefault();
    setTacticalGoal(goal);
  });
}

function heroNamePosition(text, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp("(^|[^\\p{L}\\p{N}_])" + escaped + "(?=$|[^\\p{L}\\p{N}_])", "iu").exec(text);
  return match ? match.index + match[1].length : -1;
}

function classifyScreenshot(raw) {
  const text = raw.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[łŁ]/g, "l").replace(/[ıİ]/g, "i").toLowerCase();
  const scores = {
    profile: (text.match(/\b(?:power|might|vip|profile|governor|troop tier|troop count|moc|potega|poziom wojsk)\b/g) || []).length,
    combat: (text.match(/\b(?:infantry|cavalry|archer)\s+(?:attack|atk|defen[cs]e|health|hp|lethality)\b/g) || []).length +
      (text.match(/\b(?:atak|obrona|zdrowie|zabojczosc)\s+(?:piechoty|kawalerii|lucznikow)\b/g) || []).length,
    heroes: (text.match(/\b(?:hero|heroes|stars?|exclusive weapon|mastery|bohater\w*|gwiazdk\w*)\b/g) || []).length +
      (text.match(/\b(?:infantry|cavalry|archer)\s+(?:chest|gloves?|helmet|boots?)\b/g) || []).length,
    chiefGear: (text.match(/\b(?:chief|governor)\s+gear\b|\bekwipunek szefa\b/g) || []).length,
    charms: (text.match(/\bcharms?\b|\b(?:charm )?(?:guides?|designs?|secrets)\b|\b(?:talizman\w*|klejnot\w*)\b/g) || []).length,
    backpack: (text.match(/\b(?:backpack|hammer|mithril|truegold|speedups?|alloy|polishing solution|plecak|mlot\w*)\b/g) || []).length
  };
  const localizedCategoryMatches = {
    profile: "scanMockProfile",
    combat: "scanMockCombat",
    heroes: "scanScreenHeroesWeapon",
    chiefGear: "scanMockChiefGear",
    charms: "scanMockCharms",
    backpack: "scanMockBackpack"
  };
  Object.entries(localizedCategoryMatches).forEach(([category, key]) => {
    const label = t(key).normalize("NFD").replace(/\p{Diacritic}/gu, "")
      .replace(/[łŁ]/g, "l").replace(/[ıİ]/g, "i").toLowerCase();
    if (label && label !== key && text.includes(label)) scores[category]++;
  });
  Object.values(COMBAT_STAT_LABELS).forEach(key => {
    const label = t(key).normalize("NFD").replace(/\p{Diacritic}/gu, "")
      .replace(/[łŁ]/g, "l").replace(/[ıİ]/g, "i").toLowerCase();
    if (label && label !== key && text.includes(label)) scores.combat++;
  });
  const codexHeroes = window.KINGSHOT_CODEX?.heroes || [];
  if (codexHeroes.some(hero => heroNamePosition(text, hero.name) !== -1)) scores.heroes += 2;
  const ordered = ["combat", "heroes", "chiefGear", "charms", "backpack", "profile"];
  return ordered.filter(id => scores[id] > 0).sort((a, b) =>
    scores[b] - scores[a] || ordered.indexOf(a) - ordered.indexOf(b));
}

function renderOcrConfidence(target, value, edited = false) {
  if (edited) {
    target.textContent = t("scanConfidenceEdited");
    target.dataset.confidenceState = "edited";
    return;
  }
  if (!Number.isFinite(value)) {
    target.textContent = t("scanConfidenceUnavailable");
    target.dataset.confidenceState = "unavailable";
    return;
  }
  target.textContent = tf("scanConfidenceLabel", { confidence: Math.max(0, Math.min(100, Math.round(value))) });
  target.dataset.confidenceState = value >= 80 ? "high" : value >= 50 ? "medium" : "low";
}

function updateScannerApplyState() {
  const apply = document.getElementById("scanApplyVerified");
  if (apply) apply.disabled = isOcrRunning ||
    (!Object.keys(detectedData).some(key => DETECTED_FIELD_KEYS.has(key)) &&
      !detectedHeroes.some(hero => hero.name || hero.stars || hero.gear || hero.weapon));
  const rerun = document.getElementById("scanRunOcrPrimary");
  if (rerun) rerun.disabled = isOcrRunning || pendingImageBatches > 0 || scanQueue.length === 0;
}

function captureScannerCorrections() {
  return {
    fields: [...correctedDetectedFields].map(key => [key, detectedData[key]]),
    heroes: detectedHeroes.filter(hero =>
      ["name", "stars", "gear", "weapon"].some(key => correctedHeroFields.has(`${hero.name}:${key}`)))
      .map(hero => ({ ...hero })),
    roster: detectedHeroes.map(hero => ({ ...hero })),
    heroKeys: [...correctedHeroFields]
  };
}

function restoreScannerCorrections(corrections) {
  if (!corrections) return;
  corrections.fields.forEach(([key, value]) => {
    if (correctedDetectedFields.has(key)) return;
    if (value === undefined) delete detectedData[key];
    else detectedData[key] = value;
    if (COMBAT_STAT_LABELS[key]) {
      if (Number.isFinite(value)) detectedStats[key] = value;
      else delete detectedStats[key];
    }
    correctedDetectedFields.add(key);
  });
  if (corrections.heroKeys.some(key => key.endsWith(":name"))) {
    detectedHeroes = corrections.roster.map(hero => ({ ...hero }));
  }
  corrections.heroes.forEach(hero => {
    const found = detectedHeroes.find(item => item.name === hero.name);
    if (found && ["name", "stars", "gear", "weapon"].some(key =>
      correctedHeroFields.has(`${hero.name}:${key}`))) return;
    if (found) Object.assign(found, hero);
    else if (detectedHeroes.length < 30) detectedHeroes.push({ ...hero });
  });
  corrections.heroKeys.forEach(key => correctedHeroFields.add(key));
}

function refreshScannerDraftPreview() {
  scannerHasDraft = true;
  updateScannerApplyState();
  const goal = document.querySelector("[data-tactical-mode][aria-pressed='true']")?.dataset.tacticalMode || "";
  const snapshot = getTacticalPreview();
  renderStatFocus();
  renderBackpackAllocator(snapshot, goal);
  renderAccountBottleneckRadar(snapshot, goal);
  window.refreshTacticalAdvisor?.();
}

function revealScannerResultPanel() {
  const summary = document.getElementById("scanSummaryBox");
  if (!summary) return;
  summary.classList.remove("hidden");
  const rect = summary.getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > window.innerHeight) {
    summary.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" });
  }
}

function getTacticalPreview() {
  if (!scannerHasDraft || detectedIsDemo) return readTacticalSnapshot();
  const saved = readTacticalSnapshot();
  return {
    verified: false, draft: true, demo: false,
    fields: { ...detectedData },
    heroes: detectedHeroes.map(hero => ({ ...hero })),
    goal: document.querySelector("[data-tactical-mode][aria-pressed='true']")?.dataset.tacticalMode || "",
    marchMode: saved?.marchMode || "",
    customFormation: saved?.customFormation || null
  };
}

function clearScanQueue() {
  scanQueueGeneration++;
  preserveOcrCorrections = false;
  document.getElementById("scanPreview")?.close();
  scanQueue.forEach(item => {
    if (item && item.url) URL.revokeObjectURL(item.url);
  });
  scanQueue = [];
  scanFingerprints.clear();
  scanPendingFingerprints.clear();
  scanPerceptualHashes.clear();
  scanPendingPerceptualHashes.clear();
  detectedData = {};
  detectedStats = {};
  detectedHeroes = [];
  detectedProvenance = {};
  scannerHasDraft = false;
  rosterSelections.clear();
  detectedIsDemo = false;
  detectedConfidence = {};
  detectedHeroConfidence = {};
  correctedDetectedFields.clear();
  correctedHeroFields.clear();
  const gallery = document.getElementById("scanGallery");
  const summary = document.getElementById("scanSummaryBox");
  const progress = document.getElementById("ocrProgressWrap");
  const input = document.getElementById("multiImgInput");
  if (gallery) gallery.innerHTML = "";
  if (summary) summary.classList.add("hidden");
  if (progress) progress.classList.add("hidden");
  if (input) input.value = "";
  document.getElementById("scanApplyVerified")?.setAttribute("disabled", "true");
  window.UnifiedAdvisor?.compareSnapshot(null, null);
  hideOcrRetryButton();
  renderHeroRoster();
  renderScanCoverage();
  renderStatFocus();
  resetOcrWorker();
  renderTacticalReadiness();
  updateScannerApplyState();
}

async function runMultiOCR() {
  if (isOcrRunning) {
    ocrRerunRequested = true;
    return;
  }
  if (pendingImageBatches > 0) {
    ocrRerunRequested = true;
    return;
  }
  const ocrQueue = scanQueue.filter(item => item.validationState === "ready");
  if (ocrQueue.length === 0) {
    showToast(t("scanNoImages"), "error");
    return;
  }
  const progWrap = document.getElementById("ocrProgressWrap");
  const progFill = document.getElementById("ocrProgressFill");
  const statusTxt = document.getElementById("ocrStatusText");
  const pctTxt = document.getElementById("ocrPctText");
  if (!progWrap || !progFill || !statusTxt || !pctTxt) return;
  const corrections = preserveOcrCorrections ? captureScannerCorrections() : null;
  preserveOcrCorrections = false;
  const lockedControls = corrections ? [...document.querySelectorAll(
    "#detectedFieldsGrid input, #detectedFieldsGrid select, #detectedHeroFields input, #scanRosterDetails select, #scanHeroRoster button, #scanAddHero"
  )].map(control => ({ control, disabled: control.disabled })) : [];
  lockedControls.forEach(({ control }) => { control.disabled = true; });
  isOcrRunning = true;
  ocrRerunRequested = false;
  document.querySelector(".scan-reset")?.setAttribute("disabled", "true");
  document.getElementById("scanApplyVerified")?.setAttribute("disabled", "true");
  updateScannerApplyState();
  try {
    progWrap.classList.remove("hidden");
    hideOcrRetryButton();
    progFill.style.width = "0%";
    statusTxt.textContent = t("scanConnecting");
    pctTxt.textContent = "5%";

    try {
      await withTimeout(initOcrWorker(), OCR_TIMEOUT_MS, "OCR_INIT_TIMEOUT");
    } catch (e) {
      void resetOcrWorker();
      showOcrErrorWithRetry(withOcrDiagnostic(t("scanConnectionFailed"), e, "worker"));
      document.getElementById("manualProfileEditor")?.classList.remove("hidden");
      return;
    }

    detectedData = {};
    detectedStats = {};
    detectedHeroes = detectedHeroes.filter(hero => rosterSelections.has(hero.name));
    detectedIsDemo = false;
    detectedConfidence = {};
    detectedHeroConfidence = {};
    detectedProvenance = {};
    correctedDetectedFields.clear();
    correctedHeroFields.clear();
    scanQueue.forEach(item => {
      item.screenType = "";
      item.screenTypes = [];
      item.confidence = null;
    });
    renderScanGallery();
    renderScanCoverage();
    let fullRawText = "";
    ocrCurrentTotal = ocrQueue.length;

    for (let i = 0; i < ocrQueue.length; i++) {
      const item = ocrQueue[i];
      ocrCurrentIndex = i;
      updateOcrProgress(0);
      statusTxt.textContent = tf("scanProcessing", {
        current: i + 1,
        total: scanQueue.length,
        name: item.name
      });
      try {
        const recognizePromise = (async () => {
          const processedImg = await preprocessImageForOCR(item.file);
          return ocrWorker.recognize(processedImg);
        })();
        const result = await withTimeout(recognizePromise, OCR_IMAGE_TIMEOUT_MS, "OCR_RECOGNIZE_TIMEOUT");
        const overall = Math.round(((i + 1) / ocrCurrentTotal) * 100);
        progFill.style.width = overall + "%";
        pctTxt.textContent = (i + 1) + "/" + ocrCurrentTotal + " · " + overall + "%";
        const txt = (result && result.data && result.data.text) ? result.data.text : "";
        fullRawText += "=== " + t("scanCaptureHeader") + " #" + (i + 1) + " (" + item.name + ") ===\n" + txt + "\n\n";
        const before = { ...detectedData };
        parseKingshotScreenshot(txt, item);
        await enrichVisualDetections(item, txt);
        const words = Array.isArray(result?.data?.words) ? result.data.words : [];
        const confidenceValues = words.map(word => Number(word.confidence))
          .filter(value => Number.isFinite(value) && value >= 0 && value <= 100);
        const imageConfidence = Number.isFinite(Number(result?.data?.confidence)) ?
          Number(result.data.confidence) : confidenceValues.length ?
            confidenceValues.reduce((sum, value) => sum + value, 0) / confidenceValues.length : null;
        item.confidence = Number.isFinite(imageConfidence) ? Math.round(imageConfidence) : null;
        const changedKeys = Object.keys(detectedData).filter(key =>
          before[key] !== detectedData[key] || !Object.prototype.hasOwnProperty.call(detectedConfidence, key));
        changedKeys.forEach(key => {
          const nextValue = detectedData[key];
          const valueDigits = String(nextValue).replace(/\D/g, "");
          const exactWords = valueDigits ? words.filter(word =>
            String(word.text || "").replace(/\D/g, "") === valueDigits) : [];
          const exactConfidence = exactWords.map(word => Number(word.confidence))
            .filter(value => Number.isFinite(value) && value >= 0 && value <= 100);
          const averagedConfidence = exactConfidence.length ?
            exactConfidence.reduce((sum, value) => sum + value, 0) / exactConfidence.length :
            (Number.isFinite(item.confidence) ? Number(item.confidence) : OCR_FIELD_CONFIDENCE_FALLBACK);
          const rawToken = exactWords[0]?.text ? String(exactWords[0].text).trim() : "";
          resolveDetectedFieldMerge(key, nextValue, {
            confidence: averagedConfidence,
            sourceImageName: item.name,
            rawToken
          });
        });
        detectedHeroes.forEach(hero => {
          if (!hero.name) return;
          const confidence = detectedHeroConfidence[hero.name] || {};
          ["stars", "gear", "weapon"].forEach(key => {
            if (!hero[key] || correctedHeroFields.has(`${hero.name}:${key}`)) return;
            const valueDigits = String(hero[key]).replace(/\D/g, "");
            const matches = valueDigits ? words.filter(word =>
              String(word.text || "").replace(/\D/g, "") === valueDigits) : [];
            const values = matches.map(word => Number(word.confidence))
              .filter(value => Number.isFinite(value) && value >= 0 && value <= 100);
            confidence[key] = values.length ?
              Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
          });
          detectedHeroConfidence[hero.name] = confidence;
        });
      } catch (err) {
        if (err && err.message && err.message.includes("TIMEOUT")) {
          await resetOcrWorker();
          showOcrErrorWithRetry(withOcrDiagnostic(tf("scanTimeout", { time: "30s" }), err, "worker"));
          return;
        }
        item.type = t("scanReadError");
        fullRawText += "=== " + t("scanErrorHeader") + " #" + (i + 1) + ": " + err.message + " ===\n";
        const overall = Math.round(((i + 1) / ocrCurrentTotal) * 100);
        progFill.style.width = overall + "%";
        pctTxt.textContent = (i + 1) + "/" + ocrCurrentTotal + " · " + overall + "%";
      }
    }

    restoreScannerCorrections(corrections);
    progFill.style.width = "100%";
    pctTxt.textContent = "100%";
    statusTxt.textContent = t("scanFinished");
    renderScanGallery();
    const rawOutput = document.getElementById("rawOcrOutput");
    if (rawOutput) rawOutput.textContent = fullRawText;
    renderDetectedFields();
    renderHeroFields();
    renderHeroRoster();
    renderScanCoverage();
    revealScannerResultPanel();
    renderTacticalReadiness();
    refreshScannerDraftPreview();
    if (Object.keys(detectedData).filter(key => DETECTED_FIELD_KEYS.has(key)).length === 0 &&
        !detectedHeroes.some(hero => hero.name)) {
      openManualProfile();
      showToast(t("ocrNoStatsDetected"), "error");
    } else if (statusTxt) {
      statusTxt.textContent = t("scanDetectedFields");
    }
  } finally {
    restoreScannerCorrections(corrections);
    if (corrections) {
      renderDetectedFields();
      renderHeroFields();
      renderHeroRoster();
    }
    lockedControls.forEach(({ control, disabled }) => { control.disabled = disabled; });
    isOcrRunning = false;
    document.querySelector(".scan-reset")?.removeAttribute("disabled");
    updateScannerApplyState();
    renderScanGallery();
    if (ocrRerunRequested) {
      ocrRerunRequested = false;
      runMultiOCR();
    }
  }
}

function extractNumPattern(text, patterns) {
  for (let i = 0; i < patterns.length; i++) {
    const spacedPattern = patterns[i].replaceAll("(\\d[\\d,.]*)", "(\\d(?:[\\d\\s,.]*\\d)?)([KMB]\\b)?");
    const rx = new RegExp(spacedPattern, "i");
    const m = text.match(rx);
    if (m && m[1]) {
      const value = parseOcrNumericValue(m[1], m[2] || "");
      if (value !== null) return Math.round(value);
    }
  }
  return null;
}

function extractDecimalPattern(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(new RegExp(pattern, "i"));
    if (!match || !match[1]) continue;
    const value = parseOcrNumericValue(match[1], match[2] || "");
    if (value !== null) return value;
  }
  return null;
}

function containsNonLatinScript(text) {
  return Array.from(text).some(character =>
    /\p{L}/u.test(character) && !/\p{Script=Latin}/u.test(character));
}

function extractExplicitGearLevel(text, slot) {
  const aliases = {
    chest: "(?:chest|chestpiece|body)",
    gloves: "(?:gloves?|gauntlets?)",
    helmet: "(?:helmets?|helms?)",
    boots: "(?:boots?|footwear)"
  };
  const match = text.match(new RegExp("\\b" + aliases[slot] + "\\s*(?:(?:level|lvl|lv\\.?)\\s*)?(\\d{1,3})\\b", "i"));
  return match ? Number(match[1]) : null;
}

function collectDetectedHeroes(raw) {
  const codex = window.KINGSHOT_CODEX;
  if (!codex || !Array.isArray(codex.heroes)) return;
  const lines = raw.split(/\r?\n/);
  codex.heroes.forEach(hero => {
    const name = hero.name.toLocaleLowerCase();
    const line = lines.find(value => heroNamePosition(value, hero.name) !== -1);
    if (!line) return;
    const normalized = line.toLocaleLowerCase();
    const start = heroNamePosition(normalized, hero.name);
    const nextHeroStart = codex.heroes
      .filter(other => other !== hero)
      .map(other => heroNamePosition(normalized, other.name))
      .filter(position => position > start)
      .sort((a, b) => a - b)[0];
    const context = normalized.slice(start, nextHeroStart ?? normalized.length);
    const starsMatch = context.match(/\b([1-5])\s*stars?\b|(?:stars?|★+)\s*([1-5])\b|(?:\b([1-5])\s*★+)/i);
    const gearMatch = context.match(/(?:hero\s+)?gear[^0-9]{0,12}(?:level|lvl|lv\.?)?\s*(\d{1,3})\b/i);
    const weaponMatch = context.match(/(?:exclusive\s+weapon|weapon|widget)[^0-9]{0,12}\+?\s*(\d{1,2})\b/i);
    const existing = detectedHeroes.find(item => item.name.toLocaleLowerCase() === name);
    const heroData = {
      name: hero.name,
      stars: starsMatch ? (starsMatch[1] || starsMatch[2] || starsMatch[3]) : "",
      gear: gearMatch && Number(gearMatch[1]) <= 100 ? gearMatch[1] : "",
      weapon: weaponMatch && codex.exclusiveWeaponLevels.includes(Number(weaponMatch[1])) ? weaponMatch[1] : ""
    };
    if (existing) Object.assign(existing, Object.fromEntries(
      Object.entries(heroData).filter(([, value]) => value !== "")
    ));
    else {
      const emptySlot = detectedHeroes.find(item => !item.name);
      if (emptySlot) Object.assign(emptySlot, heroData);
      else detectedHeroes.push(heroData);
    }
  });
}

function clampRect(rect, width, height) {
  const x = Math.max(0, Math.min(width - 1, Math.round(rect.x)));
  const y = Math.max(0, Math.min(height - 1, Math.round(rect.y)));
  const w = Math.max(1, Math.min(width - x, Math.round(rect.w)));
  const h = Math.max(1, Math.min(height - y, Math.round(rect.h)));
  return { x, y, w, h };
}

function averageRgbInRect(ctx, rect) {
  const { x, y, w, h } = rect;
  const data = ctx.getImageData(x, y, w, h).data;
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let index = 0; index < data.length; index += 4) {
    r += data[index];
    g += data[index + 1];
    b += data[index + 2];
    count++;
  }
  if (!count) return { r: 0, g: 0, b: 0, luma: 0, saturation: 0, hue: 0 };
  r /= count;
  g /= count;
  b /= count;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  const saturation = max ? (delta / max) * 100 : 0;
  let hue = 0;
  if (delta > 0) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  return { r, g, b, luma, saturation, hue };
}

function classifyColorTier(avg) {
  const { r, g, b, hue, saturation, luma } = avg;
  if (saturation < 10 && luma < 48) return null;
  if (r > 140 && g < 95 && b < 95) return { rank: "red", charmLevel: 21, confidence: 80 };
  if (hue >= 20 && hue <= 55 && r > 130 && g > 85) return { rank: "gold", charmLevel: 17, confidence: 75 };
  if (hue >= 255 && hue <= 325 && saturation > 18) return { rank: "purple", charmLevel: 13, confidence: 70 };
  if (hue >= 180 && hue <= 248 && saturation > 18) return { rank: "blue", charmLevel: 9, confidence: 65 };
  if (hue >= 70 && hue <= 170 && saturation > 12) return { rank: "green", charmLevel: 5, confidence: 60 };
  if (r > g && r > b && luma > 105) return { rank: "gold", charmLevel: 16, confidence: 52 };
  return null;
}

function estimateSlotStars(ctx, rect) {
  const starRect = clampRect({
    x: rect.x + rect.w * 0.16,
    y: rect.y + rect.h * 0.78,
    w: rect.w * 0.68,
    h: rect.h * 0.2
  }, ctx.canvas.width, ctx.canvas.height);
  const segmentWidth = Math.max(1, Math.floor(starRect.w / 3));
  let stars = 0;
  for (let index = 0; index < 3; index++) {
    const sampleRect = clampRect({
      x: starRect.x + index * segmentWidth,
      y: starRect.y,
      w: segmentWidth,
      h: starRect.h
    }, ctx.canvas.width, ctx.canvas.height);
    const avg = averageRgbInRect(ctx, sampleRect);
    if (avg.r > 150 && avg.g > 110 && avg.b < 120 && avg.saturation > 18) stars++;
  }
  return stars;
}

function mapRankWithStars(rank, stars) {
  if (!rank) return "";
  if ((rank === "purple" || rank === "gold") && stars > 0) {
    return `${rank}${Math.min(3, stars)}`;
  }
  return rank;
}

function detectHeroStarsFromCanvas(ctx) {
  const band = clampRect({
    x: ctx.canvas.width * 0.2,
    y: ctx.canvas.height * 0.62,
    w: ctx.canvas.width * 0.6,
    h: ctx.canvas.height * 0.12
  }, ctx.canvas.width, ctx.canvas.height);
  const segmentWidth = Math.max(1, Math.floor(band.w / 5));
  let stars = 0;
  for (let index = 0; index < 5; index++) {
    const rect = clampRect({
      x: band.x + index * segmentWidth,
      y: band.y,
      w: segmentWidth,
      h: band.h
    }, ctx.canvas.width, ctx.canvas.height);
    const data = ctx.getImageData(rect.x, rect.y, rect.w, rect.h).data;
    let goldPixels = 0;
    let total = 0;
    for (let p = 0; p < data.length; p += 4) {
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      if (r > 160 && g > 115 && b < 125 && r > g && g > b) goldPixels++;
      total++;
    }
    if (total && goldPixels / total > 0.08) stars++;
  }
  return Math.max(0, Math.min(5, stars));
}

function upsertDetectedHero(name, patch, confidence = 55) {
  if (!name) return;
  let hero = detectedHeroes.find(entry => entry.name.toLocaleLowerCase() === name.toLocaleLowerCase());
  if (!hero) {
    hero = detectedHeroes.find(entry => !entry.name);
    if (!hero) {
      hero = { name: "", stars: "", gear: "", weapon: "" };
      detectedHeroes.push(hero);
    }
    hero.name = name;
  }
  ["stars", "gear", "weapon"].forEach(key => {
    if (!patch[key] || correctedHeroFields.has(`${hero.name}:${key}`)) return;
    hero[key] = String(patch[key]);
    detectedHeroConfidence[hero.name] ||= {};
    detectedHeroConfidence[hero.name][key] = confidence;
  });
}

async function enrichVisualDetections(item, rawText = "") {
  if (!item?.file || !(item.screenTypes || []).length) return;
  const normalizeHeading = text => String(text).normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .replace(/[łŁ]/g, "l").trim().toLowerCase();
  const profileHeadings = ["chief profile", "commander profile", normalizeHeading(t("scanMockProfile"))];
  const hasProfileHeading = String(rawText).split(/\r?\n/).some(line =>
    profileHeadings.includes(normalizeHeading(line)));
  const needsChiefVisual = hasProfileHeading && !item.screenTypes.includes("combat") &&
    (item.screenTypes.includes("chiefGear") || item.screenTypes.includes("charms"));
  const needsHeroVisual = item.screenTypes.includes("heroes");
  if (!needsChiefVisual && !needsHeroVisual) return;
  try {
    const image = await loadImageFromBlob(item.file);
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(image, 0, 0);

    if (needsChiefVisual) {
      CHIEF_PROFILE_SLOTS.forEach(slot => {
        const rect = clampRect({
          x: (slot.cx - 0.095) * canvas.width,
          y: (slot.cy - 0.085) * canvas.height,
          w: 0.19 * canvas.width,
          h: 0.17 * canvas.height
        }, canvas.width, canvas.height);
        const avg = averageRgbInRect(ctx, rect);
        const tier = classifyColorTier(avg);
        const stars = estimateSlotStars(ctx, rect);
        const rank = mapRankWithStars(tier?.rank, stars);
        if (rank) {
          resolveDetectedFieldMerge(`chiefGearSlot${slot.slot}`, rank, {
            confidence: Math.min(92, (tier?.confidence || 55) + stars * 6),
            sourceImageName: item.name,
            rawToken: `visual:slot-${slot.slot}`
          });
        }
        const socketBase = slot.side === "left" ? 1 : 4;
        for (let socket = 0; socket < 3; socket++) {
          const charmRect = clampRect({
            x: rect.x + rect.w * (0.18 + socket * 0.24),
            y: rect.y + rect.h * 0.92,
            w: rect.w * 0.18,
            h: rect.h * 0.12
          }, canvas.width, canvas.height);
          const charmTier = classifyColorTier(averageRgbInRect(ctx, charmRect));
          if (!charmTier) continue;
          const field = `ch_${slot.troop}_${socketBase + socket}`;
          resolveDetectedFieldMerge(field, charmTier.charmLevel, {
            confidence: Math.min(90, charmTier.confidence + 8),
            sourceImageName: item.name,
            rawToken: `visual:${slot.troop}-${socketBase + socket}`
          });
        }
      });
    }

    if (needsHeroVisual) {
      const codexHeroes = window.KINGSHOT_CODEX?.heroes || [];
      const normalizedRaw = String(rawText).normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
      const heroName = codexHeroes.find(hero => normalizedRaw.includes(hero.name.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()))?.name || "";
      const stars = detectHeroStarsFromCanvas(ctx);
      if (heroName && stars >= 1) upsertDetectedHero(heroName, { stars: String(stars) }, 62);
      item.heroScreenData = {
        name: heroName,
        season: (rawText.match(/\bS([1-6])\b/i)?.[1] || ""),
        power: extractDecimalPattern(normalizeOcrLabelText(rawText), [
          "(?:hero\\s+power|power|moc)[^0-9]{0,20}(\\d[\\d,.]*)\\s*([KMB])?"
        ]),
        level: extractNumPattern(normalizeOcrLabelText(rawText), [
          "(?:level|poziom)[^0-9]{0,12}(\\d{1,3})"
        ]),
        escorts: extractNumPattern(normalizeOcrLabelText(rawText), [
          "(?:escorts?|eskorty)[^0-9]{0,16}(\\d[\\d,.]*)"
        ]),
        troopCapacity: extractNumPattern(normalizeOcrLabelText(rawText), [
          "(?:troop\\s*capacity|liczebnosc\\s*oddzialow)[^0-9]{0,16}(\\d[\\d,.]*)"
        ]),
        stars
      };
    }
  } catch {
    /* Visual OCR enrichment is best-effort only. */
  }
}

function parseKingshotScreenshot(raw, item) {
  const dataBefore = { ...detectedData };
  const txt = raw.split("\n").join(" ");
  const normalized = normalizeOcrLabelText(txt);
  const low = normalized.toLowerCase();
  const statLabels = {
    InfantryAttack: ["infantry attack", "infantry atk", "infantry +attack", "atak piechoty"],
    InfantryDefense: ["infantry defense", "infantry defence", "infantry +defense", "obrona piechoty"],
    InfantryHealth: ["infantry health", "infantry hp", "zdrowie piechoty"],
    InfantryLethality: ["infantry lethality", "lethality infantry", "zabojczosc piechoty"],
    CavalryAttack: ["cavalry attack", "cavalry atk", "cavalry +attack", "atak kawalerii"],
    CavalryDefense: ["cavalry defense", "cavalry defence", "defense cavalry", "obrona kawalerii"],
    CavalryHealth: ["cavalry health", "cavalry hp", "zdrowie kawalerii"],
    CavalryLethality: ["cavalry lethality", "lethality cavalry", "zabojczosc kawalerii"],
    ArcherAttack: ["archer attack", "archer atk", "archer +attack", "marksman attack", "atak lucznikow"],
    ArcherDefense: ["archer defense", "archer defence", "archer +defense", "marksman defense", "marksman defence", "obrona lucznikow"],
    ArcherHealth: ["archer health", "archer hp", "marksman health", "zdrowie lucznikow"],
    ArcherLethality: ["archer lethality", "lethality archer", "marksman lethality", "zabojczosc lucznikow"],
    AvailableMarches: [
      "available troop deployments", "available marches", "marches available", "available dispatches",
      "dostepne wyslanie oddzialow", "dostepne wyslania oddzialow", "dostepne wysylania oddzialow"
    ],
    HealingSpeed: ["healing speed", "healing speed bonus", "predkosc leczenia"],
    TrainingSpeed: ["training speed", "troop training speed", "predkosc szkolenia"],
    TeamAttack: ["team attack", "squad attack", "troop attack", "attack team", "atak druzyny", "atak zespolu"],
    TeamDefense: ["team defense", "team defence", "squad defense", "squad defence", "obrona druzyny", "obrona zespolu"],
    TeamLethality: ["team lethality", "squad lethality", "zabojczosc druzyny", "zabojczosc zespolu"],
    TrainingCapacity: ["max. training capacity", "max training capacity", "maximum training capacity", "maks. liczba szkolen", "maks liczba szkolen"],
    MarchSpeed: ["march speed", "march speed boost", "przyspieszenie marszu"]
  };
  Object.entries(COMBAT_STAT_LABELS).forEach(([key, labelKey]) => {
    const label = t(labelKey);
    if (label && label !== labelKey) statLabels[key] = [label, ...(statLabels[key] || [])];
  });
  Object.entries(LATIN_STAT_ALIASES).forEach(([key, aliases]) => {
    statLabels[key] = [...aliases, ...(statLabels[key] || [])];
  });
  detectedStats = { ...detectedStats, ...extractLabeledStats(normalized, statLabels) };
  Object.entries(detectedStats).forEach(([key, value]) => {
    if (Object.prototype.hasOwnProperty.call(COMBAT_STAT_LABELS, key)) detectedData[key] = value;
  });
  if (detectedStats.AvailableMarches !== undefined) detectedData.mCap = Math.round(detectedStats.AvailableMarches);
  if (detectedStats.HealingSpeed !== undefined) detectedData.hSpeed = detectedStats.HealingSpeed;
  if (detectedStats.TrainingSpeed !== undefined) detectedData.trSpeed = detectedStats.TrainingSpeed;
  collectDetectedHeroes(raw);

  const power = extractDecimalPattern(normalized, ["(?:power|might|potega|moc)[^0-9]{0,18}(\\d[\\d,.]*)\\s*m?"]);
  const vip = extractNumPattern(normalized, ["(?:vip(?:\\s*(?:level|poziom))?|poziom\\s*vip)[^0-9]{0,10}(\\d{1,2})"]);
  const troopCount = extractNumPattern(normalized, ["(?:troops?(?!\\s+tier)|units|soldiers|wojska|wojsko|jednostki|zolnierze)[^0-9]{0,18}(\\d[\\d,.]*)"]);
  const wounded = extractNumPattern(normalized, ["(?:wounded|ranni|rannych)[^0-9]{0,18}(\\d[\\d,.]*)"]);
  const tier = normalized.match(/(?:(?:main|glowny)\s+)?(?:troop\s+|unit\s+|wojska\s+)?tier[^0-9]{0,10}(?:t)?(8|9|10|11)\b/i) ||
    normalized.match(/(?:poziom\s+wojsk|tier\s+wojsk)[^0-9]{0,10}(?:t)?(8|9|10|11)\b/i) ||
    normalized.match(/\bt(?:8|9|10|11)\b/i);
  if (power !== null) detectedData.audPower = power;
  if (vip !== null && vip <= 12) detectedData.audVip = vip;
  if (troopCount !== null) detectedData.trCount = troopCount;
  if (wounded !== null) detectedData.wTotal = wounded;
  if (tier) detectedData.audTier = "T" + (tier[1] || tier[0].slice(1));

  // 1. Governor Charms / Governor Gear
  if (low.includes("charm") || low.includes("chief gear") || low.includes("klejnot") || low.includes("talizman") ||
      low.includes("governor") || low.includes("guide") || low.includes("design") ||
      low.includes("satin") || low.includes("satyna") || low.includes("sekret") || low.includes("alloy") ||
      low.includes("polish") || low.includes("polerski") || low.includes("stop") ||
      low.includes("projekt") || low.includes("przewodnik") || low.includes("widget")) {
    item.type = t("scanTypeGovernor");
    const charmTroops = [
      ["inf", "(?:infantry|piechot\\w*)"],
      ["arc", "(?:archers?|lucznik\\w*)"],
      ["cav", "(?:cavalry|kawaler\\w*)"]
    ];
    charmTroops.forEach(([key, troopPattern]) => {
      const match = normalized.match(new RegExp("\\b" + troopPattern +
        "\\s+charms?\\s*(?:slot\\s*)?([1-6])[^0-9]{0,8}(?:level|lvl|lv\\.?)?\\s*(\\d{1,2})\\b", "i"));
      if (match && Number(match[2]) >= 1 && Number(match[2]) <= 22) {
        detectedData[`ch_${key}_${match[1]}`] = Number(match[2]);
      }
    });
    const guides = extractNumPattern(normalized, ["charm\\s*guide[s]?[^0-9]{0,15}(\\d[\\d,.]*)", "guide[s]?[^0-9]{0,10}(\\d[\\d,.]*)", "przewodnik[iow]*[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const designs = extractNumPattern(normalized, ["charm\\s*designs?[^0-9]{0,15}(\\d[\\d,.]*)", "\\bdesigns\\b[^0-9]{0,10}(\\d[\\d,.]*)", "projekt[yow]*\\b(?!\\s+konstrukcyjne)[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const satin = extractNumPattern(normalized, ["satin[^0-9]{0,15}(\\d[\\d,.]*)", "satyna[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const threads = extractNumPattern(normalized, ["thread[s]?[^0-9]{0,15}(\\d[\\d,.]*)", "gilded[^0-9]{0,15}(\\d[\\d,.]*)", "nici[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const vision = extractNumPattern(normalized, ["vision[^0-9]{0,15}(\\d[\\d,.]*)", "artisan[^0-9]{0,15}(\\d[\\d,.]*)", "wizja[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const alloy = extractNumPattern(normalized, ["alloy[^0-9]{0,15}(\\d[\\d,.]*)", "\\bstop\\b[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const polish = extractNumPattern(normalized, ["polish[^0-9]{0,15}(\\d[\\d,.]*)", "plyn\\s+polerski[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const designPlans = extractNumPattern(normalized, ["design\\s*plans?[^0-9]{0,15}(\\d[\\d,.]*)", "projekty?\\s+konstrukcyjne[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const widgets = extractNumPattern(normalized, ["widgets?[^0-9]{0,15}(\\d[\\d,.]*)"]);
    if (guides !== null) detectedData.cGuides = guides;
    if (designs !== null) detectedData.cDesigns = designs;
    if (satin !== null) detectedData.ggSatin = satin;
    if (threads !== null) detectedData.ggThreads = threads;
    if (vision !== null) detectedData.ggVision = vision;
    if (alloy !== null) detectedData.inventoryAlloy = alloy;
    if (polish !== null) detectedData.inventoryPolish = polish;
    if (designPlans !== null) detectedData.inventoryDesignPlans = designPlans;
    if (widgets !== null) detectedData.widOwned = widgets;
    if (widgets !== null) detectedData.kWidget = widgets;
    const currentRankOptions = Array.from(document.getElementById("chiefGearSlot1")?.options || [])
      .map(option => option.value).filter(Boolean);
    const rankAlternation = currentRankOptions.slice().sort((a, b) => b.length - a.length).join("|");
    if (rankAlternation && /chief\s+gear|governor\s+gear/i.test(low)) {
      for (let slot = 1; slot <= 6; slot++) {
        const match = low.match(new RegExp("(?:chief|governor)\\s+gear\\s+(?:slot\\s*)?" + slot +
          "[^a-z]{0,12}(" + rankAlternation + ")\\b", "i"));
        if (match) detectedData[`chiefGearSlot${slot}`] = match[1];
      }
    }
  }

  // 2. Hero Gear & Mastery
  if (low.includes("mastery") || low.includes("mistrzostwo") || low.includes("forge") || low.includes("hammer") ||
      low.includes("kowal") || low.includes("mithril") || low.includes("lethality") ||
      low.includes("expedition") || low.includes("bohater") || low.includes("infantry") ||
      low.includes("archer") || low.includes("cavalry") || low.includes("piechot") ||
      low.includes("lucznik") || low.includes("kawaler")) {
    item.type = t("scanTypeHero");
    const mastVal = extractNumPattern(normalized, ["(?:mastery|mistrzostwo)[^0-9]{0,10}(\\d{1,2})"]);
    const hammers = extractNumPattern(normalized, ["hammer[s]?[^0-9]{0,15}(\\d[\\d,.]*)", "forgehammer[s]?[^0-9]{0,15}(\\d[\\d,.]*)", "mlot(?:ki)?[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const mithril = extractNumPattern(txt, ["mithril[^0-9]{0,15}(\\d[\\d,.]*)"]);

    if (low.includes("infantry") || low.includes("piechot")) {
      const chest = extractExplicitGearLevel(low, "chest");
      const gloves = extractExplicitGearLevel(low, "gloves");
      const helmet = extractExplicitGearLevel(low, "helmet");
      const boots = extractExplicitGearLevel(low, "boots");
      if (chest !== null) detectedData.infC = chest;
      if (gloves !== null) detectedData.infG = gloves;
      if (helmet !== null) detectedData.infH = helmet;
      if (boots !== null) detectedData.infB = boots;
      if (mastVal) detectedData.infM = mastVal;
    } else if (low.includes("archer") || low.includes("lucznik")) {
      const helmet = extractExplicitGearLevel(low, "helmet");
      const boots = extractExplicitGearLevel(low, "boots");
      const chest = extractExplicitGearLevel(low, "chest");
      const gloves = extractExplicitGearLevel(low, "gloves");
      if (helmet !== null) detectedData.arcH = helmet;
      if (boots !== null) detectedData.arcB = boots;
      if (chest !== null) detectedData.arcC = chest;
      if (gloves !== null) detectedData.arcG = gloves;
      if (mastVal) detectedData.arcM = mastVal;
    } else if (low.includes("cavalry") || low.includes("kawaler")) {
      const helmet = extractExplicitGearLevel(low, "helmet");
      const boots = extractExplicitGearLevel(low, "boots");
      const chest = extractExplicitGearLevel(low, "chest");
      const gloves = extractExplicitGearLevel(low, "gloves");
      if (helmet !== null) detectedData.cavH = helmet;
      if (boots !== null) detectedData.cavB = boots;
      if (chest !== null) detectedData.cavC = chest;
      if (gloves !== null) detectedData.cavG = gloves;
      if (mastVal) detectedData.cavM = mastVal;
    }
    if (hammers !== null) {
      detectedData.budHam = hammers;
      detectedData.kHammer = hammers;
    }
    if (mithril !== null) {
      detectedData.budMit = mithril;
      detectedData.kMithril = mithril;
    }
  }

  // 3. Backpack Speedups & Materials
  const sp1m = extractNumPattern(normalized, ["1\\s*(?:m(?:in)?|minut[aey]?)[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const sp5m = extractNumPattern(normalized, ["5\\s*(?:m(?:in)?|minut[aey]?)[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const sp1h = extractNumPattern(normalized, ["1\\s*(?:h(?:our|r)?|godzin[aey]?)[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const sp3h = extractNumPattern(normalized, ["3\\s*(?:h(?:our|r)?|godzin[aey]?)[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const sp8h = extractNumPattern(normalized, ["8\\s*(?:h(?:our|r)?|godzin[aey]?)[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const sp24h = extractNumPattern(normalized, ["24\\s*(?:h(?:our|r)?|godzin[aey]?)[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const tg = extractNumPattern(normalized, ["(?<!tempered )truegold(?!\\s*dust)[^0-9]{0,15}(\\d[\\d,.]*)", "(?<!tempered )fire\\s*crystal(?!\\s*dust)[^0-9]{0,15}(\\d[\\d,.]*)"]);
  const ttg = extractNumPattern(normalized, ["tempered\\s*(?:truegold|tg|fire\\s*crystal)[^0-9]{0,15}(\\d[\\d,.]*)"]);
  const dust = extractNumPattern(normalized, ["truegold\\s*dust[^0-9]{0,15}(\\d[\\d,.]*)", "dust[^0-9]{0,15}(\\d[\\d,.]*)"]);
  const essence = extractNumPattern(normalized, ["essence[^0-9]{0,15}(\\d[\\d,.]*)", "esencj[aei][^0-9]{0,15}(\\d[\\d,.]*)"]);
  const epic = extractNumPattern(normalized, ["epic\\s*(?:shards?|fragments?)[^0-9]{0,15}(\\d[\\d,.]*)"]);
  const shards = extractNumPattern(normalized, ["mythic[^0-9]{0,15}(\\d[\\d,.]*)", "shard[s]?[^0-9]{0,15}(\\d[\\d,.]*)", "odlamk[iy][^0-9]{0,15}(\\d[\\d,.]*)"]);

  if (sp1m !== null || sp5m !== null || sp1h !== null || sp3h !== null || sp8h !== null || sp24h !== null) {
    item.type = t("scanTypeBackpack");
    if (sp1m !== null) detectedData.sp1m = sp1m;
    if (sp5m !== null) detectedData.sp5m = sp5m;
    if (sp1h !== null) detectedData.sp1h = sp1h;
    if (sp3h !== null) detectedData.sp3h = sp3h;
    if (sp8h !== null) detectedData.sp8h = sp8h;
    if (sp24h !== null) detectedData.sp24h = sp24h;
  }
  if (tg !== null) { detectedData.tgOwned = tg; detectedData.kTg = tg; }
  if (ttg !== null) { detectedData.ttgOwned = ttg; detectedData.kTtg = ttg; }
  if (dust !== null) detectedData.kDust = dust;
  if (essence !== null) detectedData.kEssence = essence;
  if (epic !== null) detectedData.kEpic = epic;
  if (shards !== null) { detectedData.shOwned = shards; detectedData.kMythic = shards; }
  item.screenTypes = classifyScreenshot(raw);
  item.screenType = item.screenTypes[0] || "";
  item.numericTokens = extractOcrNumericTokens(raw);
  item.showNumericTokens = containsNonLatinScript(raw) ||
    !Object.keys(detectedData).some(key => detectedData[key] !== dataBefore[key]);
}

const DETECTED_FIELD_KEYS = new Set([
  "audPower", "audVip", "audTier", "trCount", "wTotal", "mCap",
  "hSpeed", "trSpeed",
  ...Object.keys(COMBAT_STAT_LABELS),
  "inventoryAlloy", "inventoryPolish", "inventoryDesignPlans", "widOwned",
  "infC", "infG", "infH", "infB", "infM", "infMi",
  "arcH", "arcB", "arcC", "arcG", "arcM", "arcMi",
  "cavH", "cavB", "cavC", "cavG", "cavM", "cavMi",
  "chiefGearSlot1", "chiefGearSlot2", "chiefGearSlot3",
  "chiefGearSlot4", "chiefGearSlot5", "chiefGearSlot6",
  "budHam", "budMit",
  "ch_inf_1", "ch_inf_2", "ch_inf_3", "ch_inf_4", "ch_inf_5", "ch_inf_6",
  "ch_arc_1", "ch_arc_2", "ch_arc_3", "ch_arc_4", "ch_arc_5", "ch_arc_6",
  "ch_cav_1", "ch_cav_2", "ch_cav_3", "ch_cav_4", "ch_cav_5", "ch_cav_6",
  "cGuides", "cDesigns", "cSecrets",
  "ggSatin", "ggThreads", "ggVision",
  "sp1m", "sp5m", "sp1h", "sp3h", "sp8h", "sp24h",
  "tgOwned", "ttgOwned", "shOwned", "petFood", "petMarks", "petMedals",
  "kTg", "kTtg", "kDust", "kMythic", "kEpic", "kEssence", "kHammer", "kMithril", "kWidget"
]);

const SCAN_ASSIGNABLE_FIELDS = [
  "InfantryAttack", "InfantryDefense", "InfantryHealth", "InfantryLethality",
  "CavalryAttack", "CavalryDefense", "CavalryHealth", "CavalryLethality",
  "ArcherAttack", "ArcherDefense", "ArcherHealth", "ArcherLethality",
  "TeamAttack", "TeamDefense", "TeamLethality", "HealingSpeed", "TrainingSpeed",
  "TrainingCapacity", "MarchSpeed", "audPower", "audVip", "trCount", "wTotal",
  "mCap", "hSpeed", "trSpeed", "budHam", "budMit", "cGuides", "cDesigns",
  "ggSatin", "ggThreads", "ggVision", "inventoryAlloy", "inventoryPolish", "inventoryDesignPlans"
];

function getDetectedFieldLabel(fieldId) {
  if (COMBAT_STAT_LABELS[fieldId]) return t(COMBAT_STAT_LABELS[fieldId]);
  const inventoryLabels = {
    inventoryAlloy: "scanInventoryAlloy",
    inventoryPolish: "scanInventoryPolish",
    inventoryDesignPlans: "scanInventoryDesignPlans"
  };
  if (inventoryLabels[fieldId]) return t(inventoryLabels[fieldId]);
  const label = document.querySelector(`label[for="${fieldId}"]`) ||
    document.getElementById(fieldId)?.closest("div")?.querySelector("label");
  if (!label) return fieldId;
  return label.textContent.replace(/[:：]\s*$/, "").trim();
}

function renderDetectedFields() {
  const grid = document.getElementById("detectedFieldsGrid");
  if (!grid) return;
  const detectedTitle = document.getElementById("scanDetectedFieldsTitle");
  if (detectedTitle) detectedTitle.textContent = t(detectedIsDemo ? "scanDemoSampleData" : "scanDetectedFields");
  grid.replaceChildren();
  const statsGrid = document.getElementById("ocrStatsGrid");
  const statsBlock = document.getElementById("ocrStatsBlock");
  const statsTitle = document.getElementById("ocrStatsTitle");
  renderStatFocus();
  if (statsTitle) statsTitle.textContent = t(detectedIsDemo ? "scanDemoSampleData" : "ocrDetectedStats");
  if (statsGrid) {
    statsGrid.replaceChildren();
    Object.entries(detectedStats).forEach(([key, value]) => {
      const line = document.createElement("div");
      line.className = "ocr-stat-item";
      line.dataset.statKey = key;
      const label = document.createElement("span");
      label.textContent = t(COMBAT_STAT_LABELS[key] || key);
      const stat = document.createElement("strong");
      stat.textContent = value.toLocaleString(undefined, { maximumFractionDigits: 2 }) +
        (["AvailableMarches", "TrainingCapacity"].includes(key) ? "" : "%");
      line.append(label, stat);
      statsGrid.appendChild(line);
    });
    if (statsBlock) statsBlock.classList.toggle("hidden", Object.keys(detectedStats).length === 0);
  }
  const keys = Object.keys(detectedData).filter(k => DETECTED_FIELD_KEYS.has(k));
  updateScannerApplyState();
  grid.replaceChildren();
  if (keys.length === 0) {
    const empty = document.createElement("div");
    empty.className = "scanner-empty";
    empty.textContent = t("scanNoFields");
    grid.appendChild(empty);
    return;
  }
  keys.forEach(k => {
    const box = document.createElement("div");
    box.className = "scan-detected-field";
    const lbl = document.createElement("label");
    const inputId = `detected-${k}`;
    const provenance = detectedProvenance[k];
    const provenanceText = provenance?.sourceImageName ?
      `${provenance.sourceImageName}${provenance.rawToken ? ` · ${provenance.rawToken}` : ""}${Number.isFinite(provenance.confidence) ? ` · ${tf("scanConfidenceLabel", { confidence: provenance.confidence })}` : ""}` :
      "";
    lbl.htmlFor = inputId;
    lbl.textContent = getDetectedFieldLabel(k) + ":";
    if (provenanceText) lbl.title = provenanceText;
    let inp;
    const profileInput = document.getElementById(k);
    if (k.startsWith("chiefGearSlot") && profileInput instanceof HTMLSelectElement) {
      inp = document.createElement("select");
      Array.from(profileInput.options).forEach(option => {
        const copy = document.createElement("option");
        copy.value = option.value;
        copy.textContent = option.textContent;
        inp.appendChild(copy);
      });
    } else {
      inp = document.createElement("input");
      inp.type = k === "audTier" ? "text" : "number";
      if (inp.type === "number") {
        inp.inputMode = "decimal";
        inp.min = "0";
        inp.max = "1000000000000";
        inp.step = "any";
        if (k === "audVip") {
          inp.min = "1";
          inp.max = "12";
        }
      }
    }
    inp.id = inputId;
    inp.dataset.profileExclude = "true";
    inp.value = detectedData[k];
    if (provenanceText) inp.title = provenanceText;
    const confidence = document.createElement("small");
    confidence.className = "ocr-confidence";
    confidence.dataset.confidenceFor = k;
    renderOcrConfidence(confidence, detectedConfidence[k], correctedDetectedFields.has(k));
    const handleDetectedFieldInput = () => {
      correctedDetectedFields.add(k);
      const parsedValue = Number(inp.value);
      if (STRING_DETECTED_KEYS.has(k)) detectedData[k] = inp.value.trim();
      else if (inp.value === "" || !Number.isFinite(parsedValue) || parsedValue < 0) delete detectedData[k];
      else detectedData[k] = parsedValue;
      if (COMBAT_STAT_LABELS[k]) {
        if (inp.value === "" || !Number.isFinite(parsedValue) || parsedValue < 0) delete detectedStats[k];
        else detectedStats[k] = parsedValue;
        const stat = statsGrid?.querySelector(`[data-stat-key="${k}"] strong`);
        if (stat) stat.textContent = Number.isFinite(parsedValue) && inp.value !== "" ?
          parsedValue.toLocaleString(undefined, { maximumFractionDigits: 2 }) +
            (["AvailableMarches", "TrainingCapacity"].includes(k) ? "" : "%") : "—";
      }
      updateFieldProvenance(k, provenance?.sourceImageName || "", "", null);
      renderOcrConfidence(confidence, detectedConfidence[k], true);
      refreshScannerDraftPreview();
    };
    inp.addEventListener("input", handleDetectedFieldInput);
    if (inp.tagName === "SELECT") inp.addEventListener("change", handleDetectedFieldInput);
    box.appendChild(lbl);
    box.appendChild(inp);
    box.appendChild(confidence);
    const source = document.createElement("small");
    source.className = "ocr-confidence ocr-provenance";
    source.textContent = provenanceText || "\u00a0";
    box.appendChild(source);
    if (inp.type === "number" && Number.isFinite(detectedConfidence[k]) && detectedConfidence[k] < 80) {
      const corrections = document.createElement("div");
      corrections.className = "ocr-corrections";
      [-1, 1].forEach(delta => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn-sm";
        button.dataset.ocrCorrection = String(delta);
        button.textContent = delta > 0 ? "+1" : "−1";
        button.setAttribute("aria-label", `${button.textContent} · ${getDetectedFieldLabel(k)}`);
        button.addEventListener("click", () => {
          if (inp.value === "") return;
          const value = Number(inp.value);
          const next = Math.round((value + delta) * 1000000) / 1000000;
          if (!Number.isFinite(value) || next < Number(inp.min) || next > Number(inp.max)) return;
          inp.value = String(next);
          inp.dispatchEvent(new Event("input", { bubbles: true }));
        });
        corrections.appendChild(button);
      });
      box.appendChild(corrections);
    } else if (inp.tagName === "SELECT" && /^chiefGearSlot[1-6]$/.test(k) &&
      Number.isFinite(detectedConfidence[k]) && detectedConfidence[k] < 80) {
      const corrections = document.createElement("div");
      corrections.className = "ocr-corrections";
      [-1, 1].forEach(delta => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn-sm";
        button.textContent = delta > 0 ? "+1" : "−1";
        button.setAttribute("aria-label", `${button.textContent} · ${getDetectedFieldLabel(k)}`);
        button.addEventListener("click", () => {
          const options = Array.from(inp.options).filter(option => option.value);
          if (!options.length) return;
          const currentIndex = options.findIndex(option => option.value === inp.value);
          const safeIndex = currentIndex < 0 ? 0 : currentIndex;
          const nextIndex = Math.max(0, Math.min(options.length - 1, safeIndex + delta));
          inp.value = options[nextIndex].value;
          inp.dispatchEvent(new Event("change", { bubbles: true }));
        });
        corrections.appendChild(button);
      });
      box.appendChild(corrections);
    }
    grid.appendChild(box);
  });
}

function applyDetectedData() {
  let count = 0;
  for (const [k, v] of Object.entries(detectedData)) {
    const el = document.getElementById(k);
    if (el) {
      el.value = v;
      count++;
    }
    if (el && typeof markAdvisorHealField === "function") markAdvisorHealField(k);
  }
  if (count > 0) {
    document.getElementById("manualProfileEditor")?.classList.remove("hidden");
    setProfileMode("user");
    if (typeof calcTop3Gear === "function") calcTop3Gear();
    if (typeof calcGovCharms === "function") calcGovCharms();
    if (typeof calcGovGear === "function") calcGovGear();
    if (typeof calcBag === "function") calcBag();
    if (typeof calcKvk === "function") calcKvk();
    if (typeof calcTruegold === "function") calcTruegold();
    if (typeof calcTroops === "function") calcTroops();
    if (typeof calcHeal === "function") calcHeal();
    if (typeof calcMarch === "function") calcMarch();
    if (typeof runFullAudit === "function") runFullAudit();
    if (typeof saveProfileManual === "function") saveProfileManual();
  }
  const status = document.getElementById("ocrStatusText");
  if (status) status.textContent = tf("scanApplied", { count });
}

function normalizeTacticalSnapshot(snapshot) {
  if (!snapshot || snapshot.version !== 1 || snapshot.verified !== true ||
      !snapshot.fields || typeof snapshot.fields !== "object" || Array.isArray(snapshot.fields) ||
      !Array.isArray(snapshot.heroes) || snapshot.heroes.length > 30) return null;
  const fields = {};
  Object.entries(snapshot.fields).forEach(([key, value]) => {
    if (!DETECTED_FIELD_KEYS.has(key)) return;
    if (STRING_DETECTED_KEYS.has(key) && typeof value === "string" && value.length <= 12 &&
        (key !== "audTier" || /^T(?:8|9|10|11)$/.test(value)) &&
        (!key.startsWith("chiefGearSlot") || window.KINGSHOT_CODEX?.chiefGearRanks.includes(value))) fields[key] = value;
    else if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1e12) fields[key] = value;
  });
  const heroes = snapshot.heroes.filter(hero => hero && typeof hero === "object")
    .slice(0, 30).map(hero => ({
      name: typeof hero.name === "string" ? hero.name.slice(0, 40) : "",
      stars: typeof hero.stars === "string" && /^[1-5]$/.test(hero.stars) ? hero.stars : "",
      gear: typeof hero.gear === "string" && /^\d{1,3}$/.test(hero.gear) ? hero.gear : "",
      weapon: typeof hero.weapon === "string" && /^(?:[0-9]|10)$/.test(hero.weapon) ? hero.weapon : ""
    }));
  const marchMode = ["bear", "bear_pure", "pvp", "def", "cj", "custom"].includes(snapshot.marchMode) ?
    snapshot.marchMode : "";
  const customFormation = Array.isArray(snapshot.customFormation) && snapshot.customFormation.length === 3 &&
    snapshot.customFormation.every(value => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1000) ?
    snapshot.customFormation : null;
  const provenance = Object.fromEntries(Object.entries(snapshot.provenance || {}).filter(([key, value]) => {
    if (!DETECTED_FIELD_KEYS.has(key) || !value || typeof value !== "object") return false;
    const sourceImageName = typeof value.sourceImageName === "string" ? value.sourceImageName.slice(0, 120) : "";
    const rawToken = typeof value.rawToken === "string" ? value.rawToken.slice(0, 120) : "";
    const confidence = Number.isFinite(value.confidence) ? Math.max(0, Math.min(100, Math.round(value.confidence))) : null;
    snapshot.provenance[key] = { sourceImageName, rawToken, confidence };
    return true;
  }).map(([key]) => [key, snapshot.provenance[key]]));
  return {
    version: 1,
    verified: true,
    demo: snapshot.demo === true,
    savedAt: typeof snapshot.savedAt === "string" ? snapshot.savedAt : "",
    fields,
    heroes,
    provenance,
    marchMode,
    customFormation,
    goal: ["bear", "solo", "hybrid", "arena", "garrison"].includes(snapshot.goal) ? snapshot.goal : ""
  };
}

function readTacticalSnapshot(storageKey = TACTICAL_SNAPSHOT_KEY) {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw || raw.length > 100000) return null;
    return normalizeTacticalSnapshot(JSON.parse(raw));
  } catch {
    return null;
  }
}

function persistTacticalSnapshot(demo = false) {
  const previousSnapshot = readTacticalSnapshot();
  const fields = {};
  Object.entries(detectedData).forEach(([key, value]) => {
    if (!DETECTED_FIELD_KEYS.has(key)) return;
    if (STRING_DETECTED_KEYS.has(key) && typeof value === "string" && value.length <= 12 &&
        (key !== "audTier" || /^T(?:8|9|10|11)$/.test(value)) &&
        (!key.startsWith("chiefGearSlot") || window.KINGSHOT_CODEX?.chiefGearRanks.includes(value))) fields[key] = value;
    else if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1e12) fields[key] = value;
  });
  const heroes = detectedHeroes.slice(0, 30).map(hero => ({
    name: String(hero.name || "").trim().slice(0, 40),
    stars: /^[1-5]$/.test(String(hero.stars || "")) ? String(hero.stars) : "",
    gear: /^\d{1,3}$/.test(String(hero.gear || "")) ? String(hero.gear) : "",
    weapon: /^(?:[0-9]|10)$/.test(String(hero.weapon || "")) ? String(hero.weapon) : ""
  })).filter(hero => hero.name || hero.stars || hero.gear || hero.weapon);
  const snapshot = {
    version: 1,
    verified: true,
    demo,
    savedAt: new Date().toISOString(),
    marchMode: document.getElementById("mMode")?.value || "",
    customFormation: document.getElementById("mMode")?.value === "custom" ?
      ["custInf", "custCav", "custArc"].map(id => Number(document.getElementById(id)?.value)) : null,
    goal: document.querySelector("[data-tactical-mode][aria-pressed='true']")?.dataset.tacticalMode || "",
    fields,
    provenance: { ...detectedProvenance },
    heroes
  };
  try {
    if (demo) {
      localStorage.removeItem(TACTICAL_PREVIOUS_SNAPSHOT_KEY);
    } else if (previousSnapshot && !previousSnapshot.demo) {
      localStorage.setItem(TACTICAL_PREVIOUS_SNAPSHOT_KEY, JSON.stringify(previousSnapshot));
    }
    localStorage.setItem(TACTICAL_SNAPSHOT_KEY, JSON.stringify(snapshot));
    window.UnifiedAdvisor?.compareSnapshot(null, null);
    renderAccountProgressDelta();
    return true;
  } catch {
    return false;
  }
}

function renderAccountProgressDelta() {
  const section = document.getElementById("accountProgressComparison");
  const target = document.getElementById("accountProgressDeltas");
  if (!section || !target) return;
  const current = readTacticalSnapshot();
  const previous = readTacticalSnapshot(TACTICAL_PREVIOUS_SNAPSHOT_KEY);
  if (!current || current.demo || !previous || previous.demo) {
    section.classList.add("hidden");
    target.replaceChildren();
    return;
  }

  const groups = [
    ["accountProgressCombat", Object.keys(COMBAT_STAT_LABELS)],
    ["accountProgressHeroes", []],
    ["accountProgressChiefGear", Array.from({ length: 6 }, (_, index) => `chiefGearSlot${index + 1}`)],
    ["accountProgressCharms", [...new Set([...Object.keys(previous.fields), ...Object.keys(current.fields)])]
      .filter(key => /^ch_(?:inf|arc|cav)_\d+$/.test(key))],
    ["accountProgressBackpack", [...new Set([...Object.keys(previous.fields), ...Object.keys(current.fields)])].filter(key =>
      /^(?:inventory|budHam$|budMit$|cGuides$|cDesigns$|cSecrets$|ggSatin$|ggThreads$|ggVision$|sp(?:1m|5m|1h|3h|8h|24h)$|tgOwned$|ttgOwned$|shOwned$|petFood$|petMarks$|petMedals$|k(?:Tg|Ttg|Dust|Mythic|Epic|Essence|Hammer|Mithril|Widget)$)/.test(key))]
  ];
  const formatValue = (value, key) => {
    if (value === undefined || value === null || value === "") return t("accountProgressNotRecorded");
    const numeric = typeof value === "number" ? value : Number(value);
    const formatted = Number.isFinite(numeric) && value !== "" ?
      numeric.toLocaleString(currentLang, { maximumFractionDigits: 2 }) : String(value);
    return COMBAT_STAT_LABELS[key] ? `${formatted}%` : formatted;
  };
  const row = (label, before, after, key = "") => {
    const item = document.createElement("div");
    item.className = "account-progress-delta";
    const name = document.createElement("span");
    name.textContent = label;
    const values = document.createElement("strong");
    values.className = "tabular-nums";
    values.textContent = `${formatValue(before, key)} → ${formatValue(after, key)}`;
    item.append(name, values);
    return item;
  };
  const output = document.createDocumentFragment();
  groups.forEach(([titleKey, keys]) => {
    const entries = [];
    if (titleKey === "accountProgressHeroes") {
      const oldHeroes = new Map(previous.heroes.filter(hero => hero.name)
        .map(hero => [hero.name.toLocaleLowerCase(), hero]));
      current.heroes.filter(hero => hero.name).forEach(hero => {
        const before = oldHeroes.get(hero.name.toLocaleLowerCase());
        if (!before) return;
        const changes = ["stars", "gear", "weapon"].filter(key => before[key] !== hero[key]);
        if (changes.length) entries.push(row(
          hero.name,
          changes.map(key => `${t(`accountProgressHero${key[0].toUpperCase()}${key.slice(1)}`)} ${formatValue(before[key])}`).join(" · "),
          changes.map(key => `${t(`accountProgressHero${key[0].toUpperCase()}${key.slice(1)}`)} ${formatValue(hero[key])}`).join(" · ")
        ));
      });
    } else {
      keys.forEach(key => {
        const before = previous.fields[key];
        const after = current.fields[key];
        if (before === undefined && after === undefined || before === after) return;
        entries.push(row(getDetectedFieldLabel(key), before, after, key));
      });
    }
    if (!entries.length) return;
    const group = document.createElement("section");
    group.className = "account-progress-group";
    const heading = document.createElement("h4");
    heading.textContent = t(titleKey);
    group.append(heading, ...entries);
    output.appendChild(group);
  });
  if (!output.childElementCount) {
    const empty = document.createElement("p");
    empty.textContent = t("accountProgressNoChanges");
    output.appendChild(empty);
  }
  target.replaceChildren(output);
  section.classList.remove("hidden");
}

function renderHeroFields() {
  const container = document.getElementById("detectedHeroFields");
  if (!container) return;
  while (detectedHeroes.length < 3) detectedHeroes.push({ name: "", stars: "", gear: "", weapon: "" });
  container.replaceChildren();
  detectedHeroes.forEach((hero, index) => {
    const row = document.createElement("div");
    row.className = "scanner-hero-row";
    const fields = [
      ["name", "scanHeroName", "text", ""],
      ["stars", "scanHeroStars", "number", "1"],
      ["gear", "scanHeroGear", "number", "0"],
      ["weapon", "scanHeroWeapon", "number", "0"]
    ];
    fields.forEach(([key, labelKey, type, min]) => {
      const wrapper = document.createElement("div");
      const label = document.createElement("label");
      const input = document.createElement("input");
      const id = `scanHero${index}${key}`;
      label.htmlFor = id;
      label.textContent = t(labelKey);
      input.id = id;
      input.dataset.profileExclude = "true";
      input.type = type;
      input.value = hero[key] || "";
      if (type === "number") {
        input.inputMode = "numeric";
        input.min = min;
        input.max = key === "stars" ? "5" : key === "weapon" ? "10" : "100";
        input.step = "1";
      } else {
        input.maxLength = 40;
      }
      input.addEventListener("input", () => {
        const value = input.value.trim();
        if (type === "number" && value !== "" &&
            (!Number.isInteger(Number(value)) || Number(value) < Number(input.min) || Number(value) > Number(input.max))) return;
        detectedHeroes[index][key] = value;
        if (key === "name") renderHeroRoster();
        const confidenceKey = `${detectedHeroes[index].name}:${key}`;
        correctedHeroFields.add(confidenceKey);
        renderOcrConfidence(confidence, detectedHeroConfidence[detectedHeroes[index].name]?.[key], true);
        refreshScannerDraftPreview();
      });
      const confidence = document.createElement("small");
      confidence.className = "ocr-confidence";
      confidence.dataset.confidenceFor = `hero-${index}-${key}`;
      renderOcrConfidence(confidence, detectedHeroConfidence[hero.name]?.[key],
        correctedHeroFields.has(`${hero.name}:${key}`));
      wrapper.append(label, input, confidence);
      row.appendChild(wrapper);
    });
    container.appendChild(row);
  });
}

function renderHeroRoster() {
  const target = document.getElementById("scanHeroRoster");
  const details = document.getElementById("scanRosterDetails");
  if (!target || !details || !window.KINGSHOT_CODEX) return;
  target.replaceChildren();
  details.replaceChildren();
  window.KINGSHOT_CODEX.heroes.forEach(entry => {
    const hero = detectedHeroes.find(item => item.name.toLocaleLowerCase() === entry.name.toLocaleLowerCase());
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn-sm";
    button.textContent = entry.name;
    button.setAttribute("aria-pressed", String(Boolean(hero)));
    button.addEventListener("click", () => {
      if (detectedIsDemo) {
        detectedData = {};
        detectedStats = {};
        detectedHeroes = [{ name: entry.name, stars: "", gear: "", weapon: "" }];
        rosterSelections.clear();
        rosterSelections.add(entry.name);
      } else if (hero) {
        detectedHeroes = detectedHeroes.filter(item => item !== hero);
        rosterSelections.delete(entry.name);
      } else {
        if (detectedHeroes.filter(item => item.name).length >= 30) return;
        const empty = detectedHeroes.find(item => !item.name);
        const selected = { name: entry.name, stars: "", gear: "", weapon: "" };
        if (empty) Object.assign(empty, selected);
        else detectedHeroes.push(selected);
        rosterSelections.add(entry.name);
      }
      detectedIsDemo = false;
      document.getElementById("scanSummaryBox")?.classList.remove("hidden");
      renderDetectedFields();
      renderHeroFields();
      renderHeroRoster();
      refreshScannerDraftPreview();
    });
    target.appendChild(button);
    if (!hero) return;
    const row = document.createElement("div");
    row.className = "scan-roster-row";
    const name = document.createElement("strong");
    name.textContent = entry.name;
    row.appendChild(name);
    [["stars", "scanHeroStars", window.KINGSHOT_CODEX.heroStarTiers],
      ["weapon", "scanHeroWeapon", window.KINGSHOT_CODEX.exclusiveWeaponLevels]].forEach(([key, labelKey, values]) => {
      const wrapper = document.createElement("div");
      const label = document.createElement("label");
      const select = document.createElement("select");
      select.id = `roster-${entry.name}-${key}`;
      select.dataset.profileExclude = "true";
      label.htmlFor = select.id;
      label.textContent = t(labelKey);
      select.setAttribute("aria-label", `${entry.name} · ${t(labelKey)}`);
      const empty = document.createElement("option");
      empty.value = "";
      empty.textContent = "—";
      select.appendChild(empty);
      values.forEach(value => {
        const option = document.createElement("option");
        option.value = String(value);
        option.textContent = key === "stars" ? `${value}★` : `+${value}`;
        select.appendChild(option);
      });
      select.value = hero[key];
      select.addEventListener("change", () => {
        hero[key] = select.value;
        rosterSelections.add(entry.name);
        correctedHeroFields.add(`${entry.name}:${key}`);
        detectedIsDemo = false;
        renderHeroFields();
        refreshScannerDraftPreview();
      });
      wrapper.append(label, select);
      row.appendChild(wrapper);
    });
    details.appendChild(row);
  });
}

function renderTacticalCodex() {
  const target = document.getElementById("tacticalCodexContent");
  const codex = window.KINGSHOT_CODEX;
  if (!target || !codex) return;
  target.replaceChildren();
  const heroesByGeneration = codex.heroes.reduce((groups, hero) => {
    const roles = hero.roles.map(role => t({
      leader: "bearRoleLeader",
      joiner: "bearRoleJoiner",
      garrison: "heroMetaGarrison"
    }[role])).filter(Boolean);
    if (hero.generation != null) {
      (groups[hero.generation] ||= []).push(roles.length ? `${hero.name} (${roles.join(", ")})` : hero.name);
    }
    return groups;
  }, {});
  const modeLabels = {
    bear: "marchModeBear",
    solo: "scanGoalSolo",
    hybrid: "scanGoalHybrid",
    arena: "scanGoalArena",
    garrison: "scanGoalGarrison"
  };
  const modeLines = Object.entries(codex.tacticalMatrix.modes).map(([mode, formationKeys]) => {
    const label = t(modeLabels[mode]);
    if (!formationKeys.length) return `${label}: ${t("tacticalNoModeReference")}`;
    if (mode === "garrison") return `${label}: ${t("tacticalGarrisonReferenceNote")}`;
    const formations = formationKeys.map(key => codex.referenceFormations[key].join("/")).join(" · ");
    return `${label}: ${formations}`;
  });
  const blocks = [
    ["tacticalCodexHeroes", Object.entries(heroesByGeneration)
      .map(([generation, heroes]) => `${t("heroGenerationShort")} ${generation}: ${heroes.join(", ")}`).join(" · ")],
    ["battleFormation", codex.troopTypes.map(type => t({
      infantry: "gearInfantry", cavalry: "gearCavalry", archer: "gearArchers"
    }[type])).join(" · ")],
    ["currentStar", codex.heroStarTiers.join(" · ")],
    ["optHeroGearTitle", codex.heroGearSlots.map(slot => t({
      chest: "gearChestHp", gloves: "gearGlovesHp", helmet: "gearHelm", boots: "gearBoots"
    }[slot])).join(" · ")],
    ["optTabWidgets", codex.exclusiveWeaponLevels.join(" · ")],
    ["optTabGovGear", codex.chiefGearRanks.join(" · ")],
    ["optGovGearTitle", codex.charmModel.levels.join(" · ")],
    [codex.charmModel.note, tf(codex.charmModel.note, {
      infantry: codex.charmModel.toolWeights.infantry,
      archer: codex.charmModel.toolWeights.archer,
      cavalry: codex.charmModel.toolWeights.cavalry
    })],
    ["battleFormation", `${t("marchModeBear")} ${codex.referenceFormations.bear.join("/")} · ` +
      `${t("marchModeBearHigh")} ${codex.referenceFormations.bearHigh.join("/")} · ` +
      `${t("scanGoalSolo")} ${codex.referenceFormations.pvp.join("/")} · ` +
      `${t("scanGoalGarrison")} ${codex.referenceFormations.garrison.join("/")}`],
    ["tacticalMatrixTitle", modeLines.join(" · ")],
    ["tacticalJoinerTitle", t("advisorJoiners")],
    ["tacticalCounterTitle", t("enemyReportNoSupportedCounter")]
  ];
  blocks.forEach(([titleKey, value]) => {
    const section = document.createElement("section");
    section.className = "codex-block";
    const title = document.createElement("h4");
    title.textContent = t(titleKey);
    const content = document.createElement("p");
    content.textContent = value;
    section.append(title, content);
    target.appendChild(section);
  });
}

function renderBackpackAllocator(snapshot, goal) {
  const inventory = document.getElementById("backpackInventory");
  const priorities = document.getElementById("backpackPriorityList");
  const mistakes = document.getElementById("backpackMistakes");
  if (!inventory || !priorities || !mistakes) return;
  inventory.replaceChildren();
  priorities.replaceChildren();
  mistakes.replaceChildren();

  const resourceKeys = [
    ["pointsHammer", "budHam"],
    ["pointsMithril", "budMit"],
    ["scanInventoryAlloy", "inventoryAlloy"],
    ["scanInventoryPolish", "inventoryPolish"],
    ["scanInventoryDesignPlans", "inventoryDesignPlans"],
    ["optCharmGuides", "cGuides"],
    ["optCharmDesigns", "cDesigns"],
    ["pointsMythic", "shOwned"],
    ["pointsWidget", "widOwned"]
  ];
  const values = snapshot?.fields || {};
  resourceKeys.forEach(([labelKey, field]) => {
    const item = document.createElement("span");
    item.className = "backpack-inventory-item";
    const value = Number.isFinite(values[field]) && values[field] >= 0 ?
      values[field].toLocaleString(currentLang) : t("backpackUnknown");
    item.textContent = `${t(labelKey).replace(/[:：]\s*$/, "")}: ${value}`;
    inventory.appendChild(item);
  });

  const warning = key => {
    const item = document.createElement("li");
    if (["backpackUnknownHero", "backpackUnmodeledMaterials", "backpackNoRoleMatch"].includes(key)) {
      item.className = "tactical-fix-first";
      const badge = document.createElement("strong");
      badge.className = "badge warning";
      badge.textContent = t("v17FirstReview");
      const message = document.createElement("span");
      message.textContent = t(key);
      item.append(badge, message);
    } else item.textContent = t(key);
    mistakes.appendChild(item);
  };
  if (!snapshot) {
    warning("backpackNoSnapshot");
    return;
  }
  if (snapshot.demo) {
    warning("backpackDemoOnly");
  }
  if (snapshot.draft) {
    const item = document.createElement("li");
    item.textContent = t("scanVerificationNote");
    mistakes.appendChild(item);
  }
  if (!goal) {
    warning("backpackChooseGoal");
    return;
  }

  const codex = window.KINGSHOT_CODEX;
  const goalRule = codex?.backpackGoalRules?.[goal] || {};
  const candidates = [];
  const addCandidate = (category, target, before, after, detail, meta = {}) => {
    candidates.push({ category, target, before, after, detail, ...meta });
  };
  const focusMode = goalRule.gearFocus || "balanced";
  const gearWeights = {
    balanced: { inf: 1, arc: 1, cav: 1.25, secondary: 1.65 },
    bear: { inf: 1.2, arc: 0.9, cav: 1.05, secondary: 1.7 },
    pvp: { inf: 0.9, arc: 1.05, cav: 1.3, secondary: 1.6 }
  }[focusMode];
  const gearSlots = [
    ["infC", "backpackInfantry", "gearChestHp", "inf", true],
    ["infG", "backpackInfantry", "gearGlovesHp", "inf", true],
    ["infH", "backpackInfantry", "gearHelm", "inf", false],
    ["infB", "backpackInfantry", "gearBoots", "inf", false],
    ["arcH", "backpackArchers", "gearHelmLethality", "arc", true],
    ["arcB", "backpackArchers", "gearBootsLethality", "arc", true],
    ["arcC", "backpackArchers", "gearChestHp", "arc", false],
    ["arcG", "backpackArchers", "gearGlovesHp", "arc", false],
    ["cavH", "backpackCavalry", "gearHelmLethality", "cav", true],
    ["cavB", "backpackCavalry", "gearBootsLethality", "cav", true],
    ["cavC", "backpackCavalry", "gearChestHp", "cav", false],
    ["cavG", "backpackCavalry", "gearGlovesHp", "cav", false]
  ];
  const gear = gearSlots.filter(([key]) => Number.isFinite(values[key]) && values[key] >= 0 && values[key] < 100)
    .map(([key, troopKey, pieceKey, troop, primary]) => ({
      troopKey, pieceKey, level: values[key],
      score: values[key] * (primary ? gearWeights[troop] : gearWeights.secondary)
    })).sort((a, b) => a.score - b.score);
  const gearTarget = goalRule.preferredTroop ?
    gear.find(item => item.troopKey === (goalRule.preferredTroop === "archer" ? "backpackArchers" : "")) :
    gear[0];
  if (gearTarget) addCandidate(
    "heroGear",
    `${t(gearTarget.troopKey)} · ${t(gearTarget.pieceKey)}`,
    gearTarget.level,
    gearTarget.level + 1,
    t("backpackGearImpact"),
    { order: 0 }
  );

  const widgetCosts = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50];
  const scannedHeroes = (snapshot.heroes || []).map(hero => {
    const known = codex?.heroes.find(entry => entry.name.toLocaleLowerCase() === hero.name.toLocaleLowerCase());
    return { ...hero, codexHero: known };
  });
  const goalHeroes = scannedHeroes.filter(hero => !goalRule.preferredTroop && !goalRule.preferredRoles?.length ||
    (goalRule.preferredTroop && hero.codexHero?.troop === goalRule.preferredTroop) ||
    (goalRule.preferredRoles?.length && goalRule.preferredRoles.some(role => hero.codexHero?.roles.includes(role))));
  const knownHeroes = goalHeroes.filter(hero =>
    hero.codexHero && /^\d{1,2}$/.test(hero.weapon) && Number(hero.weapon) < 10);
  const weapon = knownHeroes.sort((a, b) => Number(a.weapon) - Number(b.weapon))[0];
  const widgetCount = values.widOwned;
  if (weapon && Number.isFinite(widgetCount)) {
    const level = Number(weapon.weapon);
    const cost = widgetCosts[level];
    if (cost && widgetCount >= cost) {
      addCandidate("weapon", `${weapon.name} · ${t("backpackExclusiveWeapon")}`, level, level + 1,
        tf("backpackWeaponImpact", {
          cost: cost.toLocaleString(currentLang),
          remaining: (widgetCount - cost).toLocaleString(currentLang)
        }), { order: 1 });
    }
  }

  const charmResources = { guides: values.cGuides || 0, designs: values.cDesigns || 0, secrets: values.cSecrets || 0 };
  const charmWeights = codex?.charmModel?.toolWeights || { infantry: 1, archer: 0.98, cavalry: 1.22 };
  const charms = [];
  [["inf", "infantry", "backpackInfantry"], ["arc", "archer", "backpackArchers"],
    ["cav", "cavalry", "backpackCavalry"]].forEach(([prefix, type, troopKey]) => {
    for (let slot = 1; slot <= 6; slot++) {
      const level = values[`ch_${prefix}_${slot}`];
      if (!Number.isInteger(level) || level < 1 || level >= 22) continue;
      charms.push({ level, slot, troopKey, weight: charmWeights[type] });
    }
  });
  const nextCharm = charms.sort((a, b) => a.level * a.weight - b.level * b.weight)[0];
  if (nextCharm && typeof getCharmStepCost === "function") {
    const cost = getCharmStepCost(nextCharm.level);
    if (charmResources.guides >= cost.g && charmResources.designs >= cost.d &&
        charmResources.secrets >= cost.s) {
      addCandidate("charm", `${t(nextCharm.troopKey)} · ${t("backpackCharm")} #${nextCharm.slot}`,
        nextCharm.level, nextCharm.level + 1,
        tf("backpackCharmImpact", {
          guides: cost.g.toLocaleString(currentLang), designs: cost.d.toLocaleString(currentLang),
          stat: cost.stat.toLocaleString(currentLang),
          guidesLeft: (charmResources.guides - cost.g).toLocaleString(currentLang),
          designsLeft: (charmResources.designs - cost.d).toLocaleString(currentLang)
        }), { order: 2 });
    }
  }

  if (typeof CHIEF_GEAR_TIERS !== "undefined" && typeof CHIEF_GEAR_STEP_COSTS !== "undefined") {
    const gearInventory = {
      satin: values.ggSatin || 0, threads: values.ggThreads || 0, vision: values.ggVision || 0
    };
    const chiefOptions = Array.from({ length: 6 }, (_, index) => {
      const rank = values[`chiefGearSlot${index + 1}`];
      const rankIndex = CHIEF_GEAR_TIERS.indexOf(rank);
      if (rankIndex < 0 || rankIndex >= CHIEF_GEAR_STEP_COSTS.length) return null;
      const cost = CHIEF_GEAR_STEP_COSTS[rankIndex];
      const affordable = gearInventory.satin >= cost.s && gearInventory.threads >= cost.t &&
        gearInventory.vision >= cost.v;
      const ratio = (cost.score * 36) / Math.max(1, cost.s + cost.t + cost.v);
      return { slot: index + 1, rankIndex, cost, affordable, ratio };
    }).filter(Boolean).sort((a, b) => b.ratio - a.ratio);
    const chief = chiefOptions.find(item => item.affordable);
    if (chief) {
      addCandidate("chiefGear", `${t("optimizerChiefSlot")} ${chief.slot}`,
        t(CHIEF_GEAR_TIER_KEYS[chief.rankIndex]), t(CHIEF_GEAR_TIER_KEYS[chief.rankIndex + 1]),
        tf("backpackChiefImpact", {
          satin: chief.cost.s.toLocaleString(currentLang),
          threads: chief.cost.t.toLocaleString(currentLang),
          vision: chief.cost.v.toLocaleString(currentLang),
          satinLeft: (gearInventory.satin - chief.cost.s).toLocaleString(currentLang),
          threadsLeft: (gearInventory.threads - chief.cost.t).toLocaleString(currentLang),
          visionLeft: (gearInventory.vision - chief.cost.v).toLocaleString(currentLang)
        }), { order: 3 });
    }
  }

  const modeOrder = goal === "garrison" ? ["weapon", "heroGear", "charm", "chiefGear"] :
    goal === "bear" ? ["heroGear", "weapon", "charm", "chiefGear"] :
      ["heroGear", "weapon", "charm", "chiefGear"];
  candidates.sort((a, b) => modeOrder.indexOf(a.category) - modeOrder.indexOf(b.category) ||
    a.order - b.order);
  candidates.slice(0, 4).forEach((candidate, index) => {
    const item = document.createElement("li");
    item.className = "backpack-priority-item";
    const heading = document.createElement("strong");
    heading.textContent = `${index + 1}. ${candidate.target} · ${candidate.before} → ${candidate.after}`;
    const detail = document.createElement("span");
    detail.textContent = candidate.detail;
    item.append(heading, detail);
    priorities.appendChild(item);
  });
  if (!candidates.length) warning("backpackNoAffordableTarget");
  if (!goalRule.gearFocus) warning("backpackUnverifiedMode");
  if (values.shOwned > 0) warning("backpackShardWarning");
  if (["inventoryAlloy", "inventoryPolish", "inventoryDesignPlans"].some(key =>
    Number.isFinite(values[key]) && values[key] > 0)) warning("backpackUnmodeledMaterials");
  if ((goalRule.preferredTroop || goalRule.preferredRoles?.length) &&
      snapshot.heroes.some(hero => hero.name) && !goalHeroes.length) warning("backpackNoRoleMatch");
  if (snapshot.heroes.some(hero => hero.name && !codex?.heroes.some(entry =>
    entry.name.toLocaleLowerCase() === hero.name.toLocaleLowerCase()))) warning("backpackUnknownHero");
}

function renderAccountBottleneckRadar(snapshot, goal) {
  const target = document.getElementById("scanBottleneckRadar");
  if (!target) return;
  target.replaceChildren();
  if (!snapshot) {
    target.textContent = t("scanRadarNoEvidence");
    return;
  }
  if (snapshot.demo) {
    target.textContent = t("scanRadarDemo");
    return;
  }
  const fields = snapshot.fields || {};
  const heroes = Array.isArray(snapshot.heroes) ? snapshot.heroes : [];
  if (!Object.keys(fields).length && !heroes.some(hero => hero.name || hero.stars || hero.weapon)) {
    target.textContent = t("scanRadarNoEvidence");
    return;
  }
  const modeKeys = {
    bear: "marchModeBear",
    solo: "scanGoalSolo",
    hybrid: "scanGoalHybrid",
    arena: "scanGoalArena",
    garrison: "scanGoalGarrison"
  };
  const mode = document.createElement("p");
  mode.className = "scan-radar-mode";
  mode.textContent = tf("scanRadarMode", {
    mode: goal && modeKeys[goal] ? t(modeKeys[goal]) : t("scanRadarNoMode")
  });
  target.appendChild(mode);

  const results = RADAR_PILLARS.map(pillar => ({
    ...pillar,
    count: Math.min(pillar.total, pillar.count({ fields, heroes }))
  }));
  const incomplete = results.filter(pillar => pillar.count < pillar.total)
    .sort((a, b) => a.count / a.total - b.count / b.total);
  const primary = incomplete[0];
  if (primary) {
    const heading = document.createElement("strong");
    heading.className = "scan-radar-primary";
    heading.textContent = tf("scanRadarPrimary", { pillar: t(primary.label) });
    const action = document.createElement("p");
    action.className = "scan-radar-action";
    action.textContent = t(primary.fix);
    target.append(heading, action);
  } else {
    const complete = document.createElement("strong");
    complete.className = "scan-radar-complete";
    complete.textContent = t("scanRadarNoBottleneck");
    target.appendChild(complete);
  }

  const cards = document.createElement("div");
  cards.className = "scan-radar-pillars";
  results.forEach(pillar => {
    const card = document.createElement("div");
    card.className = "scan-radar-pillar";
    card.dataset.radarPillar = pillar.id;
    if (pillar === primary) card.classList.add("is-primary");
    const label = document.createElement("strong");
    label.textContent = t(pillar.label);
    const coverage = document.createElement("span");
    coverage.className = "tabular-nums";
    coverage.dataset.radarCoverage = pillar.id;
    coverage.textContent = tf("scanRadarCoverageValue", {
      count: pillar.count,
      total: pillar.total
    });
    const bar = document.createElement("progress");
    bar.max = pillar.total;
    bar.value = pillar.count;
    bar.setAttribute("aria-label", t(pillar.label));
    const state = document.createElement("small");
    state.textContent = t(pillar.count === pillar.total ? "scanCoveragePresent" :
      pillar.count ? "scanRadarPartial" : "scanCoverageMissingLabel");
    card.append(label, coverage, bar, state);
    cards.appendChild(card);
  });
  target.appendChild(cards);
}

function renderTacticalReadiness() {
  const result = document.getElementById("tacticalReadiness");
  if (!result) return;
  const snapshot = readTacticalSnapshot();
  const goal = document.querySelector("[data-tactical-mode][aria-pressed='true']")?.dataset.tacticalMode || "";
  const hasDraft = Object.keys(detectedData).length > 0 ||
    detectedHeroes.some(hero => hero.name || hero.stars || hero.weapon);
  renderAccountBottleneckRadar(snapshot || (hasDraft ? {
    fields: detectedData,
    heroes: detectedHeroes,
    demo: detectedIsDemo
  } : null), goal);
  if (!snapshot) {
    result.textContent = t("tacticalNoVerifiedSnapshot");
    renderBackpackAllocator(null, "");
    window.refreshUnifiedEvent?.();
    window.refreshTacticalAdvisor?.();
    return;
  }
  if (snapshot.demo) {
    result.textContent = t("tacticalDemoReadiness");
    renderBackpackAllocator(snapshot, goal);
    window.refreshUnifiedEvent?.();
    window.refreshTacticalAdvisor?.();
    return;
  }
  if (!Object.keys(snapshot.fields).length && !snapshot.heroes.some(hero => hero.name)) {
    result.textContent = t("tacticalNoVerifiedSnapshot");
    renderBackpackAllocator(snapshot, "");
    window.refreshUnifiedEvent?.();
    window.refreshTacticalAdvisor?.();
    return;
  }
  if (!goal) {
    result.textContent = t("tacticalChooseMode");
    renderBackpackAllocator(snapshot, "");
    window.refreshUnifiedEvent?.();
    window.refreshTacticalAdvisor?.();
    return;
  }
  renderBackpackAllocator(snapshot, goal);
  window.refreshUnifiedEvent?.();
  const currentMode = snapshot.marchMode;
  const currentLabels = {
    bear: "marchModeBear", bear_pure: "marchModeBearHigh", pvp: "marchModePvp",
    def: "marchModeDefense", cj: "marchModeCrazyJoe", custom: "marchModeCustom"
  };
  let reference = "";
  if (goal === "bear") reference = "10/10/80";
  else if (goal === "solo") reference = "50/20/30";
  else if (goal === "garrison") reference = "60/20/20";
  const expectedMode = goal === "bear" ? ["bear", "bear_pure"] :
    goal === "solo" ? ["pvp"] : goal === "garrison" ? ["def"] : [];
  if (goal === "arena" || goal === "hybrid") {
    result.textContent = t("tacticalNoModeReference");
  } else if (currentMode === "custom" && snapshot.customFormation) {
    const sum = snapshot.customFormation.reduce((total, value) => total + value, 0);
    const actual = sum > 0 ? snapshot.customFormation.map(value => value * 100 / sum) : null;
    const references = goal === "bear" ? [
      window.KINGSHOT_CODEX.referenceFormations.bear,
      window.KINGSHOT_CODEX.referenceFormations.bearHigh
    ] : goal === "solo" ? [window.KINGSHOT_CODEX.referenceFormations.pvp] :
      goal === "garrison" ? [window.KINGSHOT_CODEX.referenceFormations.garrison] : [];
    const matchesReference = actual && references.some(ratio =>
      ratio.every((value, index) => Math.abs(value - actual[index]) < 0.000001));
    if (references.length && !matchesReference) {
      result.textContent = tf("tacticalFormationMismatch", {
        current: `${t("marchModeCustom")} ${snapshot.customFormation.join("/")}`,
        reference: `${references[0].join("/")} — ${t("battleFormation")}`
      });
    } else if (!references.length) result.textContent = t("tacticalNoModeReference");
    else result.textContent = t("tacticalNoMismatch");
  } else if (reference && expectedMode.length && !expectedMode.includes(currentMode) &&
      currentLabels[currentMode]) {
    result.textContent = tf("tacticalFormationMismatch", {
      current: t(currentLabels[currentMode]),
      reference: `${reference} — ${t("battleFormation")}`
    });
  } else if (goal === "garrison" && !expectedMode.includes(currentMode)) {
    result.textContent = t("tacticalGarrisonReferenceNote");
  } else {
    result.textContent = t("tacticalNoMismatch");
  }
  window.refreshTacticalAdvisor?.();
}

function applyVerifiedSnapshot() {
  const invalidTier = detectedData.audTier && !/^T(?:8|9|10|11)$/.test(detectedData.audTier);
  const invalid = Array.from(document.querySelectorAll("#detectedFieldsGrid input[type='number']"))
    .some(input => input.value !== "" && (!Number.isFinite(Number(input.value)) ||
      Number(input.value) < Number(input.min) || Number(input.value) > Number(input.max)));
  const invalidHero = Array.from(document.querySelectorAll(".scanner-hero-row input[type='number']"))
    .some(input => input.value !== "" && (!Number.isInteger(Number(input.value)) ||
      Number(input.value) < Number(input.min) || Number(input.value) > Number(input.max)));
  if (invalid || invalidHero || invalidTier) {
    showToast(t("invalidCalcInput"), "error");
    return;
  }
  if (!Object.keys(detectedData).some(key => DETECTED_FIELD_KEYS.has(key)) &&
      !detectedHeroes.some(hero => hero.name || hero.stars || hero.gear || hero.weapon)) {
    showToast(t("scanNoFields"), "error");
    return;
  }
  applyDetectedData();
  const stored = persistTacticalSnapshot();
  if (!stored) showToast(t("stateSaveError"), "error");
  else scannerHasDraft = false;
  renderTacticalReadiness();
  if (scannerHasDraft) refreshScannerDraftPreview();
  window.refreshV15Tools?.();
}

function setTacticalGoal(goal) {
  if (!["bear", "solo", "hybrid", "arena", "garrison"].includes(goal)) return;
  try { localStorage.setItem(TACTICAL_GOAL_KEY, goal); } catch {}
  if (!readTacticalSnapshot()) {
    document.querySelectorAll("[data-tactical-mode]").forEach(button =>
      button.setAttribute("aria-pressed", String(button.dataset.tacticalMode === goal)));
    renderScanCoverage();
    renderStatFocus();
  }
  if (readTacticalSnapshot()) {
    const snapshot = readTacticalSnapshot();
    snapshot.goal = goal;
    try { localStorage.setItem(TACTICAL_SNAPSHOT_KEY, JSON.stringify(snapshot)); } catch {}
  }
  document.querySelectorAll("[data-tactical-mode]").forEach(button =>
    button.setAttribute("aria-pressed", String(button.dataset.tacticalMode === goal)));
  const modeSelect = document.getElementById("wargameCombatMode");
  if (modeSelect) modeSelect.value = goal;
  renderTacticalReadiness();
  if (scannerHasDraft) refreshScannerDraftPreview();
  window.refreshV15Tools?.();
}

function updateTacticalFormationSnapshot() {
  const snapshot = readTacticalSnapshot();
  const select = document.getElementById("mMode");
  if (!snapshot || snapshot.demo || !select) return;
  snapshot.marchMode = select.value;
  snapshot.customFormation = select.value === "custom" ?
    ["custInf", "custCav", "custArc"].map(id => Number(document.getElementById(id)?.value)) : null;
  try { localStorage.setItem(TACTICAL_SNAPSHOT_KEY, JSON.stringify(snapshot)); } catch {}
  renderTacticalReadiness();
  window.refreshV15Tools?.();
}

function loadTacticalDemoSnapshot(sample = {}) {
  if (isOcrRunning) return false;
  scanQueueGeneration++;
  scanQueue.forEach(item => item?.url && URL.revokeObjectURL(item.url));
  scanQueue = [];
  scanFingerprints.clear();
  scanPendingFingerprints.clear();
  scanPerceptualHashes.clear();
  scanPendingPerceptualHashes.clear();
  const gallery = document.getElementById("scanGallery");
  const input = document.getElementById("multiImgInput");
  const progress = document.getElementById("ocrProgressWrap");
  if (gallery) gallery.replaceChildren();
  if (input) input.value = "";
  if (progress) progress.classList.add("hidden");
  hideOcrRetryButton();

  const fields = sample.fields && typeof sample.fields === "object" ? sample.fields : sample;
  detectedData = Object.fromEntries(Object.entries(fields || {}).filter(([key, value]) => {
    if (!DETECTED_FIELD_KEYS.has(key)) return false;
    if (key === "audTier") return /^T(?:8|9|10|11)$/.test(String(value));
    if (STRING_DETECTED_KEYS.has(key)) return window.KINGSHOT_CODEX?.chiefGearRanks.includes(value);
    return Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 1e12;
  }).map(([key, value]) => [key, key === "audTier" || STRING_DETECTED_KEYS.has(key) ? String(value) : Number(value)]));
  const suppliedStats = sample.stats && typeof sample.stats === "object" ? sample.stats : detectedData;
  detectedStats = Object.fromEntries(Object.entries(suppliedStats).filter(([key, value]) =>
    Object.hasOwn(COMBAT_STAT_LABELS, key) && Number.isFinite(Number(value)) && Number(value) >= 0)
    .map(([key, value]) => [key, Number(value)]));
  detectedHeroes = Array.isArray(sample.heroes) ? sample.heroes.slice(0, 30).map(hero => ({
    name: typeof hero.name === "string" ? hero.name.trim().slice(0, 40) : "",
    stars: /^[1-5]$/.test(String(hero.stars || "")) ? String(hero.stars) : "",
    gear: /^\d{1,3}$/.test(String(hero.gear || "")) ? String(hero.gear) : "",
    weapon: /^(?:[0-9]|10)$/.test(String(hero.weapon || "")) ? String(hero.weapon) : ""
  })) : [];
  detectedIsDemo = true;
  scannerHasDraft = false;
  rosterSelections.clear();
  detectedConfidence = {};
  detectedHeroConfidence = {};
  correctedDetectedFields.clear();
  correctedHeroFields.clear();
  renderScanGallery();
  renderScanCoverage();
  const summary = document.getElementById("scanSummaryBox");
  if (summary) summary.classList.remove("hidden");
  renderDetectedFields();
  renderHeroFields();
  renderHeroRoster();
  document.getElementById("rawOcrOutput")?.replaceChildren();
  persistTacticalSnapshot(true);
  renderTacticalReadiness();
  window.refreshV15Tools?.();
  return true;
}

function refreshTacticalScanner() {
  if (!document.getElementById("tab-scanner")) return;
  syncOcrLanguageToUi();
  if (!document.getElementById("scanSummaryBox")?.classList.contains("hidden")) {
    renderDetectedFields();
    renderHeroFields();
  }
  renderHeroRoster();
  renderScannerVault();
  window.refreshRallyJoinerSkillLabels?.();
  renderTacticalCodex();
  renderStatFocus();
  renderTacticalReadiness();
  if (scannerHasDraft) refreshScannerDraftPreview();
  renderAccountProgressDelta();
}

function resetTacticalScanner() {
  clearScanQueue();
  detectedData = {};
  detectedStats = {};
  detectedHeroes = [];
  localStorage.removeItem(SCANNER_VAULT_KEY);
  renderScannerVault();
  document.getElementById("scanSummaryBox")?.classList.add("hidden");
  document.querySelectorAll("[data-tactical-mode]").forEach(button => button.setAttribute("aria-pressed", "false"));
  renderAccountProgressDelta();
  renderTacticalReadiness();
}

function parseEnemyReport(raw) {
  const codex = window.KINGSHOT_CODEX;
  if (!codex?.enemyReport || typeof raw !== "string" || raw.length > 20000) return null;
  const normalized = raw.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[łŁ]/g, "l");
  const statLabels = {
    InfantryAttack: ["infantry attack", "infantry atk", "atak piechoty"],
    InfantryDefense: ["infantry defense", "infantry defence", "obrona piechoty"],
    InfantryHealth: ["infantry health", "infantry hp", "zdrowie piechoty"],
    InfantryLethality: ["infantry lethality", "lethality infantry", "zabojczosc piechoty"],
    CavalryAttack: ["cavalry attack", "cavalry atk", "atak kawalerii"],
    CavalryDefense: ["cavalry defense", "cavalry defence", "obrona kawalerii"],
    CavalryHealth: ["cavalry health", "cavalry hp", "zdrowie kawalerii"],
    CavalryLethality: ["cavalry lethality", "lethality cavalry", "zabojczosc kawalerii"],
    ArcherAttack: ["archer attack", "archer atk", "atak lucznikow"],
    ArcherDefense: ["archer defense", "archer defence", "obrona lucznikow"],
    ArcherHealth: ["archer health", "archer hp", "zdrowie lucznikow"],
    ArcherLethality: ["archer lethality", "lethality archer", "zabojczosc lucznikow"]
  };
  const stats = {};
  Object.entries(statLabels).forEach(([key, aliases]) => {
    for (const line of normalized.split(/\r?\n/)) {
      let found = false;
      for (const alias of aliases) {
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const match = line.match(new RegExp(
          "(?:^|[^a-z])" + escaped + "[^0-9a-z]{0,12}(\\d[\\d\\s,.]*)\\s*%?",
          "i"));
        if (!match) continue;
        const valueText = match[1].replace(/\s/g, "");
        const decimalSeparator = valueText.match(/[.,](\d{1,2})$/);
        const normalizedValue = decimalSeparator ? valueText.replace(",", ".") : valueText.replace(/[.,]/g, "");
        const value = Number(normalizedValue);
        if (Number.isFinite(value) && value >= 0 && value <= 1000000) stats[key] = value;
        found = true;
        break;
      }
      if (found) break;
    }
  });
  const heroes = codex.heroes.filter(hero => {
    const name = hero.name.normalize("NFD").replace(/\p{Diacritic}/gu, "");
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(^|[^\\p{L}\\p{N}])" + escaped + "(?=$|[^\\p{L}\\p{N}])", "iu").test(normalized);
  }).map(hero => hero.name);
  const troopLabels = {
    infantry: "(?:infantry|piechot\\w*)",
    cavalry: "(?:cavalry|kawaler\\w*)",
    archer: "(?:archers?|lucznik\\w*)"
  };
  const ratios = {};
  codex.enemyReport.troopRatioOrder.forEach(troop => {
    const pattern = troopLabels[troop];
    if (!pattern) return;
    const match = normalized.match(new RegExp(
      "(?:^|[^a-z])" + pattern + "(?:\\s+(?:troops?|units?|ratio))?\\s*[:=-]?\\s*(\\d+(?:[.,]\\d+)?)\\s*%",
      "i"));
    if (!match) return;
    const value = Number(match[1].replace(",", "."));
    if (Number.isFinite(value) && value >= 0 && value <= 100) ratios[troop] = value;
  });
  return { stats, heroes, ratios };
}

function getDominantTroopRatio(ratios = {}) {
  const entries = Object.entries(ratios).filter(([, value]) => Number.isFinite(value));
  if (!entries.length) return null;
  entries.sort((left, right) => right[1] - left[1]);
  return { troop: entries[0][0], value: entries[0][1] };
}

function buildEnemyCounterPlan(report, snapshot, codex) {
  if (!report || !snapshot || !codex?.enemyReport?.counterMatchups?.length) return null;
  const dominant = getDominantTroopRatio(report.ratios);
  if (!dominant) return null;
  const matchup = codex.enemyReport.counterMatchups.find(item =>
    item.dominantTroop === dominant.troop && dominant.value >= item.ratioThreshold);
  if (!matchup) return null;
  const roster = (snapshot.heroes || []).filter(hero => hero?.name).map(hero => {
    const codexHero = (codex.heroes || []).find(entry =>
      entry.name.toLocaleLowerCase() === hero.name.toLocaleLowerCase());
    return { ...hero, codexHero };
  });
  const recommendedHeroes = roster
    .filter(hero => hero.codexHero &&
      hero.codexHero.troop === matchup.counterTroop &&
      matchup.heroRoles.some(role => hero.codexHero.roles.includes(role)))
    .slice(0, 3)
    .map(hero => hero.name);
  return {
    dominantTroop: dominant.troop,
    dominantRatio: dominant.value,
    formation: matchup.formation,
    statPriority: matchup.statPriority,
    recommendedHeroes
  };
}

function getSavedFormation(snapshot, codex) {
  if (snapshot.marchMode === "custom" && snapshot.customFormation) return snapshot.customFormation;
  const formationKey = {
    bear: "bear",
    bear_pure: "bear",
    pvp: "pvp",
    def: "garrison"
  }[snapshot.marchMode];
  return formationKey ? codex.referenceFormations[formationKey] : null;
}

function renderEnemyReportComparison() {
  const output = document.getElementById("enemyReportResult");
  const raw = document.getElementById("enemyReportText")?.value || "";
  if (!output) return;
  output.replaceChildren();
  if (!raw.trim()) {
    output.textContent = t("enemyReportEmpty");
    return;
  }
  const report = parseEnemyReport(raw);
  const codex = window.KINGSHOT_CODEX;
  if (!report || (!Object.keys(report.stats).length && !report.heroes.length &&
      !Object.keys(report.ratios).length)) {
    output.textContent = t("enemyReportEmpty");
    return;
  }
  const snapshot = window.readTacticalSnapshot?.();
  const hasPlayer = snapshot?.verified === true && snapshot.demo !== true;
  latestEnemyReportContext = {
    report,
    hasPlayer,
    plan: hasPlayer ? buildEnemyCounterPlan(report, snapshot, codex) : null,
    updatedAt: new Date().toISOString()
  };
  const addParagraph = text => {
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    output.append(paragraph);
  };
  addParagraph(t("enemyReportEvidenceOnly"));
  if (!hasPlayer) addParagraph(t("enemyReportNoPlayer"));
  codex.enemyReport.statKeys.forEach(key => {
    const enemyValue = report.stats[key];
    const playerValue = snapshot?.fields?.[key];
    if (!hasPlayer || !Number.isFinite(enemyValue) || !Number.isFinite(playerValue)) return;
    const difference = Math.round((playerValue - enemyValue) * 100) / 100;
    const row = document.createElement("p");
    row.className = "enemy-report-stat-row";
    row.textContent = tf("enemyReportStatRow", {
      stat: t(COMBAT_STAT_LABELS[key]),
      enemy: enemyValue.toLocaleString(currentLang, { maximumFractionDigits: 2 }),
      player: playerValue.toLocaleString(currentLang, { maximumFractionDigits: 2 }),
      difference: difference.toLocaleString(currentLang, { maximumFractionDigits: 2 })
    });
    output.append(row);
  });
  if (report.heroes.length) {
    addParagraph(tf("enemyReportEnemyHeroes", { heroes: report.heroes.join(", ") }));
    detectedProvenance = {};
    detectedProvenance = {};
  }
  const playerHeroes = hasPlayer ? snapshot.heroes.map(hero => hero.name).filter(Boolean) : [];
  if (playerHeroes.length) {
    addParagraph(tf("enemyReportPlayerHeroes", { heroes: playerHeroes.join(", ") }));
  }
  const ratioOrder = codex.enemyReport.troopRatioOrder;
  if (ratioOrder.every(troop => Number.isFinite(report.ratios[troop]))) {
    const enemyRatio = ratioOrder.map(troop => report.ratios[troop]).join("/");
    const formation = hasPlayer ? getSavedFormation(snapshot, codex) : null;
    const total = formation?.reduce((sum, value) => sum + value, 0) || 0;
    const playerRatio = total > 0 ?
      formation.map(value => (value * 100 / total).toLocaleString(currentLang, { maximumFractionDigits: 1 })).join("/") :
      t("accountProgressNotRecorded");
    addParagraph(tf("enemyReportRatio", { enemy: enemyRatio, player: playerRatio }));
  }
  const counterPlan = latestEnemyReportContext.plan;
  if (counterPlan) {
    const troopLabels = {
      infantry: t("gearInfantry"),
      cavalry: t("gearCavalry"),
      archer: t("gearArchers")
    };
    addParagraph(`${t("tacticalCounterTitle")}: ${troopLabels[counterPlan.dominantTroop] || counterPlan.dominantTroop} ${counterPlan.dominantRatio.toFixed(1)}%`);
    addParagraph(`${t("battleFormation")}: ${counterPlan.formation.join("/")}`);
    addParagraph(`${t("scanDetectedFields")}: ${counterPlan.statPriority.map(key => t(COMBAT_STAT_LABELS[key] || key)).join(" → ")}`);
    if (counterPlan.recommendedHeroes.length) {
      addParagraph(`${t("v17SquadTitle")}: ${counterPlan.recommendedHeroes.join(", ")}`);
    }
  } else {
    addParagraph(t("enemyReportNoSupportedCounter"));
  }
}

async function runEnemyReport(imageFile) {
  const output = document.getElementById("enemyReportResult");
  const textInput = document.getElementById("enemyReportText");
  const imageInput = document.getElementById("enemyReportImage");
  const button = document.getElementById("enemyReportAnalyze");
  let raw = textInput?.value || "";
  const file = imageFile || imageInput?.files?.[0];
  if (file) {
    if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024) {
      if (output) output.textContent = t("enemyReportImageTooLarge");
      if (imageInput) imageInput.value = "";
      return;
    }
    if (isOcrRunning) {
      if (output) output.textContent = t("enemyReportOcrBusy");
      return;
    }
    isOcrRunning = true;
    let enemyOcrStage = "worker";
    if (button) button.disabled = true;
    if (output) {
      output.textContent = t("scanConnecting");
      output.setAttribute("aria-busy", "true");
    }
    try {
      const warning = await prevalidateImageForOCR(file);
      if (warning) showToast(t(warning), "error");
      enemyOcrStage = "worker";
      const worker = await withTimeout(initOcrWorker(), OCR_IMAGE_TIMEOUT_MS, "OCR_INIT_TIMEOUT");
      enemyOcrStage = "wasm";
      const processedImage = await preprocessImageForOCR(file, { safeCrop: false });
      enemyOcrStage = "lang";
      const result = await withTimeout(worker.recognize(processedImage), OCR_IMAGE_TIMEOUT_MS, "OCR_RECOGNIZE_TIMEOUT");
      raw = String(result?.data?.text || "").slice(0, 20000);
      if (textInput) textInput.value = raw;
    } catch (error) {
      if (output) output.textContent = withOcrDiagnostic(t("enemyReportOcrFailed"), error, enemyOcrStage);
      await resetOcrWorker();
      return;
    } finally {
      isOcrRunning = false;
      updateScannerApplyState();
      if (button) button.disabled = false;
      if (output) output.removeAttribute("aria-busy");
      if (imageInput) imageInput.value = "";
      if (ocrRerunRequested) {
        ocrRerunRequested = false;
        runMultiOCR();
      }
    }
  }
  renderEnemyReportComparison();
}

function initializeEnemyReportComparator() {
  const comparator = document.getElementById("enemyReportComparator");
  if (!comparator || comparator.dataset.initialized === "true") return;
  comparator.dataset.initialized = "true";
  document.getElementById("enemyReportAnalyze")?.addEventListener("click", () => runEnemyReport());
  document.getElementById("enemyReportImage")?.addEventListener("change", () => {
    document.getElementById("enemyReportResult")?.replaceChildren();
  });
}

function initializeTacticalScanner() {
  const root = document.getElementById("tab-scanner");
  if (!root || root.dataset.initialized === "true") return;
  root.dataset.initialized = "true";
  document.getElementById("ocrSafeCrop")?.addEventListener("change", () => {
    if (scanQueue.length) {
      preserveOcrCorrections = true;
      void runMultiOCR();
    }
  });
  initializeEnemyReportComparator();
  initializeScannerVault();
  initializeScannerHotkeys();
  window.refreshRallyJoinerSkillLabels?.();
  const goal = localStorage.getItem(TACTICAL_GOAL_KEY);
  if (["bear", "solo", "hybrid", "arena", "garrison"].includes(goal)) {
    document.querySelectorAll("[data-tactical-mode]").forEach(button =>
      button.setAttribute("aria-pressed", String(button.dataset.tacticalMode === goal)));
    const modeSelect = document.getElementById("wargameCombatMode");
    if (modeSelect) modeSelect.value = goal;
  }
  document.querySelectorAll("[data-tactical-mode]").forEach(button =>
    button.addEventListener("click", () => setTacticalGoal(button.dataset.tacticalMode)));
  Object.keys(COMBAT_STAT_LABELS).filter(key =>
    /^(?:Infantry|Cavalry|Archer)(?:Attack|Defense|Health|Lethality)$/.test(key))
    .forEach(key => {
      const input = document.getElementById(key);
      if (!input || input.dataset.statFocusBound) return;
      input.dataset.statFocusBound = "true";
      input.addEventListener("input", renderStatFocus);
    });
  window.refreshRallyJoinerSkillLabels?.();
  document.getElementById("scanApplyVerified")?.addEventListener("click", applyVerifiedSnapshot);
  document.getElementById("scanRunOcrPrimary")?.addEventListener("click", () => {
    preserveOcrCorrections = true;
    void runMultiOCR();
  });
  document.getElementById("scanAddHero")?.addEventListener("click", () => {
    if (detectedHeroes.length >= 30) return;
    detectedHeroes.push({ name: "", stars: "", gear: "", weapon: "" });
    renderHeroFields();
  });
  document.getElementById("dropZone")?.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    document.getElementById("multiImgInput")?.click();
  });
  document.getElementById("mMode")?.addEventListener("change", updateTacticalFormationSnapshot);
  ["custInf", "custCav", "custArc"].forEach(id =>
    document.getElementById(id)?.addEventListener("input", updateTacticalFormationSnapshot));
  const snapshot = readTacticalSnapshot();
  if (snapshot) {
    detectedData = snapshot.fields;
    detectedProvenance = snapshot.provenance || {};
    detectedHeroes = snapshot.heroes;
    detectedStats = Object.fromEntries(Object.entries(snapshot.fields).filter(([key, value]) =>
      Object.hasOwn(COMBAT_STAT_LABELS, key) && Number.isFinite(value)));
    detectedIsDemo = snapshot.demo;
    const summary = document.getElementById("scanSummaryBox");
    if (summary) summary.classList.remove("hidden");
    renderDetectedFields();
    renderHeroFields();
    if (!goal && snapshot.goal) setTacticalGoal(snapshot.goal);
  }
  renderAccountProgressDelta();
  renderTacticalCodex();
  renderHeroRoster();
  renderStatFocus();
  renderTacticalReadiness();
  updateScannerApplyState();
}

window.initializeTacticalScanner = initializeTacticalScanner;
window.refreshTacticalScanner = refreshTacticalScanner;
window.resetTacticalScanner = resetTacticalScanner;
window.loadTacticalDemoSnapshot = loadTacticalDemoSnapshot;
window.setTacticalGoal = setTacticalGoal;
window.readTacticalSnapshot = readTacticalSnapshot;
window.getTacticalPreview = getTacticalPreview;
window.getLatestEnemyReportContext = () => latestEnemyReportContext;
window.isTacticalOcrRunning = () => isOcrRunning;

