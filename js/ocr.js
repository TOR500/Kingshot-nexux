/* ==========================================================================
   MULTI-CDN OCR ENGINE v2 + CANVAS CONTRAST PREPROCESSOR (iOS & ANDROID)
   ========================================================================== */
let scanQueue = [];
let detectedData = {};
let detectedStats = {};
const OCR_TIMEOUT_MS = 15000;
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
const OCR_LANG_PATHS = ["https://tessdata.projectnaptha.com/4.0.0_best_int/"];
let ocrWorker = null;
let ocrWorkerLanguage = "";
let ocrRetryBtn = null;
let isOcrRunning = false;
let ocrCurrentIndex = 0;
let ocrCurrentTotal = 0;

function getOcrText(key) {
  return t(key);
}

function extractLabeledStats(text, labels) {
  const stats = {};
  for (const [key, aliases] of Object.entries(labels)) {
    for (const label of aliases) {
      const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const match = text.match(new RegExp("(?:^|[^a-z])" + escaped + "[^0-9]{0,30}(\\d[\\d\\s,.]*)\\s*%?", "i"));
      if (!match) continue;
      const raw = match[1].replace(/\s/g, "");
      const decimalSeparator = raw.match(/[.,](\d{1,2})$/);
      const normalized = decimalSeparator ? raw.replace(",", ".") : raw.replace(/[.,]/g, "");
      const value = Number(normalized);
      if (Number.isFinite(value)) stats[key] = value;
      break;
    }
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
  const language = document.getElementById("ocrLanguage")?.value === "pol" ? "eng+pol" : "eng";
  if (ocrWorker && ocrWorkerLanguage === language) return ocrWorker;
  if (ocrWorker) await resetOcrWorker();
  await loadOcrEngineFallback();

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
    try {
      const workerPromise = Tesseract.createWorker(language, 1, {
        ...options,
        logger: message => {
          if (message && message.status === "recognizing text") updateOcrProgress(message.progress);
        }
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
  if (!ocrWorker || typeof ocrWorker.terminate !== "function") {
    ocrWorker = null;
    ocrWorkerLanguage = "";
    return;
  }
  try {
    await ocrWorker.terminate();
  } catch (error) {
    console.warn("OCR worker reset error:", error);
  } finally {
    ocrWorker = null;
    ocrWorkerLanguage = "";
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

async function preprocessImageForOCR(file) {
  const img = await loadImageFromBlob(file);
  const scale = Math.min(1, 1200 / img.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("CANVAS_CONTEXT_UNAVAILABLE");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = imgData.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const gray = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
    const contrast = Math.min(255, Math.max(0, (gray - 128) * 1.45 + 128));
    pixels[i] = contrast;
    pixels[i + 1] = contrast;
    pixels[i + 2] = contrast;
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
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
    handleMultiFiles(files);
    const scannerTab = document.querySelector(".tab[data-section='audit']");
    if (scannerTab && !document.getElementById("appScreen").classList.contains("hidden")) {
      openTab("audit", scannerTab);
    }
  }
});

async function handleMultiFiles(fileList) {
  let added = false;
  const warnings = [];
  for (const file of Array.from(fileList)) {
    if (!file || !file.type.startsWith("image/")) continue;
    let warning = "";
    try {
      warning = await prevalidateImageForOCR(file);
    } catch (error) {
      warning = "ocrLowResolution";
    }
    if (warning) warnings.push(t(warning));
    const url = URL.createObjectURL(file);
    scanQueue.push({
      file: file,
      url: url,
      name: file.name || (t("scanImageNamePrefix") + "_" + (scanQueue.length + 1) + ".png"),
      type: warning ? `${t("scanTypeReady")} · ${t(warning)}` : t("scanTypeReady")
    });
    added = true;
  }
  renderScanGallery();
  const input = document.getElementById("multiImgInput");
  if (input) input.value = "";
  if (warnings.length) showToast([...new Set(warnings)].join(" "), "error");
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
    img.alt = "scan";

    const title = document.createElement("div");
    title.style.cssText = "font-weight:700;color:var(--accent);white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
    title.textContent = (idx + 1) + ". " + item.name;

    const status = document.createElement("div");
    status.style.cssText = "color:var(--info);margin-top:2px";
    status.textContent = item.type;

    const delBtn = document.createElement("button");
    delBtn.className = "btn-sm danger";
    delBtn.style.cssText = "width:100%;margin-top:5px;padding:3px";
    delBtn.textContent = t("scanDelete");
    delBtn.addEventListener("click", () => {
      URL.revokeObjectURL(item.url);
      scanQueue.splice(idx, 1);
      renderScanGallery();
    });

    div.appendChild(img);
    div.appendChild(title);
    div.appendChild(status);
    div.appendChild(delBtn);
    gal.appendChild(div);
  });
}

function clearScanQueue() {
  scanQueue.forEach(item => {
    if (item && item.url) URL.revokeObjectURL(item.url);
  });
  scanQueue = [];
  detectedData = {};
  detectedStats = {};
  const gallery = document.getElementById("scanGallery");
  const summary = document.getElementById("scanSummaryBox");
  const progress = document.getElementById("ocrProgressWrap");
  const input = document.getElementById("multiImgInput");
  if (gallery) gallery.innerHTML = "";
  if (summary) summary.classList.add("hidden");
  if (progress) progress.classList.add("hidden");
  if (input) input.value = "";
  hideOcrRetryButton();
  resetOcrWorker();
}

async function runMultiOCR() {
  if (isOcrRunning) return;
  if (scanQueue.length === 0) {
    showToast(t("scanNoImages"), "error");
    return;
  }
  const progWrap = document.getElementById("ocrProgressWrap");
  const progFill = document.getElementById("ocrProgressFill");
  const statusTxt = document.getElementById("ocrStatusText");
  const pctTxt = document.getElementById("ocrPctText");
  if (!progWrap || !progFill || !statusTxt || !pctTxt) return;
  isOcrRunning = true;
  try {
    progWrap.classList.remove("hidden");
    hideOcrRetryButton();
    progFill.style.width = "0%";
    statusTxt.textContent = t("scanConnecting");
    pctTxt.textContent = "5%";

    try {
      await withTimeout(initOcrWorker(), OCR_IMAGE_TIMEOUT_MS, "OCR_INIT_TIMEOUT");
    } catch (e) {
      await resetOcrWorker();
      showOcrErrorWithRetry(tf("scanTimeout", { time: "30s" }));
      return;
    }

    detectedData = {};
    detectedStats = {};
    let fullRawText = "";
    ocrCurrentTotal = scanQueue.length;

    for (let i = 0; i < scanQueue.length; i++) {
      const item = scanQueue[i];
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
        const overall = Math.round(((i + 1) / scanQueue.length) * 100);
        progFill.style.width = overall + "%";
        pctTxt.textContent = (i + 1) + "/" + scanQueue.length + " · " + overall + "%";
        const txt = (result && result.data && result.data.text) ? result.data.text : "";
        fullRawText += "=== " + t("scanCaptureHeader") + " #" + (i + 1) + " (" + item.name + ") ===\n" + txt + "\n\n";
        parseKingshotScreenshot(txt, item);
      } catch (err) {
        if (err && err.message && err.message.includes("TIMEOUT")) {
          await resetOcrWorker();
          showOcrErrorWithRetry(tf("scanTimeout", { time: "30s" }));
          return;
        }
        item.type = t("scanReadError");
        fullRawText += "=== " + t("scanErrorHeader") + " #" + (i + 1) + ": " + err.message + " ===\n";
        const overall = Math.round(((i + 1) / scanQueue.length) * 100);
        progFill.style.width = overall + "%";
        pctTxt.textContent = (i + 1) + "/" + scanQueue.length + " · " + overall + "%";
      }
    }

    progFill.style.width = "100%";
    pctTxt.textContent = "100%";
    statusTxt.textContent = t("scanFinished");
    renderScanGallery();
    const rawOutput = document.getElementById("rawOcrOutput");
    if (rawOutput) rawOutput.textContent = fullRawText;
    renderDetectedFields();
    const summary = document.getElementById("scanSummaryBox");
    if (summary) summary.classList.remove("hidden");
    applyDetectedData();
    if (Object.keys(detectedData).filter(key => DETECTED_FIELD_KEYS.has(key)).length === 0) {
      openManualProfile();
      showToast(t("ocrNoStatsDetected"), "error");
    }
  } finally {
    isOcrRunning = false;
  }
}

function extractNumPattern(text, patterns) {
  for (let i = 0; i < patterns.length; i++) {
    const spacedPattern = patterns[i].replaceAll("(\\d[\\d,.]*)", "(\\d[\\d\\s,.]*)");
    const rx = new RegExp(spacedPattern, "i");
    const m = text.match(rx);
    if (m && m[1]) {
      const clean = parseInt(m[1].replace(/[^0-9]/g, ""), 10);
      if (!isNaN(clean)) return clean;
    }
  }
  return null;
}

function extractDecimalPattern(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(new RegExp(pattern, "i"));
    if (!match || !match[1]) continue;
    const raw = match[1].replace(/\s/g, "");
    const normalized = !raw.includes(".") && /,\d{1,2}$/.test(raw) ?
      raw.replace(",", ".") : raw.replace(/,/g, "");
    const value = Number.parseFloat(normalized);
    if (Number.isFinite(value)) return value;
  }
  return null;
}

function extractAllLevels(text, minVal, maxVal) {
  const rx = new RegExp("(?:lv\\.?|lvl|level|poziom|\\+)\\s*(\\d{1,3})", "gi");
  const out = [];
  let m;
  while ((m = rx.exec(text)) !== null) {
    const n = parseInt(m[1], 10);
    if (n >= minVal && n <= maxVal) out.push(n);
  }
  return out;
}

function parseKingshotScreenshot(raw, item) {
  const txt = raw.split("\n").join(" ");
  const normalized = txt.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[łŁ]/g, "l");
  const low = normalized.toLowerCase();
  const statLabels = {
    InfantryHealth: ["infantry health", "infantry hp", "zdrowie piechoty"],
    InfantryLethality: ["infantry lethality", "lethality infantry", "zabojczosc piechoty"],
    CavalryDefense: ["cavalry defense", "cavalry defence", "defense cavalry", "obrona kawalerii"],
    AvailableMarches: ["available troop deployments", "available marches", "marches available", "available dispatches", "dostepne wyslanie oddzialow"],
    HealingSpeed: ["healing speed", "healing speed bonus", "predkosc leczenia"],
    TrainingSpeed: ["training speed", "troop training speed", "predkosc szkolenia"],
    TeamAttack: ["team attack", "troop attack", "attack team", "atak druzyny"]
  };
  detectedStats = { ...detectedStats, ...extractLabeledStats(normalized, statLabels) };
  if (detectedStats.AvailableMarches !== undefined) detectedData.mCap = Math.round(detectedStats.AvailableMarches);
  if (detectedStats.HealingSpeed !== undefined) detectedData.hSpeed = detectedStats.HealingSpeed;
  if (detectedStats.TrainingSpeed !== undefined) detectedData.trSpeed = detectedStats.TrainingSpeed;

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
  if (low.includes("charm") || low.includes("klejnot") || low.includes("talizman") ||
      low.includes("governor") || low.includes("guide") || low.includes("design") ||
      low.includes("satin") || low.includes("sekret")) {
    item.type = t("scanTypeGovernor");
    const lvls = extractAllLevels(txt, 1, 22);
    if (lvls.length > 0) {
      const slots = [
        "ch_inf_1","ch_inf_2","ch_inf_3","ch_inf_4","ch_inf_5","ch_inf_6",
        "ch_arc_1","ch_arc_2","ch_arc_3","ch_arc_4","ch_arc_5","ch_arc_6",
        "ch_cav_1","ch_cav_2","ch_cav_3","ch_cav_4","ch_cav_5","ch_cav_6"
      ];
      slots.forEach((id, idx) => {
        detectedData[id] = lvls[idx % lvls.length];
      });
    }
    const guides = extractNumPattern(normalized, ["charm\\s*guide[s]?[^0-9]{0,15}(\\d[\\d,.]*)", "guide[s]?[^0-9]{0,10}(\\d[\\d,.]*)", "przewodnik[iow]*[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const designs = extractNumPattern(normalized, ["charm\\s*design[s]?[^0-9]{0,15}(\\d[\\d,.]*)", "design[s]?[^0-9]{0,10}(\\d[\\d,.]*)", "projekt[yow]*[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const satin = extractNumPattern(normalized, ["satin[^0-9]{0,15}(\\d[\\d,.]*)", "satyna[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const threads = extractNumPattern(normalized, ["thread[s]?[^0-9]{0,15}(\\d[\\d,.]*)", "gilded[^0-9]{0,15}(\\d[\\d,.]*)", "nici[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const vision = extractNumPattern(normalized, ["vision[^0-9]{0,15}(\\d[\\d,.]*)", "artisan[^0-9]{0,15}(\\d[\\d,.]*)", "wizja[^0-9]{0,15}(\\d[\\d,.]*)"]);
    if (guides !== null) detectedData.cGuides = guides;
    if (designs !== null) detectedData.cDesigns = designs;
    if (satin !== null) detectedData.ggSatin = satin;
    if (threads !== null) detectedData.ggThreads = threads;
    if (vision !== null) detectedData.ggVision = vision;
  }

  // 2. Hero Gear & Mastery
  if (low.includes("mastery") || low.includes("mistrzostwo") || low.includes("forge") ||
      low.includes("kowal") || low.includes("mithril") || low.includes("lethality") ||
      low.includes("expedition") || low.includes("bohater") || low.includes("infantry") ||
      low.includes("archer") || low.includes("cavalry") || low.includes("piechot") ||
      low.includes("lucznik") || low.includes("kawaler")) {
    item.type = t("scanTypeHero");
    const gearLvls = extractAllLevels(txt, 10, 100);
    const mastVal = extractNumPattern(normalized, ["(?:mastery|mistrzostwo)[^0-9]{0,10}(\\d{1,2})"]);
    const hammers = extractNumPattern(normalized, ["hammer[s]?[^0-9]{0,15}(\\d[\\d,.]*)", "forgehammer[s]?[^0-9]{0,15}(\\d[\\d,.]*)", "mlot(?:ki)?[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const mithril = extractNumPattern(txt, ["mithril[^0-9]{0,15}(\\d[\\d,.]*)"]);

    if (low.includes("infantry") || low.includes("piechot") || low.includes("jabel") || low.includes("zoe") || low.includes("eric") || low.includes("alcar") || low.includes("long fei")) {
      if (gearLvls[0]) detectedData.infC = gearLvls[0];
      if (gearLvls[1]) detectedData.infG = gearLvls[1];
      if (gearLvls[2]) detectedData.infH = gearLvls[2];
      if (gearLvls[3]) detectedData.infB = gearLvls[3];
      if (mastVal) detectedData.infM = mastVal;
    } else if (low.includes("archer") || low.includes("lucznik") || low.includes("marlin") || low.includes("jaeger") || low.includes("rosa") || low.includes("vivian")) {
      if (gearLvls[0]) detectedData.arcH = gearLvls[0];
      if (gearLvls[1]) detectedData.arcB = gearLvls[1];
      if (gearLvls[2]) detectedData.arcC = gearLvls[2];
      if (gearLvls[3]) detectedData.arcG = gearLvls[3];
      if (mastVal) detectedData.arcM = mastVal;
    } else if (low.includes("cavalry") || low.includes("kawaler") || low.includes("hilde") || low.includes("petra") || low.includes("margot") || low.includes("thrud")) {
      if (gearLvls[0]) detectedData.cavH = gearLvls[0];
      if (gearLvls[1]) detectedData.cavB = gearLvls[1];
      if (mastVal) detectedData.cavM = mastVal;
    } else if (gearLvls.length >= 2) {
      if (!detectedData.infC) { detectedData.infC = gearLvls[0]; detectedData.infG = gearLvls[1]; }
      else if (!detectedData.arcH) { detectedData.arcH = gearLvls[0]; detectedData.arcB = gearLvls[1]; }
      else if (!detectedData.cavH) { detectedData.cavH = gearLvls[0]; detectedData.cavB = gearLvls[1]; }
    }
    if (hammers !== null) detectedData.budHam = hammers;
    if (mithril !== null) detectedData.budMit = mithril;
  }

  // 3. Backpack Speedups & Materials
  const sp1m = extractNumPattern(normalized, ["1\\s*(?:m(?:in)?|minut[aey]?)[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const sp5m = extractNumPattern(normalized, ["5\\s*(?:m(?:in)?|minut[aey]?)[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const sp1h = extractNumPattern(normalized, ["1\\s*(?:h(?:our|r)?|godzin[aey]?)[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const sp3h = extractNumPattern(normalized, ["3\\s*(?:h(?:our|r)?|godzin[aey]?)[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const sp8h = extractNumPattern(normalized, ["8\\s*(?:h(?:our|r)?|godzin[aey]?)[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const sp24h = extractNumPattern(normalized, ["24\\s*(?:h(?:our|r)?|godzin[aey]?)[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const tg = extractNumPattern(normalized, ["truegold[^0-9]{0,15}(\\d[\\d,.]*)", "fire\\s*crystal[^0-9]{0,15}(\\d[\\d,.]*)", "truegold[^0-9]{0,15}(\\d[\\d,.]*)"]);
  const essence = extractNumPattern(normalized, ["essence[^0-9]{0,15}(\\d[\\d,.]*)", "esencj[aei][^0-9]{0,15}(\\d[\\d,.]*)"]);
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
  if (essence !== null) detectedData.kEssence = essence;
  if (shards !== null) { detectedData.shOwned = shards; detectedData.kMythic = shards; }
}

const DETECTED_FIELD_KEYS = new Set([
  "audPower", "audVip", "audTier", "trCount", "wTotal",
  "hSpeed", "trSpeed",
  "infC", "infG", "infH", "infB", "infM", "infMi",
  "arcH", "arcB", "arcC", "arcG", "arcM", "arcMi",
  "cavH", "cavB", "cavC", "cavG", "cavM", "cavMi",
  "budHam", "budMit",
  "ch_inf_1", "ch_inf_2", "ch_inf_3", "ch_inf_4", "ch_inf_5", "ch_inf_6",
  "ch_arc_1", "ch_arc_2", "ch_arc_3", "ch_arc_4", "ch_arc_5", "ch_arc_6",
  "ch_cav_1", "ch_cav_2", "ch_cav_3", "ch_cav_4", "ch_cav_5", "ch_cav_6",
  "cGuides", "cDesigns", "cSecrets",
  "ggSatin", "ggThreads", "ggVision",
  "sp1m", "sp5m", "sp1h", "sp3h", "sp8h", "sp24h",
  "tgOwned", "ttgOwned", "kEssence", "shOwned", "petFood", "petMarks", "petMedals"
]);

function getDetectedFieldLabel(fieldId) {
  const label = document.querySelector(`label[for="${fieldId}"]`) ||
    document.getElementById(fieldId)?.closest("div")?.querySelector("label");
  if (!label) return fieldId;
  return label.textContent.replace(/[:：]\s*$/, "").trim();
}

function renderDetectedFields() {
  const grid = document.getElementById("detectedFieldsGrid");
  if (!grid) return;
  grid.innerHTML = "";
  const statsGrid = document.getElementById("ocrStatsGrid");
  const statsBlock = document.getElementById("ocrStatsBlock");
  if (statsGrid) {
    statsGrid.replaceChildren();
    const statLabelKeys = {
      InfantryHealth: "ocrStatInfantryHealth",
      InfantryLethality: "ocrStatInfantryLethality",
      CavalryDefense: "ocrStatCavalryDefense",
      AvailableMarches: "ocrStatAvailableMarches",
      HealingSpeed: "ocrStatHealingSpeed",
      TrainingSpeed: "ocrStatTrainingSpeed",
      TeamAttack: "ocrStatTeamAttack"
    };
    Object.entries(detectedStats).forEach(([key, value]) => {
      const line = document.createElement("div");
      line.className = "ocr-stat-item";
      const label = document.createElement("span");
      label.textContent = t(statLabelKeys[key] || key);
      const stat = document.createElement("strong");
      stat.textContent = value.toLocaleString(undefined, { maximumFractionDigits: 2 }) +
        (key === "AvailableMarches" ? "" : "%");
      line.append(label, stat);
      statsGrid.appendChild(line);
    });
    if (statsBlock) statsBlock.classList.toggle("hidden", Object.keys(detectedStats).length === 0);
  }
  const keys = Object.keys(detectedData).filter(k => DETECTED_FIELD_KEYS.has(k));
  if (keys.length === 0) {
    grid.innerHTML = '<div style="grid-column:1/-1;color:var(--accent)">' + t("scanNoFields") + '</div>';
    return;
  }
  keys.forEach(k => {
    const box = document.createElement("div");
    const lbl = document.createElement("label");
    lbl.textContent = getDetectedFieldLabel(k) + ":";
    const inp = document.createElement("input");
    inp.type = k === "audTier" ? "text" : "number";
    if (inp.type === "number") inp.step = "any";
    inp.value = detectedData[k];
    inp.addEventListener("input", () => {
      const profileInput = document.getElementById(k);
      const parsedValue = Number(inp.value);
      detectedData[k] = k === "audTier" ? inp.value : (Number.isFinite(parsedValue) ? parsedValue : 0);
      if (profileInput) profileInput.value = detectedData[k];
      setProfileMode("user");
      if (typeof markAdvisorHealField === "function") markAdvisorHealField(k);
      if (typeof runFullAudit === "function") runFullAudit();
      if (typeof schedulePlayerStateSave === "function") schedulePlayerStateSave();
    });
    box.appendChild(lbl);
    box.appendChild(inp);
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
    if (count > 0) {
      document.getElementById("manualProfileEditor")?.classList.remove("hidden");
      setProfileMode("user");
    }
    if (el && typeof markAdvisorHealField === "function") markAdvisorHealField(k);
  }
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
  const status = document.getElementById("ocrStatusText");
  if (status) status.textContent = tf("scanApplied", { count });
}

