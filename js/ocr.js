/* ==========================================================================
   MULTI-CDN OCR ENGINE v2 + CANVAS CONTRAST PREPROCESSOR (iOS & ANDROID)
   ========================================================================== */
let scanQueue = [];
let detectedData = {};

function loadOcrEngineFallback() {
  return new Promise((resolve, reject) => {
    if (typeof Tesseract !== "undefined") return resolve();
    const urls = [
      "https://unpkg.com",
      "https://cloudflare.com",
      "https://jsdelivr.net"
    ];
    let idx = 0;
    function tryNext() {
      if (typeof Tesseract !== "undefined") return resolve();
      if (idx >= urls.length) return reject(new Error("CDN_BLOCKED"));
      const s = document.createElement("script");
      s.src = urls[idx++];
      s.crossOrigin = "anonymous";
      s.onload = () => (typeof Tesseract !== "undefined") ? resolve() : tryNext();
      s.onerror = () => tryNext();
      document.head.appendChild(s);
    }
    tryNext();
  });
}

/* Wyostrzanie i skala szarości na Canvas dla lepszego odczytu cyfr z telefonu */
function preprocessImageForOCR(file) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(2, Math.max(1, 1400 / Math.max(img.width, img.height)));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      try {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          const contrast = Math.min(255, Math.max(0, (gray - 128) * 1.35 + 128));
          d[i] = d[i + 1] = d[i + 2] = contrast;
        }
        ctx.putImageData(imgData, 0, 0);
      } catch (e) {}
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => resolve(file);
    img.src = URL.createObjectURL(file);
  });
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
    const scannerTab = document.querySelector(".tab");
    if (scannerTab && !document.getElementById("appScreen").classList.contains("hidden")) {
      openTab("scanner", scannerTab);
    }
  }
});

function handleMultiFiles(fileList) {
  Array.from(fileList).forEach(file => {
    if (!file || !file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    scanQueue.push({
      file: file,
      url: url,
      name: file.name || ("Screenshot_" + (scanQueue.length + 1) + ".png"),
      type: "Gotowe do analizy..."
    });
  });
  renderScanGallery();
}

function renderScanGallery() {
  const gal = document.getElementById("scanGallery");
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
  scanQueue = [];
  detectedData = {};
  document.getElementById("scanGallery").innerHTML = "";
  document.getElementById("scanSummaryBox").classList.add("hidden");
  document.getElementById("ocrProgressWrap").classList.add("hidden");
  document.getElementById("applyScanBtn").disabled = true;
}

async function runMultiOCR() {
  if (scanQueue.length === 0) {
    alert(t("scanNoImages"));
    return;
  }
  const progWrap = document.getElementById("ocrProgressWrap");
  const progFill = document.getElementById("ocrProgressFill");
  const statusTxt = document.getElementById("ocrStatusText");
  const pctTxt = document.getElementById("ocrPctText");
  progWrap.classList.remove("hidden");
  statusTxt.textContent = t("scanConnecting");
  pctTxt.textContent = "5%";

  try {
    await loadOcrEngineFallback();
  } catch (e) {
    progWrap.classList.add("hidden");
    alert(t("scanConnectionFailed"));
    return;
  }

  detectedData = {};
  let fullRawText = "";

  for (let i = 0; i < scanQueue.length; i++) {
    const item = scanQueue[i];
    statusTxt.textContent = tf("scanProcessing", {
      current: i + 1,
      total: scanQueue.length,
      name: item.name
    });
    try {
      const processedImg = await preprocessImageForOCR(item.file);
      const result = await Tesseract.recognize(processedImg, "eng", {
        logger: m => {
          if (m.status === "recognizing text") {
            const overall = Math.round(((i + m.progress) / scanQueue.length) * 100);
            progFill.style.width = overall + "%";
            pctTxt.textContent = overall + "%";
          }
        }
      });
      const txt = (result && result.data && result.data.text) ? result.data.text : "";
      fullRawText += "=== ZRZUT #" + (i + 1) + " (" + item.name + ") ===\n" + txt + "\n\n";
      parseKingshotScreenshot(txt, item);
    } catch (err) {
      item.type = t("scanReadError");
      fullRawText += "=== BŁĄD #" + (i + 1) + ": " + err.message + " ===\n";
    }
  }

  progFill.style.width = "100%";
  pctTxt.textContent = "100%";
  statusTxt.textContent = t("scanFinished");
  renderScanGallery();
  document.getElementById("rawOcrOutput").textContent = fullRawText;
  renderDetectedFields();
  document.getElementById("scanSummaryBox").classList.remove("hidden");
  document.getElementById("applyScanBtn").disabled = false;
}

function extractNumPattern(text, patterns) {
  for (let i = 0; i < patterns.length; i++) {
    const rx = new RegExp(patterns[i], "i");
    const m = text.match(rx);
    if (m && m[1]) {
      const clean = parseInt(m[1].replace(/[^0-9]/g, ""), 10);
      if (!isNaN(clean)) return clean;
    }
  }
  return null;
}

function extractAllLevels(text, minVal, maxVal) {
  const rx = new RegExp("(?:lv\\.?|lvl|level|\\+)\\s*(\\d{1,3})", "gi");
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
  const low = txt.toLowerCase();

  // 1. Governor Charms / Governor Gear
  if (low.includes("charm") || low.includes("governor") || low.includes("guide") || low.includes("design") || low.includes("satin")) {
    item.type = "👑 Governor Gear / Charms";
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
    const guides = extractNumPattern(txt, ["charm\\s*guide[s]?[^0-9]{0,15}(\\d[\\d,.]*)", "guide[s]?[^0-9]{0,10}(\\d[\\d,.]*)"]);
    const designs = extractNumPattern(txt, ["charm\\s*design[s]?[^0-9]{0,15}(\\d[\\d,.]*)", "design[s]?[^0-9]{0,10}(\\d[\\d,.]*)"]);
    const satin = extractNumPattern(txt, ["satin[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const threads = extractNumPattern(txt, ["thread[s]?[^0-9]{0,15}(\\d[\\d,.]*)", "gilded[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const vision = extractNumPattern(txt, ["vision[^0-9]{0,15}(\\d[\\d,.]*)", "artisan[^0-9]{0,15}(\\d[\\d,.]*)"]);
    if (guides !== null) detectedData.cGuides = guides;
    if (designs !== null) detectedData.cDesigns = designs;
    if (satin !== null) detectedData.ggSatin = satin;
    if (threads !== null) detectedData.ggThreads = threads;
    if (vision !== null) detectedData.ggVision = vision;
  }

  // 2. Hero Gear & Mastery
  if (low.includes("mastery") || low.includes("forge") || low.includes("mithril") || low.includes("lethality") || low.includes("expedition") || low.includes("hero")) {
    item.type = "⚔️ Hero Gear & Mastery";
    const gearLvls = extractAllLevels(txt, 10, 100);
    const mastVal = extractNumPattern(txt, ["mastery[^0-9]{0,10}(\\d{1,2})"]);
    const hammers = extractNumPattern(txt, ["hammer[s]?[^0-9]{0,15}(\\d[\\d,.]*)", "forge[^0-9]{0,15}(\\d[\\d,.]*)"]);
    const mithril = extractNumPattern(txt, ["mithril[^0-9]{0,15}(\\d[\\d,.]*)"]);

    if (low.includes("infantry") || low.includes("jabel") || low.includes("zoe") || low.includes("eric") || low.includes("alcar") || low.includes("long fei")) {
      if (gearLvls[0]) detectedData.infC = gearLvls[0];
      if (gearLvls[1]) detectedData.infG = gearLvls[1];
      if (mastVal) detectedData.infM = mastVal;
    } else if (low.includes("archer") || low.includes("marlin") || low.includes("jaeger") || low.includes("rosa") || low.includes("vivian")) {
      if (gearLvls[0]) detectedData.arcH = gearLvls[0];
      if (gearLvls[1]) detectedData.arcB = gearLvls[1];
      if (mastVal) detectedData.arcM = mastVal;
    } else if (low.includes("cavalry") || low.includes("hilde") || low.includes("petra") || low.includes("margot") || low.includes("thrud")) {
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
  const sp1m = extractNumPattern(txt, ["1\\s*m(?:in)?[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const sp5m = extractNumPattern(txt, ["5\\s*m(?:in)?[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const sp1h = extractNumPattern(txt, ["1\\s*h(?:our|r)?[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const sp3h = extractNumPattern(txt, ["3\\s*h(?:our|r)?[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const sp8h = extractNumPattern(txt, ["8\\s*h(?:our|r)?[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const sp24h = extractNumPattern(txt, ["24\\s*h(?:our|r)?[^0-9]{0,12}(\\d[\\d,.]*)"]);
  const tg = extractNumPattern(txt, ["truegold[^0-9]{0,15}(\\d[\\d,.]*)", "fire\\s*crystal[^0-9]{0,15}(\\d[\\d,.]*)"]);
  const essence = extractNumPattern(txt, ["essence[^0-9]{0,15}(\\d[\\d,.]*)"]);
  const shards = extractNumPattern(txt, ["mythic[^0-9]{0,15}(\\d[\\d,.]*)", "shard[s]?[^0-9]{0,15}(\\d[\\d,.]*)"]);

  if (sp1m !== null || sp5m !== null || sp1h !== null || sp3h !== null || sp8h !== null || sp24h !== null) {
    item.type = "🎒 Plecak / Przyspieszenia";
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

const FIELD_LABELS = {
  infC: "Infantry Chest Lvl", infG: "Infantry Gloves Lvl", infM: "Infantry Mastery",
  arcH: "Archer Helm Lvl", arcB: "Archer Boots Lvl", arcM: "Archer Mastery",
  cavH: "Cavalry Helm Lvl", cavB: "Cavalry Boots Lvl", cavM: "Cavalry Mastery",
  budHam: "Forgehammers", budMit: "Mithril",
  ch_inf_1: "Infantry Charm Lvl", ch_arc_1: "Archer Charm Lvl", ch_cav_1: "Cavalry Charm Lvl",
  cGuides: "Charm Guides", cDesigns: "Charm Designs",
  ggSatin: "Satin", ggThreads: "Gilded Threads", ggVision: "Artisan Vision",
  sp1m: "Speedup 1m", sp5m: "Speedup 5m", sp1h: "Speedup 1h", sp3h: "Speedup 3h", sp8h: "Speedup 8h", sp24h: "Speedup 24h",
  tgOwned: "Truegold", kEssence: "Essence Stones", shOwned: "Mythic Shards"
};

function renderDetectedFields() {
  const grid = document.getElementById("detectedFieldsGrid");
  grid.innerHTML = "";
  const keys = Object.keys(detectedData).filter(k => FIELD_LABELS[k]);
  if (keys.length === 0) {
    grid.innerHTML = '<div style="grid-column:1/-1;color:var(--accent)">' + t("scanNoFields") + '</div>';
    return;
  }
  keys.forEach(k => {
    const box = document.createElement("div");
    const lbl = document.createElement("label");
    lbl.textContent = FIELD_LABELS[k] + ":";
    const inp = document.createElement("input");
    inp.type = "number";
    inp.value = detectedData[k];
    inp.addEventListener("input", () => {
      detectedData[k] = parseInt(inp.value, 10) || 0;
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
  }
  calcTop3Gear();
  calcGovCharms();
  calcBag();
  calcKvk();
  calcTruegold();
  runFullAudit();
  saveProfileManual(true);
  alert(tf("scanApplied", { count }));
}

