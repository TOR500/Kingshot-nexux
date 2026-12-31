/* ==========================================================================
   ACCOUNT AUDIT & MISTAKE DETECTOR ENGINE
   ========================================================================== */
function cGet(id) {
  return document.getElementById(id);
}

function cReadText(id, fallback = "") {
  const el = cGet(id);
  return el && typeof el.value === "string" ? el.value.trim() : fallback;
}

function cReadInt(id, fallback = 0, min = -Infinity, max = Infinity) {
  const parsed = window.parseCompactNumber ? window.parseCompactNumber(cReadText(id, String(fallback))) :
    Number.parseFloat(cReadText(id, String(fallback)));
  const value = Math.trunc(parsed);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function cReadFloat(id, fallback = 0, min = -Infinity, max = Infinity) {
  const value = window.parseCompactNumber ? window.parseCompactNumber(cReadText(id, String(fallback))) :
    Number.parseFloat(cReadText(id, String(fallback)));
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function showCalcError(out, message) {
  if (!out) return;
  out.classList.remove("hidden", "warn");
  out.classList.add("danger");
  out.textContent = message;
}

function formatSummaryLine(label, have, need, formatter = value => value.toLocaleString()) {
  const safeHave = Number.isFinite(have) ? Math.max(0, have) : 0;
  const safeNeed = Number.isFinite(need) ? Math.max(0, need) : 0;
  const missing = Math.max(0, safeNeed - safeHave);
  const extra = Math.max(0, safeHave - safeNeed);
  const cleanLabel = key => t(key).replace(/\{[^}]+\}/g, "").replace(/:+\s*$/, "").trim();
  const shortageClass = missing === 0 ? "result-shortage-ok" : "result-shortage-miss";
  const shortageText = missing === 0 ? `0 (${cleanLabel("calcSummaryExtra")} ${formatter(extra)})` : formatter(missing);
  return '<div class="result-summary-line">' +
    '<span class="result-summary-label">' + escapeHtml(label) + '</span>' +
    '<span class="result-summary-values">' + cleanLabel("calcSummaryHave") + ': <strong>' + formatter(safeHave) +
    '</strong> | ' + cleanLabel("calcSummaryNeed") + ': <strong>' + formatter(safeNeed) +
    '</strong> | ' + cleanLabel("calcSummaryMissing") + ': <strong class="' + shortageClass + '">' + shortageText +
    "</strong></span></div>";
}

function addCalculatorHelpSections() {
  const helpByAnchor = {
    bearOut: "calcHelpBear",
    heroCompareOut: "calcHelpCompare",
    simOut: "calcHelpBattle",
    raidSyncOut: "calcHelpRaid",
    ministryOut: "calcHelpMinistry",
    marchOut: "calcHelpMarch",
    top3Out: "calcHelpTop3",
    widgetOut: "calcHelpWidgets",
    govOut: "calcHelpCharms",
    ggOut: "calcHelpGovGear",
    troopOut: "calcHelpTroops",
    healOut: "calcHelpHeal",
    buildOut: "calcHelpBuild",
    stOut: "calcHelpStore",
    kvkOut: "calcHelpKvk",
    tgOut: "calcHelpTruegold",
    advancedTgOut: "calcHelpAdvancedTg",
    academyOut: "calcHelpAcademy",
    bagOut: "calcHelpBag",
    shardOut: "calcHelpShards",
    petOut: "calcHelpPets",
    vipOut: "calcHelpVip",
    kvkDayOut: "calcHelpKvkDay"
  };
  Object.entries(helpByAnchor).forEach(([anchorId, textKey]) => {
    const anchor = cGet(anchorId);
    if (!anchor) return;
    const card = anchor.closest(".card");
    if (!card) return;
    let details = card.querySelector(".calc-help");
    if (!details) {
      details = document.createElement("details");
      details.className = "calc-help";
      const heading = card.querySelector(":scope > h2");
      const introduction = card.querySelector(":scope > .calc-description") || heading;
      if (introduction) introduction.insertAdjacentElement("afterend", details);
      else card.prepend(details);
    }
    details.innerHTML = "<summary>" + escapeHtml(t("calcHelpSummary")) + "</summary><p>" + escapeHtml(t(textKey)) + "</p>";
  });
}

function addInputTooltips() {
  document.querySelectorAll(".card input, .card select, .card textarea").forEach(field => {
    if (field.closest("#tab-admin") || field.closest("#tab-scanner")) return;
    if (field.title) return;
    const wrapper = field.closest("div");
    const label = wrapper ? wrapper.querySelector("label") : null;
    const labelText = label ? label.textContent.trim() : t("calcHelpDefaultInput");
    field.title = labelText + " — " + t("calcHelpDefaultTip");
  });
}

function runFullAudit() {
  const dashboard = cGet("auditDashboard");
  const findings = cGet("auditFindings");
  const share = cGet("auditShareText");
  if (!dashboard || !findings || !share) return;
  if (currentProfileMode === "empty") {
    dashboard.classList.add("hidden");
    openManualProfile();
    showToast(t("profileAuditNeedsData"));
    return;
  }
  const requiredGearFields = [
    "infC", "infG", "infH", "infB", "arcH", "arcB", "arcC", "arcG",
    ...Array.from({ length: 6 }, (_, index) => `ch_inf_${index + 1}`),
    ...Array.from({ length: 6 }, (_, index) => `ch_arc_${index + 1}`),
    ...Array.from({ length: 6 }, (_, index) => `ch_cav_${index + 1}`)
  ];
  if (requiredGearFields.some(id => cReadText(id) === "")) {
    dashboard.classList.add("hidden");
    showToast(t("profileAuditNeedsData"));
    return;
  }
  const nick = cReadText("audNick", t("profileModeUser"));
  const power = cReadFloat("audPower", 0, 0);
  const vip = cReadInt("audVip", 1, 1);
  const tier = cReadText("audTier", "T9");

  const infC = cReadInt("infC", 0, 0);
  const infG = cReadInt("infG", 0, 0);
  const infH = cReadInt("infH", 0, 0);
  const infB = cReadInt("infB", 0, 0);
  const infM = cReadInt("infM", 0, 0);

  const arcH = cReadInt("arcH", 0, 0);
  const arcB = cReadInt("arcB", 0, 0);
  const arcC = cReadInt("arcC", 0, 0);
  const arcG = cReadInt("arcG", 0, 0);
  const arcM = cReadInt("arcM", 0, 0);

  const cavH = cReadInt("cavH", 0, 0);
  const cavB = cReadInt("cavB", 0, 0);
  const cavM = cReadInt("cavM", 0, 0);

  let chInfSum = 0, chArcSum = 0, chCavSum = 0;
  const allCharms = [];
  for (let i = 1; i <= 6; i++) {
    const vi = cReadInt("ch_inf_" + i, 1, 1);
    const va = cReadInt("ch_arc_" + i, 1, 1);
    const vc = cReadInt("ch_cav_" + i, 1, 1);
    chInfSum += vi; chArcSum += va; chCavSum += vc;
    allCharms.push(vi, va, vc);
  }
  const chInfAvg = (chInfSum / 6).toFixed(1);
  const chArcAvg = (chArcSum / 6).toFixed(1);
  const chCavAvg = (chCavSum / 6).toFixed(1);

  const mistakes = [];
  const goods = [];
  let score = 100;

  // Wykrywanie błędów w Hero Gear
  if (infH > infC || infB > infG) {
    score -= 15;
    mistakes.push(tf("auditInfantryMistake", {
      high: Math.max(infH, infB),
      low: Math.min(infC, infG)
    }));
  } else {
    goods.push(t("auditInfantryGood"));
  }

  if (arcC > arcH || arcG > arcB) {
    score -= 15;
    mistakes.push(t("auditArcherMistake"));
  } else {
    goods.push(t("auditArcherGood"));
  }

  if (cavM > infM + 1 || cavM > arcM + 1) {
    score -= 12;
    mistakes.push(tf("auditCavalryMistake", {
      cavalry: cavM,
      infantry: infM,
      archer: arcM
    }));
  }

  // Wykrywanie błędów w 18 Klejnotach (Charms)
  const minCharm = Math.min(...allCharms);
  const maxCharm = Math.max(...allCharms);
  if (maxCharm - minCharm >= 3) {
    score -= 10;
    mistakes.push(tf("auditCharmSpreadMistake", { min: minCharm, max: maxCharm }));
  } else {
    goods.push(tf("auditCharmSpreadGood", { infantry: chInfAvg, archer: chArcAvg }));
  }

  if (parseFloat(chCavAvg) > parseFloat(chInfAvg) || parseFloat(chCavAvg) > parseFloat(chArcAvg)) {
    score -= 10;
    mistakes.push(tf("auditGovernorCharmMistake", { cavalry: chCavAvg }));
  }

  if (vip < 7) {
    score -= 5;
    mistakes.push(tf("auditVipAdvice", { vip }));
  }

  score = Math.max(15, Math.min(100, score));
  const rank = score >= 90 ? t("auditRankS") : (score >= 75 ? t("auditRankA") : (score >= 55 ? t("auditRankB") : t("auditRankC")));

  // Gotowość KvK z plecaka
  const mins = cReadInt("sp1m", 0, 0) + cReadInt("sp5m", 0, 0) * 5 + cReadInt("sp1h", 0, 0) * 60 +
    cReadInt("sp3h", 0, 0) * 180 + cReadInt("sp8h", 0, 0) * 480 + cReadInt("sp24h", 0, 0) * 1440;
  const tgOwn = cReadInt("tgOwned", 0, 0);
  const shOwn = cReadInt("shOwned", 0, 0);
  const kvkStockPts = mins * 30 + tgOwn * 2000 + shOwn * 3040;

  dashboard.classList.remove("hidden");
  document.getElementById("audScoreVal").textContent = score + "/100";
  document.getElementById("audRankBadge").textContent = rank;

  const infPct = Math.min(100, Math.round(((infC + infG) / 200) * 100));
  const arcPct = Math.min(100, Math.round(((arcH + arcB) / 200) * 100));
  document.getElementById("audInfIdx").textContent = infPct + "%";
  document.getElementById("audInfBar").style.width = infPct + "%";
  document.getElementById("audArcIdx").textContent = arcPct + "%";
  document.getElementById("audArcBar").style.width = arcPct + "%";
  document.getElementById("audKvkReady").textContent = (kvkStockPts / 1000000).toFixed(2) + "M pkt";

  const findBox = findings;
  findBox.innerHTML = "";
  mistakes.forEach(m => {
    const d = document.createElement("div");
    d.className = "mistake-box";
    d.innerHTML = m;
    findBox.appendChild(d);
  });
  goods.forEach(g => {
    const d = document.createElement("div");
    d.className = "good-box";
    d.innerHTML = g;
    findBox.appendChild(d);
  });
  const nextStep = document.getElementById("profileNextStepText");
  if (nextStep) {
    nextStep.textContent = findings.querySelector(".mistake-box")?.textContent.trim() || t("profileNextStepReady");
  }

  const shareTxt = [
    ...(currentProfileMode === "demo" ? [t("profileModeDemo")] : []),
    tf("auditShareHeader", { nick }),
    tf("auditShareOverview", { power, tier, vip, score, rank }),
    tf("auditShareHeroGear", {
      infChest: infC, infGloves: infG, infMastery: infM,
      archerHelm: arcH, archerBoots: arcB, archerMastery: arcM,
      cavHelm: cavH, cavBoots: cavB, cavMastery: cavM
    }),
    tf("auditShareCharms", { infantry: chInfAvg, archers: chArcAvg, cavalry: chCavAvg }),
    tf("auditShareStock", {
      hours: Math.round(mins / 60),
      truegold: tgOwn,
      shards: shOwn,
      points: kvkStockPts.toLocaleString()
    })
  ].join("\n");
  share.value = shareTxt;
  updateBattleStatus();
}

async function copyAuditReport() {
  const share = cGet("auditShareText");
  if (!share) return;
  const txt = share.value;
  if (!txt) return;
  try {
    await navigator.clipboard.writeText(txt);
    showToast(t("auditCopied"));
  } catch (error) {
    console.error("Could not copy the account audit:", error);
    showToast(t("clipboardCopyError"), "error");
  }
}
const ACADEMY_TECHS = Array.from({ length: 30 }, (_, index) => ({
  index,
  group: Math.floor(index / 10)
}));

function renderWarAcademyRows() {
  const container = document.getElementById("academyTechRows");
  if (!container) return;
  const pack = typeof getCurrentLangPack === "function" ? getCurrentLangPack() : null;
  if (!pack || !Array.isArray(pack.academyTechNames) || !Array.isArray(pack.academyGroups)) return;
  const names = pack.academyTechNames;
  const groups = pack.academyGroups;
  const rows = container.querySelectorAll(".tech-row");
  if (rows.length === ACADEMY_TECHS.length) {
    const header = container.querySelector(".tech-header").children;
    [t("academyTechLabel"), t("academyFromShort"), t("academyToShort")].forEach((label, index) => {
      header[index].textContent = label;
    });
    container.querySelectorAll(".tech-group:not(.tech-header)").forEach((group, index) => {
      group.textContent = groups[index];
    });
    rows.forEach((row, index) => {
      row.firstElementChild.textContent = names[index];
      [[".tech-from", "academyStartLevel"], [".tech-to", "academyTargetLevel"]].forEach(([selector, key]) => {
        const input = row.querySelector(selector);
        input.setAttribute("aria-label", t(key));
        input.previousElementSibling.textContent = t(key);
      });
    });
    return;
  }
  const oldValues = new Map(Array.from(container.querySelectorAll(".tech-row")).map(row => [
    row.dataset.index,
    [row.querySelector(".tech-from").value, row.querySelector(".tech-to").value]
  ]));
  container.innerHTML = "";
  const header = document.createElement("div");
  header.className = "tech-header tech-group";
  header.innerHTML = "<span>" + escapeHtml(t("academyTechLabel")) + "</span><span>" +
    escapeHtml(t("academyFromShort")) + "</span><span>" + escapeHtml(t("academyToShort")) + "</span>";
  container.appendChild(header);
  ACADEMY_TECHS.forEach(tech => {
    if (tech.index % 10 === 0) {
      const group = document.createElement("div");
      group.className = "tech-group";
      group.textContent = groups[tech.group];
      container.appendChild(group);
    }
    const values = oldValues.get(String(tech.index)) || ["0", "1"];
    const row = document.createElement("div");
    row.className = "tech-row";
    row.dataset.index = tech.index;
    row.innerHTML = '<span>' + escapeHtml(names[tech.index]) + '</span>' +
      '<label><span class="hidden">' + escapeHtml(t("academyStartLevel")) + '</span><input id="academyFrom' + tech.index + '" class="tech-from" type="number" min="0" max="30" value="' + escapeHtml(values[0]) + '" aria-label="' + escapeHtml(t("academyStartLevel")) + '"></label>' +
      '<label><span class="hidden">' + escapeHtml(t("academyTargetLevel")) + '</span><input id="academyTo' + tech.index + '" class="tech-to" type="number" min="0" max="30" value="' + escapeHtml(values[1]) + '" aria-label="' + escapeHtml(t("academyTargetLevel")) + '"></label>';
    container.appendChild(row);
  });
}

function applyAcademyLevels() {
  const from = Number(cReadText("academyDefaultFrom", "0"));
  const to = Number(cReadText("academyDefaultTo", "1"));
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from || to > 30) {
    const output = cGet("academyOut");
    if (!output) return;
    output.classList.remove("hidden");
    output.classList.add("danger");
    output.textContent = t("academyInvalidLevels");
    return;
  }
  document.querySelectorAll(".tech-row").forEach(row => {
    row.querySelector(".tech-from").value = from;
    row.querySelector(".tech-to").value = to;
  });
  calcWarAcademy();
}

function calcWarAcademy() {
  const output = document.getElementById("academyOut");
  if (!output) return;
  output.classList.remove("hidden", "danger");
  const rows = Array.from(document.querySelectorAll(".tech-row"));
  const customScale = Math.max(0.1, cReadFloat("academyCustomScale", 100, 10, 500) / 100);
  const totals = { dust: 0, gold: 0, tg: 0, hours: 0, levels: 0 };
  const groupLevels = [0, 0, 0];
  const maxLevelsPerGroup = 10 * 30;
  const hardCosts = {
    oneType: { dust: 13421, gold: 3974000, tg: 10324 },
    threeTypes: { dust: 40263, gold: 11922000, tg: 30972 },
    full: { dust: 82122, gold: 24120000, tg: 63171 }
  };
  for (const row of rows) {
    const index = Number(row.dataset.index);
    const from = Number(row.querySelector(".tech-from").value);
    const to = Number(row.querySelector(".tech-to").value);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from || to > 30) {
      showCalcError(output, t("academyInvalidLevels"));
      return;
    }
    const upgradedLevels = Math.max(0, to - from);
    totals.levels += upgradedLevels;
    groupLevels[Math.floor(index / 10)] += upgradedLevels;

    // Czas badań zostaje estymacją do planowania.
    for (let level = from + 1; level <= to; level++) {
      totals.hours += (1.5 + index * 0.18) * Math.pow(1.11, level - 1) * customScale;
    }
  }
  const activeGroups = groupLevels.filter(levels => levels > 0).length;
  const groupProgress = groupLevels.map(levels => Math.min(1, levels / maxLevelsPerGroup));
  const averageProgress = activeGroups > 0
    ? groupProgress.reduce((sum, progress) => sum + progress, 0) / activeGroups
    : 0;
  const oneTypeProgressSum = groupProgress.reduce((sum, progress) => sum + progress, 0);

  totals.dust = Math.round(hardCosts.oneType.dust * oneTypeProgressSum);
  totals.gold = Math.round(hardCosts.oneType.gold * oneTypeProgressSum);
  totals.tg = Math.round(hardCosts.oneType.tg * oneTypeProgressSum);

  if (activeGroups === 3) {
    const extraDust = hardCosts.full.dust - hardCosts.threeTypes.dust;
    const extraGold = hardCosts.full.gold - hardCosts.threeTypes.gold;
    const extraTg = hardCosts.full.tg - hardCosts.threeTypes.tg;
    totals.dust += Math.round(extraDust * averageProgress * customScale);
    totals.gold += Math.round(extraGold * averageProgress * customScale);
    totals.tg += Math.round(extraTg * averageProgress * customScale);
  }

  totals.dust = Math.max(0, Math.round(totals.dust * customScale));
  totals.gold = Math.max(0, Math.round(totals.gold * customScale));
  totals.tg = Math.max(0, Math.round(totals.tg * customScale));

  output.classList.remove("danger");
  output.innerHTML = '<div><strong>' + t("academyTotalTitle") + " " + totals.levels + " " + t("academyLevels") +
    " • " + t("calcMultiplierLabel") + ": " + Math.round(customScale * 100) + "%</strong></div>" +
    '<div class="result-summary-block">' +
    formatSummaryLine(t("academyDust"), 0, totals.dust) +
    formatSummaryLine("Gold", 0, totals.gold) +
    formatSummaryLine(t("pointsTg"), 0, totals.tg) +
    formatSummaryLine(t("academyTime"), 0, totals.hours, value => value.toFixed(1) + "h") +
    "</div>";
}

function calcAdvancedTruegold() {
  const current = Number(cReadText("atgCurrent", "0"));
  const target = Number(cReadText("atgTarget", "0"));
  const owned = Math.max(0, Number(cReadText("atgOwned", "0")) || 0);
  const baseCost = Math.max(1, cReadFloat("atgBaseCost", 10, 1));
  const growth = Math.max(1, cReadFloat("atgGrowth", 1.12, 1));
  const output = cGet("advancedTgOut");
  if (!output) return;
  output.classList.remove("hidden", "danger");
  if (!Number.isInteger(current) || !Number.isInteger(target) || current < 0 || target > 30 || target <= current) {
    showCalcError(output, t("advancedTgInvalid"));
    return;
  }
  let required = 0;
  for (let level = current + 1; level <= target; level++) required += Math.round(baseCost * Math.pow(growth, level - 1));
  output.classList.remove("danger");
  output.innerHTML = '<div><strong>' + t("advancedTgResult") + " (" + tf("advancedTgParams", { baseCost, multiplier: growth.toFixed(2) }) + ")</strong></div>" +
    '<div class="result-summary-block">' +
    formatSummaryLine(t("ownedTemperedTg"), owned, required) +
    "</div>";
}

/* ==========================================================================
   TOP 3 EXPEDITION HERO GEAR OPTIMIZER ENGINE
   ========================================================================== */
function getMasteryHammerCost(curM) {
  if (curM < 5) return 10 + curM * 5;
  if (curM < 10) return 35 + (curM - 5) * 15;
  if (curM < 15) return 120 + (curM - 10) * 30;
  return 280 + (curM - 15) * 60;
}

function calcTop3Gear() {
  const out = cGet("top3Out");
  if (!out) return;
  const goal = cReadText("heroOptGoal", "balanced");
  const budHam = Math.max(0, cReadInt("budHam", 0, 0));
  const budMit = Math.max(0, cReadInt("budMit", 0, 0));

  const wMap = {
    balanced: { infPrio: 1.00, arcPrio: 1.00, cavPrio: 1.25, sec: 1.65 },
    bear:     { infPrio: 1.20, arcPrio: 0.90, cavPrio: 1.05, sec: 1.70 },
    pvp:      { infPrio: 0.90, arcPrio: 1.05, cavPrio: 1.30, sec: 1.60 }
  };
  const w = wMap[goal] || wMap.balanced;

  const items = [
    { hero: t("gearInfantry"), piece: t("gearChestHp"), lvl: cReadInt("infC", 0, 0), mast: cReadInt("infM", 0, 0), weight: w.infPrio, prio: true },
    { hero: t("gearInfantry"), piece: t("gearGlovesHp"), lvl: cReadInt("infG", 0, 0), mast: cReadInt("infM", 0, 0), weight: w.infPrio, prio: true },
    { hero: t("gearInfantry"), piece: t("gearHelm"), lvl: cReadInt("infH", 0, 0), mast: cReadInt("infM", 0, 0), weight: w.sec, prio: false },
    { hero: t("gearInfantry"), piece: t("gearBoots"), lvl: cReadInt("infB", 0, 0), mast: cReadInt("infM", 0, 0), weight: w.sec, prio: false },

    { hero: t("gearArchers"), piece: t("gearHelmLethality"), lvl: cReadInt("arcH", 0, 0), mast: cReadInt("arcM", 0, 0), weight: w.arcPrio, prio: true },
    { hero: t("gearArchers"), piece: t("gearBootsLethality"), lvl: cReadInt("arcB", 0, 0), mast: cReadInt("arcM", 0, 0), weight: w.arcPrio, prio: true },
    { hero: t("gearArchers"), piece: t("gearChestHp").replace(/\s*[\(（].*$/, ""), lvl: cReadInt("arcC", 0, 0), mast: cReadInt("arcM", 0, 0), weight: w.sec, prio: false },
    { hero: t("gearArchers"), piece: t("gearGlovesHp").replace(/\s*[\(（].*$/, ""), lvl: cReadInt("arcG", 0, 0), mast: cReadInt("arcM", 0, 0), weight: w.sec, prio: false },

    { hero: t("gearCavalry"), piece: t("gearHelmLethality"), lvl: cReadInt("cavH", 0, 0), mast: cReadInt("cavM", 0, 0), weight: w.cavPrio, prio: true },
    { hero: t("gearCavalry"), piece: t("gearBootsLethality"), lvl: cReadInt("cavB", 0, 0), mast: cReadInt("cavM", 0, 0), weight: w.cavPrio, prio: true },
    { hero: t("gearCavalry"), piece: t("gearChestHp").replace(/\s*[\(（].*$/, ""), lvl: cReadInt("cavC", 0, 0), mast: cReadInt("cavM", 0, 0), weight: w.sec + 0.15, prio: false },
    { hero: t("gearCavalry"), piece: t("gearGlovesHp").replace(/\s*[\(（].*$/, ""), lvl: cReadInt("cavG", 0, 0), mast: cReadInt("cavM", 0, 0), weight: w.sec + 0.15, prio: false }
  ];

  items.sort((a, b) => (a.lvl * a.weight) - (b.lvl * b.weight));
  const best = items[0];
  const second = items[1];

  const mastQueue = [
    { hero: t("gearInfantryFocus"), m: cReadInt("infM", 0, 0), w: w.infPrio },
    { hero: t("gearArchersFocus"), m: cReadInt("arcM", 0, 0), w: w.arcPrio },
    { hero: t("gearCavalryFocus"), m: cReadInt("cavM", 0, 0), w: w.cavPrio }
  ];
  let remHam = budHam;
  const mastSteps = [];
  let guard = 0;
  while (remHam > 0 && guard < 60) {
    guard++;
    mastQueue.sort((a, b) => (a.m * a.w) - (b.m * b.w));
    const target = mastQueue[0];
    if (target.m >= 20) break;
    const cost = getMasteryHammerCost(target.m);
    if (remHam >= cost) {
      remHam -= cost;
      target.m++;
      mastSteps.push(tf("gearMasteryStep", { hero: target.hero, level: target.m, cost: cost }));
    } else {
      break;
    }
  }

  const redReady = items.filter(it => it.prio && it.lvl >= 100 && it.mast >= 10);
  const nearRed = items.filter(it => it.prio && (it.lvl >= 85 || it.mast >= 8) && !(it.lvl >= 100 && it.mast >= 10));

  let html = '<div><strong>' + tf("gearPriority", { hero: best.hero, piece: best.piece, level: best.lvl }) + '</strong></div>';
  html += '<div style="margin-top:4px;color:var(--info)"><strong>' + tf("gearNextTarget", { hero: second.hero, piece: second.piece, level: second.lvl }) + '</strong></div>';

  mastQueue.sort((a, b) => (a.m * a.w) - (b.m * b.w));
  const nextMastery = mastQueue[0];
  const nextMasteryCost = nextMastery.m < 20 ? getMasteryHammerCost(nextMastery.m) : 0;
  window.recordCalculatorComputation?.("top3Out", {
    priorityLevel: best.lvl, nextPriorityLevel: second.lvl, hammersSpent: budHam - remHam,
    hammersRemaining: remHam, masterySteps: mastSteps.length, nextMasteryCost,
    nextMasteryMissing: Math.max(0, nextMasteryCost - remHam), redReady: redReady.length, nearRed: nearRed.length
  });
  html += '<div class="result-summary-block"><div class="info-box">' +
    tf("gearHammerPlanSummary", {
      available: budHam.toLocaleString(),
      spent: (budHam - remHam).toLocaleString(),
      remaining: remHam.toLocaleString(),
      mithril: budMit.toLocaleString()
    }) + "</div></div>";

  if (mastSteps.length > 0) {
    html += '<div style="margin-top:8px"><strong>' + tf("gearHammerPlan", { amount: budHam, remaining: remHam }) + '</strong></div>';
    mastSteps.slice(0, 6).forEach((st, idx) => {
      html += '<div class="step-item"><span>' + (idx + 1) + '. ' + st + '</span><span class="badge">MASTERY</span></div>';
    });
  } else if (nextMasteryCost > 0) {
    html += '<div style="margin-top:6px;color:var(--muted)">' + tf("gearHammerNext", { amount: budHam, cost: nextMasteryCost }) + '</div>';
  }

  if (nextMasteryCost > 0) {
    html += '<div style="margin-top:6px;color:var(--err)">' + tf("gearHammerNextMissing", {
      level: nextMastery.m + 1,
      cost: nextMasteryCost.toLocaleString(),
      missing: Math.max(0, nextMasteryCost - remHam).toLocaleString()
    }) + "</div>";
  }

  if (redReady.length > 0) {
    html += '<div style="margin-top:6px;color:var(--red-gear)">' + tf("gearRedReady", { items: redReady.map(r => r.hero + " " + r.piece).join(", "), amount: budMit }) + '</div>';
  } else if (nearRed.length > 0) {
    html += '<div style="margin-top:6px;color:var(--accent)">' + tf("gearNearRed", { items: nearRed.map(r => r.hero + " " + r.piece + " [Lv " + r.lvl + ", M" + r.mast + "]").join(", ") }) + '</div>';
  }

  html += '<div style="color:var(--muted);font-size:12px;margin-top:6px">' + t("gearRedWarning") + '</div>';
  out.classList.remove("hidden");
  out.innerHTML = html;
}

/* ==========================================================================
   EXCLUSIVE WEAPONS, 18 CHARMS & GOVERNOR GEAR
   ========================================================================== */
function calcWidgets() {
  const cur = cReadInt("widCur", 0, 0, 9);
  const tar = cReadInt("widTar", 0, 0, 10);
  const owned = Math.max(0, cReadInt("widOwned", 0, 0));
  const out = cGet("widgetOut");
  if (!out) return;
  out.classList.remove("hidden");

  const costs = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50];
  if (tar <= cur || tar > costs.length || cur >= costs.length) {
    showCalcError(out, t("invalidTargetLevel"));
    return;
  }
  let needed = 0;
  for (let i = cur; i < tar; i++) needed += costs[i];
  const kvkPts = needed * 8000;

  window.recordCalculatorComputation?.("widgetOut", { needed, missing: Math.max(0, needed - owned), kvkPts });
  out.classList.remove("danger");
  out.innerHTML = '<div><strong>' + tf("widgetRequired", { current: cur, target: tar }) + '</strong></div>' +
    '<div class="result-summary-block">' +
    formatSummaryLine("Widgety", owned, needed) +
    '</div>' +
    '<div style="margin-top:8px"><strong>' + tf("widgetKvkPoints", { points: kvkPts.toLocaleString() }) + "</strong></div>";
}

const CHARM_COSTS = {
  1: { g: 5, d: 5, s: 0, stat: 1.5, score: 150 }, 2: { g: 15, d: 15, s: 0, stat: 2.0, score: 300 },
  3: { g: 40, d: 40, s: 0, stat: 2.5, score: 600 }, 4: { g: 100, d: 100, s: 0, stat: 3.0, score: 1200 },
  5: { g: 180, d: 180, s: 0, stat: 3.5, score: 2000 }, 6: { g: 280, d: 280, s: 0, stat: 4.0, score: 3000 },
  7: { g: 400, d: 400, s: 0, stat: 4.5, score: 4200 }, 8: { g: 550, d: 550, s: 0, stat: 5.0, score: 5600 },
  9: { g: 720, d: 720, s: 0, stat: 5.5, score: 7200 }, 10: { g: 920, d: 920, s: 0, stat: 6.0, score: 9000 },
  11: { g: 1150, d: 1150, s: 10, stat: 6.5, score: 11000 }, 12: { g: 1400, d: 1400, s: 20, stat: 7.0, score: 13500 }
};
const CHIEF_GEAR_TIERS = ["green", "blue", "purple", "purple1", "purple2", "purple3", "gold", "gold1", "gold2", "gold3", "red", "red3"];
const CHIEF_GEAR_STEP_COSTS = [
  { s: 1500, t: 15, v: 0, score: 1200 }, { s: 4500, t: 45, v: 0, score: 2500 },
  { s: 8000, t: 80, v: 0, score: 3800 }, { s: 12000, t: 120, v: 0, score: 5000 },
  { s: 16000, t: 160, v: 0, score: 6500 }, { s: 22000, t: 220, v: 15, score: 9000 },
  { s: 28000, t: 280, v: 30, score: 12000 }, { s: 35000, t: 350, v: 50, score: 15500 },
  { s: 42000, t: 420, v: 75, score: 19500 }, { s: 55000, t: 550, v: 110, score: 26000 },
  { s: 180000, t: 1800, v: 360, score: 85000 }
];
const CHIEF_GEAR_TIER_KEYS = [
  "optTierGreen", "optTierBlue", "optTierPurple", "optTierPurple1", "optTierPurple2",
  "optTierPurple3", "optTierGold", "optTierGold1", "optTierGold2", "optTierGold3",
  "optTierRed", "optTierRed3"
];

function getCharmStepCost(lvl) {
  if (CHARM_COSTS[lvl]) return CHARM_COSTS[lvl];
  return { g: 1700 + (lvl - 12) * 350, d: 1700 + (lvl - 12) * 350, s: 35 + (lvl - 12) * 20, stat: 7.5, score: 16500 + (lvl - 12) * 3500 };
}

function buildCharmUpgradeRecommendations(slots) {
  const available = {
    guides: Math.max(0, cReadInt("cGuides", 0, 0)),
    designs: Math.max(0, cReadInt("cDesigns", 0, 0)),
    secrets: Math.max(0, cReadInt("cSecrets", 0, 0))
  };
  const recommendations = slots.filter(slot => slot.lvl < 22).map(slot => {
    const cost = getCharmStepCost(slot.lvl);
    const totalCost = cost.g + cost.d + cost.s;
    const ratio = totalCost > 0 ? cost.stat / totalCost : 0;
    const missing = [
      { key: "optCharmGuides", amount: Math.max(0, cost.g - available.guides) },
      { key: "optCharmDesigns", amount: Math.max(0, cost.d - available.designs) },
      { key: "optCharmSecrets", amount: Math.max(0, cost.s - available.secrets) }
    ].filter(item => item.amount > 0);
    return { ...slot, cost, ratio, missing };
  }).sort((a, b) => b.ratio - a.ratio || b.cost.stat - a.cost.stat || a.lvl - b.lvl).slice(0, 3);

  const gearSnapshot = Array.from({ length: 6 }, (_, index) => {
    const select = cGet("chiefGearSlot" + (index + 1));
    const value = select?.selectedOptions?.[0]?.textContent?.trim() || t("optimizerChooseRank");
    return '<div><span>' + t("optimizerChiefSlot") + " " + (index + 1) +
      '</span><span>' + escapeHtml(value) + "</span></div>";
  }).join("");

  let html = '<section class="optimizer-roi"><h3>' + t("optimizerNextUpTitle") + '</h3><p class="optimizer-roi-detail">' +
    t("optimizerRoiHint") + '</p><h4>' + t("optimizerCharmRoiTitle") + '</h4><div class="chief-gear-snapshot">' +
    gearSnapshot + '</div>';
  if (recommendations.length === 0) {
    html += '<p class="badge optimal">' + t("optimizerMaxed") + "</p>";
  } else {
    html += '<div class="optimizer-roi-list">' + recommendations.map((item, index) => {
      const status = item.missing.length === 0 ? "ready" : "bottleneck";
      const statusText = item.missing.length === 0 ? t("optimizerReady") :
        t("optimizerBottleneck") + ": " + item.missing.map(material =>
          t(material.key) + " −" + material.amount.toLocaleString()
        ).join(", ");
      return '<article class="optimizer-roi-item"><strong>' + (index + 1) + ". " + escapeHtml(item.label) +
        " · " + item.lvl + " → " + (item.lvl + 1) + '</strong><span class="badge info">' +
        tf("optimizerRoiStat", {
          gain: item.cost.stat.toLocaleString(undefined, { maximumFractionDigits: 1 }),
          ratio: item.ratio.toLocaleString(undefined, { maximumFractionDigits: 4 })
        }) + '</span><span class="optimizer-roi-detail">' +
        tf("optimizerRoiCost", {
          guides: item.cost.g.toLocaleString(),
          designs: item.cost.d.toLocaleString(),
          secrets: item.cost.s.toLocaleString()
        }) + '</span><span class="badge ' + status + '">' + statusText + "</span></article>";
    }).join("") + "</div>";
  }

  const availableGear = {
    satin: Math.max(0, cReadInt("ggSatin", 0, 0)),
    threads: Math.max(0, cReadInt("ggThreads", 0, 0)),
    vision: Math.max(0, cReadInt("ggVision", 0, 0))
  };
  const gearRecommendations = Array.from({ length: 6 }, (_, index) => {
    const slot = index + 1;
    const rank = cReadText("chiefGearSlot" + slot);
    const rankIndex = CHIEF_GEAR_TIERS.indexOf(rank);
    if (rankIndex < 0 || rankIndex >= CHIEF_GEAR_STEP_COSTS.length) return null;
    const cost = CHIEF_GEAR_STEP_COSTS[rankIndex];
    const totalCost = cost.s + cost.t + cost.v;
    return {
      slot,
      rankIndex,
      cost,
      score: cost.score * 36,
      ratio: totalCost > 0 ? (cost.score * 36) / totalCost : 0,
      missing: [
        { key: "optOwnedSatin", amount: Math.max(0, cost.s - availableGear.satin) },
        { key: "optOwnedThreads", amount: Math.max(0, cost.t - availableGear.threads) },
        { key: "optOwnedVision", amount: Math.max(0, cost.v - availableGear.vision) }
      ].filter(item => item.amount > 0)
    };
  }).filter(Boolean).sort((a, b) => b.ratio - a.ratio || a.slot - b.slot).slice(0, 3);

  html += '<h4>' + t("optimizerChiefGearRoiTitle") + '</h4><p class="optimizer-roi-detail">' +
    t("optimizerChiefGearRoiHint") + '</p>';
  if (gearRecommendations.length === 0) {
    html += '<p class="badge optimal">' + t("optimizerChiefGearRanksMissing") + "</p>";
  } else {
    html += '<div class="optimizer-roi-list">' + gearRecommendations.map((item, index) => {
      const status = item.missing.length === 0 ? "ready" : "bottleneck";
      const statusText = item.missing.length === 0 ? t("optimizerReady") :
        t("optimizerBottleneck") + ": " + item.missing.map(material =>
          t(material.key) + " −" + material.amount.toLocaleString()
        ).join(", ");
      return '<article class="optimizer-roi-item gear-roi-item"><strong>' + (index + 1) + ". " +
        escapeHtml(t("optimizerChiefSlot") + " " + item.slot) + " · " +
        escapeHtml(t(CHIEF_GEAR_TIER_KEYS[item.rankIndex])) + " → " +
        escapeHtml(t(CHIEF_GEAR_TIER_KEYS[item.rankIndex + 1])) +
        '</strong><span class="badge info">' + tf("optimizerChiefGearRoi", {
          points: item.score.toLocaleString(),
          ratio: item.ratio.toLocaleString(undefined, { maximumFractionDigits: 2 })
        }) + '</span><span class="optimizer-roi-detail">' +
        tf("optimizerChiefGearCost", {
          satin: item.cost.s.toLocaleString(),
          threads: item.cost.t.toLocaleString(),
          vision: item.cost.v.toLocaleString()
        }) + '</span><span class="badge ' + status + '">' + statusText + "</span></article>";
    }).join("") + "</div>";
  }
  return html + "</section>";
}

function calcGovCharms() {
  let remG = Math.max(0, cReadInt("cGuides", 0, 0));
  let remD = Math.max(0, cReadInt("cDesigns", 0, 0));
  let remS = Math.max(0, cReadInt("cSecrets", 0, 0));

  const slots = [];
  const names = {
    inf: t("charmInfantry") + " (" + t("charmCoatPants") + ")",
    arc: t("charmArchers") + " (" + t("charmRingCane") + ")",
    cav: t("charmCavalry") + " (" + t("charmHatWatch") + ")"
  };
  const weights = { inf: 1.00, arc: 0.98, cav: 1.22 };
  let levelsValid = true;

  ["inf", "arc", "cav"].forEach(type => {
    for (let i = 1; i <= 6; i++) {
      const el = document.getElementById("ch_" + type + "_" + i);
      const rawLevel = el?.value.trim() || "";
      const lvl = Number(rawLevel);
      if (!Number.isInteger(lvl) || lvl < 1 || lvl > 22) {
        levelsValid = false;
        continue;
      }
      slots.push({ label: names[type] + " #" + i, lvl: lvl, w: weights[type] });
    }
  });
  if (!levelsValid || slots.length !== 18) {
    const out = cGet("govOut");
    if (out) {
      out.classList.remove("hidden");
      showCalcError(out, t("optimizerMissingLevels"));
    }
    return;
  }
  const recommendationsHtml = buildCharmUpgradeRecommendations(slots);

  const queue = [];
  let totalStatGain = 0, totalCharmScore = 0, guard = 0;
  while (guard < 40) {
    guard++;
    slots.sort((a, b) => (a.lvl * a.w) - (b.lvl * b.w));
    const best = slots[0];
    if (best.lvl >= 22) break;
    const cost = getCharmStepCost(best.lvl);
    if (remG >= cost.g && remD >= cost.d && remS >= cost.s) {
      remG -= cost.g; remD -= cost.d; remS -= cost.s;
      const fromLvl = best.lvl;
      best.lvl++;
      totalStatGain += cost.stat;
      totalCharmScore += cost.score;
      queue.push({ label: best.label, from: fromLvl, to: best.lvl, cost: cost });
    } else break;
  }

  const out = cGet("govOut");
  if (!out) return;
  out.classList.remove("hidden", "danger");
  slots.sort((a, b) => (a.lvl * a.w) - (b.lvl * b.w));
  const nextUp = slots[0];
  const nextCost = getCharmStepCost(nextUp.lvl);

  window.recordCalculatorComputation?.("govOut", {
    upgrades: queue.length, totalStatGain, totalCharmScore, kvkPts: totalCharmScore * 70,
    guidesRemaining: remG, designsRemaining: remD, secretsRemaining: remS,
    nextLevel: nextUp.lvl, nextGuides: nextCost.g, nextDesigns: nextCost.d, nextSecrets: nextCost.s
  });
  let html = recommendationsHtml + '<div><strong>' + tf("charmPriority", { slot: nextUp.label, level: nextUp.lvl }) + '</strong></div>';
  if (queue.length > 0) {
    html += '<div style="margin-top:8px"><strong>' + tf("charmQueue", { count: queue.length }) + '</strong></div>';
    queue.slice(0, 10).forEach((q, idx) => {
      html += '<div class="step-item"><span>' + (idx + 1) + '. <strong>' + q.label + '</strong>: ' + tf("charmQueueStep", { from: q.from, to: q.to, guides: q.cost.g, designs: q.cost.d }) + '</span><span class="badge ok">+' + q.cost.stat + '%</span></div>';
    });
    html += '<div style="margin-top:8px;color:var(--ok)">' + tf("charmTotalGain", { stats: totalStatGain.toFixed(1), score: totalCharmScore.toLocaleString(), points: (totalCharmScore * 70).toLocaleString() }) + '</div>';
  } else {
    html += '<div style="margin-top:6px;color:var(--accent)">' + tf("charmShortage", { slot: nextUp.label, level: nextUp.lvl, next: nextUp.lvl + 1, guides: nextCost.g, designs: nextCost.d }) + '</div>';
  }
  out.innerHTML = html;
}

function calcGovGear() {
  const cIdx = CHIEF_GEAR_TIERS.indexOf(cReadText("ggCur"));
  const tIdx = CHIEF_GEAR_TIERS.indexOf(cReadText("ggTar"));
  const pieces = Math.max(1, Math.min(6, cReadInt("ggPieces", 1, 1)));
  const ownS = cReadInt("ggSatin", 0, 0);
  const ownT = cReadInt("ggThreads", 0, 0);
  const ownV = cReadInt("ggVision", 0, 0);

  const out = cGet("ggOut");
  if (!out) return;
  out.classList.remove("hidden");
  if (cIdx < 0 || tIdx < 0 || tIdx <= cIdx || tIdx > CHIEF_GEAR_STEP_COSTS.length) {
    showCalcError(out, t("invalidTargetRank"));
    return;
  }
  let reqS = 0, reqT = 0, reqV = 0, gainScore = 0;
  for (let i = cIdx; i < tIdx; i++) {
    reqS += CHIEF_GEAR_STEP_COSTS[i].s * pieces; reqT += CHIEF_GEAR_STEP_COSTS[i].t * pieces;
    reqV += CHIEF_GEAR_STEP_COSTS[i].v * pieces; gainScore += CHIEF_GEAR_STEP_COSTS[i].score * pieces;
  }
  window.recordCalculatorComputation?.("ggOut", {
    reqS, reqT, reqV, missingS: Math.max(0, reqS - ownS), missingT: Math.max(0, reqT - ownT),
    missingV: Math.max(0, reqV - ownV), gainScore, kvkPts: gainScore * 36
  });
  out.classList.remove("danger");
  out.innerHTML = '<div><strong>' + tf("govGearCost", { count: pieces }) + '</strong></div>' +
    '<div class="result-summary-block">' +
    formatSummaryLine("Satin", ownS, reqS) +
    formatSummaryLine("Gilded Threads", ownT, reqT) +
    formatSummaryLine("Artisan Vision", ownV, reqV) +
    "</div>" +
    '<div style="margin-top:8px;color:var(--ok)"><strong>' + tf("govGearKvk", { points: (gainScore * 36).toLocaleString() }) + "</strong></div>";
}
/* ==========================================================================
   TROOPS, BATCH HEALING, KVK TRIAGE (90%), TIMERS & STOREHOUSE
   ========================================================================== */
function formatSeconds(sec) {
  if (!Number.isFinite(sec)) return "0m 0s";
  sec = Math.max(0, Math.round(sec));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const parts = [];
  if (d > 0) parts.push(d + "d");
  if (h > 0 || d > 0) parts.push(h + "h");
  parts.push(m + "m");
  if (d === 0 && h === 0) parts.push(s + "s");
  return parts.join(" ");
}

function togglePromoFrom() {
  const mode = cReadText("trMode", "train");
  const wrap = cGet("trFromWrap");
  if (!wrap) return;
  if (mode === "promo") wrap.classList.remove("hidden");
  else wrap.classList.add("hidden");
}

function calcTroops() {
  const out = cGet("troopOut");
  const mode = cReadText("trMode", "train");
  const fromTier = cReadText("trFromTier", "t9");
  const tier = cReadText("trTier", "t10");
  const count = Math.max(1, cReadInt("trCount", 1, 1));
  const baseSpeed = Math.max(0, cReadFloat("trSpeed", 0, 0));
  const buffSpeed = Math.max(0, cReadFloat("trBuff", 0, 0));
  if (!out) return;
  const totalSpeed = baseSpeed + buffSpeed;

  const tierData = {
    t6:  { sec: 28,  kvkPts: 150,  bread: 180,  wood: 140, stone: 40,  iron: 15 },
    t7:  { sec: 38,  kvkPts: 240,  bread: 260,  wood: 200, stone: 60,  iron: 22 },
    t8:  { sec: 50,  kvkPts: 360,  bread: 380,  wood: 290, stone: 85,  iron: 32 },
    t9:  { sec: 66,  kvkPts: 540,  bread: 560,  wood: 430, stone: 130, iron: 48 },
    t10: { sec: 88,  kvkPts: 800,  bread: 850,  wood: 650, stone: 200, iron: 75 },
    t11: { sec: 118, kvkPts: 1200, bread: 1350, wood: 1050,stone: 340, iron: 125 }
  };

  const tTarget = tierData[tier];
  if (!tTarget) {
    showCalcError(out, t("invalidTargetLevel"));
    return;
  }
  let unitSec = tTarget.sec;
  let unitPts = tTarget.kvkPts;
  let unitBread = tTarget.bread, unitWood = tTarget.wood, unitStone = tTarget.stone, unitIron = tTarget.iron;

  if (mode === "promo") {
    const tFrom = tierData[fromTier];
    if (!tFrom) {
      showCalcError(out, t("invalidTargetLevel"));
      return;
    }
    unitSec = Math.max(4, tTarget.sec - tFrom.sec);
    unitPts = Math.max(50, tTarget.kvkPts - tFrom.kvkPts);
    unitBread = Math.max(20, tTarget.bread - tFrom.bread);
    unitWood  = Math.max(15, tTarget.wood - tFrom.wood);
    unitStone = Math.max(5,  tTarget.stone - tFrom.stone);
    unitIron  = Math.max(2,  tTarget.iron - tFrom.iron);
  }

  const realSec = (count * unitSec) / (1 + totalSpeed / 100);
  const speedMins = Math.ceil(realSec / 60);
  const troopPts = count * unitPts;
  const speedupPts = speedMins * 30;
  const bagSpeedMins = window.DoaGameMath ?
    window.DoaGameMath.speedupMinutes({
      m1: cReadInt("sp1m", 0, 0),
      m5: cReadInt("sp5m", 0, 0),
      h1: cReadInt("sp1h", 0, 0),
      h3: cReadInt("sp3h", 0, 0),
      h8: cReadInt("sp8h", 0, 0),
      h24: cReadInt("sp24h", 0, 0)
    }) : 0;

  window.recordCalculatorComputation?.("troopOut", {
    realSec, speedMins, troopPts, speedupPts, bagSpeedMins,
    bread: count * unitBread, wood: count * unitWood, stone: count * unitStone, iron: count * unitIron
  });
  out.classList.remove("hidden");
  out.classList.remove("danger");
  out.innerHTML =
    '<div><strong>' + t("troopTime") + "</strong> " + formatSeconds(realSec) + " (" + tf("troopSpeedups", { count: speedMins }) + ")</div>" +
    '<div class="result-summary-block">' +
    formatSummaryLine(t("troopSpeedupsLabel"), bagSpeedMins, speedMins) +
    formatSummaryLine(t("troopKvk"), troopPts + speedupPts, troopPts + speedupPts) +
    "</div>" +
    '<div style="font-size:12px;color:var(--muted);margin-top:4px">' + t("calcDetailsLabel") + ': ' + tf("troopKvkBreakdown", { troops: troopPts.toLocaleString(), speedups: speedupPts.toLocaleString() }) + "</div>" +
    '<div style="font-size:12px;color:var(--info);margin-top:4px">' + t("troopResources") + ' 🍞 ' + (count * unitBread).toLocaleString() + ' | 🪵 ' + (count * unitWood).toLocaleString() + ' | 🪨 ' + (count * unitStone).toLocaleString() + ' | ⛓️ ' + (count * unitIron).toLocaleString() + '</div>';
}

function calcHeal() {
  const wounded = Math.max(1, cReadInt("wTotal", 0, 0));
  const batch = Math.max(100, cReadInt("wBatch", 2500, 1));
  const hSpeed = Math.max(0, cReadFloat("hSpeed", 0, 0));
  const helps = Math.max(1, Math.min(40, cReadInt("hHelps", 25, 1)));
  const autoHelpWindow = Math.max(1, Math.min(1440, cReadInt("healAutoWindow", 30, 1)));
  const dead = Math.max(0, cReadInt("kvkDead", 0, 0));
  const gemBonus = cReadInt("triageGems", 0, 0);

  const healingBatches = window.DoaGameMath?.healingBatches(wounded, batch) ||
    { count: Math.ceil(wounded / batch), lastBatch: wounded % batch || batch };
  const batches = healingBatches.count;
  const embassyHelpSeconds = 97;
  const freeBatchSize = Math.max(1, Math.floor((helps * embassyHelpSeconds * (1 + hSpeed / 100)) / 3.2));
  const freeHealingBatches = window.DoaGameMath?.healingBatches(wounded, freeBatchSize) ||
    { count: Math.ceil(wounded / freeBatchSize), lastBatch: wounded % freeBatchSize || freeBatchSize };
  const freeBatchCount = freeHealingBatches.count;
  const finalFreeBatch = freeHealingBatches.lastBatch;
  const rawBatchSec = (batch * 3.2) / (1 + hSpeed / 100);
  const instantHealSec = helps * embassyHelpSeconds;
  const finalBatchSec = Math.max(0, rawBatchSec - instantHealSec);
  const targetSec = autoHelpWindow * 60;
  let low = 0;
  let high = Math.max(1, wounded);
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const rawSec = (mid * 3.2) / (1 + hSpeed / 100);
    const instantMidSec = helps * embassyHelpSeconds;
    if (Math.max(0, rawSec - instantMidSec) <= targetSec) low = mid;
    else high = mid - 1;
  }
  const recommendedBatch = low;

  const kvkPct = 30 + gemBonus + 50;
  const kvkSaved = Math.floor(dead * (kvkPct / 100));
  const enlistSaved = Math.floor(dead * 0.70);

  const out = cGet("healOut");
  if (!out) return;
  window.recordCalculatorComputation?.("healOut", {
    batches, freeBatchSize, freeBatchCount, finalFreeBatch, rawBatchSec, finalBatchSec,
    recommendedBatch, kvkPct, kvkSaved, enlistSaved
  });
  out.classList.remove("hidden");
  out.classList.remove("danger");
  const autoWindowSec = autoHelpWindow * 60;
  let html =
    '<div class="result-summary-block"><div class="info-box good-box"><strong>' + t("healFreeBatchTitle") + '</strong><br>' +
    tf("healFreeBatchSummary", {
      wounded: wounded.toLocaleString(),
      count: freeBatchCount.toLocaleString(),
      batch: freeBatchSize.toLocaleString(),
      last: finalFreeBatch.toLocaleString(),
      helps
    }) + '<div style="margin-top:4px">' + t("healFreeBatchHelpNote") + "</div></div></div>" +
    '<div><strong>🏥 ' + t("healBatchCount") + ':</strong> ' + batches + ' ' + t("healBatchUnit") + ' (' + batch.toLocaleString() + ' ' + t("healBatchSize") + ')</div>' +
    '<div class="result-summary-block">' +
    formatSummaryLine(t("healTimeOneBatch"), autoWindowSec, finalBatchSec, value => Math.round(value).toLocaleString() + "s") +
    formatSummaryLine(t("healWoundedLabel"), wounded, wounded) +
    "</div>" +
    '<div style="margin-top:8px"><strong>⏱️ ' + t("healTimeOneBatch") + ' ' + helps + 'x ' + t("healAllianceHelp") + ':</strong> ' +
    (finalBatchSec === 0 ? '<span style="color:var(--ok)">' + t("healInstant") + '</span>' :
      '<strong>' + formatSeconds(finalBatchSec) + ' (' + (finalBatchSec / 60).toFixed(1) + ' ' + t("healMinutes") + ')</strong> (' + t("healTimeBeforeHelp") + ': ' + formatSeconds(rawBatchSec) + ")") + "</div>" +
    '<div class="info-box" style="margin-top:8px"><strong>⚙️ ' + t("healAutoHelpEstimate") + '</strong><br>' +
    t("healAutoHelpMax") + ' ' + autoHelpWindow + ' ' + t("healMinutes") + ': <strong>' + recommendedBatch.toLocaleString() + ' ' + t("healTroops") + '</strong></div>';

  if (dead > 0) {
    html += '<div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border)">' +
      '<strong>🚑 ' + t("healRecover") + ' (' + t("healCasualties") + ': ' + dead.toLocaleString() + '):</strong><br>' +
      '• <strong>' + t("healFieldTriage") + ' (' + kvkPct + '%):</strong> ' + t("healRecover") + ' <span style="color:var(--ok)">' + kvkSaved.toLocaleString() + ' ' + t("healTroops") + '</span>.<br>' +
      '• <strong>' + t("healEnlistment") + ' (70%):</strong> ' + t("healRecover") + ' <span style="color:var(--info)">' + enlistSaved.toLocaleString() + ' ' + t("healTroops") + '</span>.</div>';
  }
  out.innerHTML = html;
}

function calcBuild() {
  const baseH = Math.max(0, cReadFloat("bH", 0, 0));
  const bonus = Math.max(0, cReadFloat("sB", 0, 0));
  const helps = Math.max(0, cReadInt("bHelps", 0, 0));
  const speedupsH = Math.max(0, cReadFloat("aS", 0, 0));

  const realSecAfterBonus = (baseH * 3600) / (1 + bonus / 100);
  const helpRedSec = Math.max(realSecAfterBonus * (helps * 0.015), helps * 180);
  const afterHelpSec = Math.max(0, realSecAfterBonus - helpRedSec);
  const remSec = Math.max(0, afterHelpSec - speedupsH * 3600);
  const needSpeedupsH = afterHelpSec / 3600;

  const out = cGet("buildOut");
  if (!out) return;
  out.classList.remove("hidden");
  out.classList.remove("danger");
  out.innerHTML =
    '<div><strong>' + tf("buildActualTime", { bonus: bonus, helps: helps }) + '</strong> ' + formatSeconds(afterHelpSec) + '</div>' +
    '<div class="result-summary-block">' +
    formatSummaryLine(t("buildSpeedupsHours"), speedupsH, needSpeedupsH, value => Number(value).toFixed(1)) +
    "</div>" +
    '<div><strong>' + t("buildRemaining") + '</strong> ' + (remSec === 0 ? '<span style="color:var(--ok)">' + t("buildInstant") + '</span>' : '<span style="color:var(--accent)">' + formatSeconds(remSec) + '</span> ' + tf("buildShortfall", { hours: (remSec / 3600).toFixed(1) })) + '</div>';
  window.recordCalculatorComputation?.("buildOut", {
    afterBonusSec: realSecAfterBonus,
    helpReductionSec: helpRedSec,
    afterHelpSec,
    remainingSec: remSec,
    neededSpeedupsHours: needSpeedupsH
  });
}

function calcStorehouse() {
  const cap = Math.max(0, cReadFloat("stCap", 0, 0));
  const bw = Math.max(0, cReadFloat("stBw", 0, 0));
  const si = Math.max(0, cReadFloat("stSi", 0, 0));

  const riskBw = Math.max(0, bw - cap);
  const riskSi = Math.max(0, si - cap * 0.25); // Kamień/Żelazo mają proporcjonalnie mniejszy limit ochrony
  const out = cGet("stOut");
  if (!out) return;
  out.classList.remove("hidden");
  out.classList.remove("danger");
  if (riskBw === 0 && riskSi === 0) {
    out.innerHTML = '<div class="result-summary-block">' +
      formatSummaryLine(t("storehouseFoodWood"), bw, bw - riskBw, value => value.toFixed(1) + "M") +
      formatSummaryLine(t("storehouseStoneIron"), si, si - riskSi, value => value.toFixed(1) + "M") +
      "</div><div style='margin-top:6px;color:var(--ok)'><strong>" + t("storehouseSafe") + "</strong></div>";
  } else {
    out.innerHTML = '<div style="color:var(--err)"><strong>' + t("storehouseRisk") + '</strong></div>' +
      '<div class="result-summary-block">' +
      formatSummaryLine(t("storehouseFoodWood"), bw - riskBw, bw, value => value.toFixed(1) + "M") +
      formatSummaryLine(t("storehouseStoneIron"), si - riskSi, si, value => value.toFixed(1) + "M") +
      "</div>" +
      '<div style="font-size:12px;color:var(--muted);margin-top:4px">' + t("storehouseAdvice") + '</div>';
  }
  window.recordCalculatorComputation?.("stOut", {
    protectedBreadWoodM: bw - riskBw,
    protectedStoneIronM: si - riskSi,
    riskBreadWoodM: riskBw,
    riskStoneIronM: riskSi
  });
}

/* ==========================================================================
   KVK PREP WEEK, TRUEGOLD, BACKPACK, SHARDS, PETS & VIP
   ========================================================================== */
function showKvkDay(day, btn) {
  currentKvkDay = day;
  if (btn) {
    document.querySelectorAll(".day-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
  }
  const el = document.getElementById("kvkDayOut");
  const selectedDay = day >= 1 && day <= 5 ? day : 1;
  if (el) el.innerHTML = t("kvkDay" + selectedDay);
}

function updateKvkPrepTracker() {
  const summary = cGet("kvkTrackerSummary");
  if (!summary) return;
  let completed = 0;
  let points = 0;
  for (let day = 1; day <= 5; day++) {
    if (cGet("kvkPlanDone" + day)?.checked) completed++;
    const raw = Number(cReadText("kvkPlanPoints" + day, "0"));
    if (Number.isFinite(raw) && raw > 0) points += raw;
  }
  summary.textContent = tf("kvkTrackerSummary", {
    completed,
    points: Number.isFinite(points) ? points.toLocaleString() : "0"
  });
}

function calcBag() {
  if (typeof runConfiguredCalculator === "function" && runConfiguredCalculator("bag")) return;
  const m1 = Math.max(0, cReadInt("sp1m", 0, 0));
  const m5 = Math.max(0, cReadInt("sp5m", 0, 0));
  const h1 = Math.max(0, cReadInt("sp1h", 0, 0));
  const h3 = Math.max(0, cReadInt("sp3h", 0, 0));
  const h8 = Math.max(0, cReadInt("sp8h", 0, 0));
  const h24 = Math.max(0, cReadInt("sp24h", 0, 0));

  const totalMins = window.DoaGameMath ?
    window.DoaGameMath.speedupMinutes({ m1, m5, h1, h3, h8, h24 }) :
    m1 * 1 + m5 * 5 + h1 * 60 + h3 * 180 + h8 * 480 + h24 * 1440;
  const totalHours = (totalMins / 60).toFixed(1);
  const totalDays = (totalMins / 1440).toFixed(2);
  const kvkPts = totalMins * 30;

  const kSpeedEl = document.getElementById("kSpeed");
  if (kSpeedEl) kSpeedEl.value = totalMins;

  const out = cGet("bagOut");
  if (!out) return;
  out.classList.remove("hidden");
  out.classList.remove("danger");
  out.innerHTML = '<div><strong>🎒 ' + t("bagSpeedupsTotal") + "</strong> " + totalHours + "h (" + totalDays + " " + t("days") + ")</div>" +
    '<div class="result-summary-block">' +
    formatSummaryLine(t("minutes"), totalMins, totalMins) +
    "</div>" +
    '<div><strong>🏆 ' + t("bagKvkPoints") + '</strong> <span style="color:var(--ok)">' + kvkPts.toLocaleString() + " " + t("pointsUnit") + "</span></div>";
}

const EVENT_RATE_FIELDS = {
  speed: "kRateSpeed", tg: "kRateTg", ttg: "kRateTtg", dust: "kRateDust",
  mythic: "kRateMythic", epic: "kRateEpic", essence: "kRateEssence",
  hammer: "kRateHammer", mithril: "kRateMithril", widget: "kRateWidget",
  charm: "kRateCharm", gear: "kRateGear"
};
const KVK_DEFAULT_RATES = {
  speed: 30, tg: 2000, ttg: 30000, dust: 1000, mythic: 3040, epic: 1220,
  essence: 4000, hammer: 4000, mithril: 144000, widget: 8000, charm: 70, gear: 36
};
let lastKvkMode = "kvk";

function saveKvkRates(mode) {
  const rates = {};
  Object.entries(EVENT_RATE_FIELDS).forEach(([key, id]) => {
    rates[key] = Math.max(0, Number(cReadText(id, "0")) || 0);
  });
  localStorage.setItem("doa_event_rates_" + mode, JSON.stringify(rates));
}

function loadKvkRates() {
  const select = cGet("kMode");
  if (!select) return;
  const mode = select.value;
  if (mode !== lastKvkMode) saveKvkRates(lastKvkMode);
  let rates = mode === "kvk" ? KVK_DEFAULT_RATES : {};
  const stored = localStorage.getItem("doa_event_rates_" + mode);
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) rates = { ...rates, ...parsed };
    } catch (error) {
      console.error("Invalid saved event scoring rates:", error);
      localStorage.removeItem("doa_event_rates_" + mode);
    }
  }
  Object.entries(EVENT_RATE_FIELDS).forEach(([key, id]) => {
    const input = cGet(id);
    if (input) input.value = Number.isFinite(Number(rates[key])) ? Number(rates[key]) : 0;
  });
  lastKvkMode = mode;
  localStorage.setItem("doa_event_mode", mode);
}

function calcKvk() {
  if (typeof runConfiguredCalculator === "function" && runConfiguredCalculator("kvk")) return;
  const mins = Math.max(0, cReadInt("kSpeed", 0, 0));
  const tg = Math.max(0, cReadInt("kTg", 0, 0));
  const ttg = Math.max(0, cReadInt("kTtg", 0, 0));
  const dust = Math.max(0, cReadInt("kDust", 0, 0));
  const mythic = Math.max(0, cReadInt("kMythic", 0, 0));
  const epic = Math.max(0, cReadInt("kEpic", 0, 0));
  const essence = Math.max(0, cReadInt("kEssence", 0, 0));
  const hammer = Math.max(0, cReadInt("kHammer", 0, 0));
  const mithril = Math.max(0, cReadInt("kMithril", 0, 0));
  const widget = Math.max(0, cReadInt("kWidget", 0, 0));
  const charmSc = Math.max(0, cReadInt("kCharmPts", 0, 0));
  const gearSc = Math.max(0, cReadInt("kGearPts", 0, 0));

  const rates = Object.fromEntries(Object.entries(EVENT_RATE_FIELDS).map(([key, id]) =>
    [key, Math.max(0, Number(cReadText(id, "0")) || 0)]));
  const mode = cReadText("kMode", "kvk");

  const out = cGet("kvkOut");
  const modeSelect = cGet("kMode");
  if (!out || !modeSelect || !modeSelect.selectedOptions[0]) return;
  out.classList.remove("hidden");
  if (mode !== "kvk" && Object.values(rates).every(rate => rate === 0)) {
    showCalcError(out, t("eventRatesMissing"));
    return;
  }
  out.classList.remove("warn", "danger");
  const total = mins * rates.speed + tg * rates.tg + ttg * rates.ttg + dust * rates.dust +
    mythic * rates.mythic + epic * rates.epic + essence * rates.essence + hammer * rates.hammer +
    mithril * rates.mithril + widget * rates.widget + charmSc * rates.charm + gearSc * rates.gear;
  if (!Number.isFinite(total) || total < 0) {
    showCalcError(out, t("invalidCalcInput"));
    return;
  }
  const eventName = modeSelect.selectedOptions[0].textContent;
  out.innerHTML = '<div><strong>🎯 ' + t("kvkTotalLabel") + " " + escapeHtml(eventName) + ":</strong></div>" +
    '<div class="result-summary-block">' +
    formatSummaryLine(t("pointsUnit"), Math.round(total), Math.round(total)) +
    "</div>";
}

function calcTruegold() {
  if (typeof runConfiguredCalculator === "function" && runConfiguredCalculator("truegold")) return;
  const cur = cReadInt("tgCur", 0, 0, 7);
  const tar = cReadInt("tgTar", 0, 0, 8);
  const scope = cReadText("tgScope", "all");
  const ownTg = Math.max(0, cReadInt("tgOwned", 0, 0));
  const ownTtg = Math.max(0, cReadInt("ttgOwned", 0, 0));

  const out = cGet("tgOut");
  if (!out) return;
  out.classList.remove("hidden");

  if (tar <= cur) {
    showCalcError(out, t("invalidTargetLevel"));
    return;
  }

  const tcLevels = [
    { tg: 660, ttg: 0 }, { tg: 790, ttg: 0 }, { tg: 1190, ttg: 0 }, { tg: 1400, ttg: 0 },
    { tg: 1675, ttg: 0 }, { tg: 1850, ttg: 45 }, { tg: 2100, ttg: 75 }, { tg: 2450, ttg: 120 }
  ];

  const mult = (scope === "tc_only") ? 1.0 : (scope === "core" ? 2.45 : 2.85);
  let reqTg = 0, reqTtg = 0;
  if (cur >= tcLevels.length || tar > tcLevels.length) {
    showCalcError(out, t("invalidTargetLevel"));
    return;
  }
  for (let i = cur; i < tar; i++) {
    reqTg += Math.round(tcLevels[i].tg * mult);
    reqTtg += Math.round(tcLevels[i].ttg * mult);
  }

  const kvkPts = reqTg * 2000 + reqTtg * 30000;
  out.classList.remove("danger");
  out.innerHTML = '<div><strong>🔥 ' + tf("truegoldNeed", { from: cur, to: tar }) + '</strong></div>' +
    '<div class="result-summary-block">' +
    formatSummaryLine(t("pointsTg"), ownTg, reqTg) +
    (reqTtg > 0 ? formatSummaryLine(t("ownedTemperedTg"), ownTtg, reqTtg) : "") +
    "</div>" +
    '<div style="margin-top:6px;color:var(--ok)"><strong>🏆 ' + t("kvkDayOnePoints") + ":</strong> " + kvkPts.toLocaleString() + " " + t("pointsUnit") + "</div>";
}

function calcShards() {
  if (typeof runConfiguredCalculator === "function" && runConfiguredCalculator("shards")) return;
  const cur = cReadInt("shCur", 0, 0, 4);
  const tar = cReadInt("shTar", 0, 0, 5);
  const owned = Math.max(0, cReadInt("shOwned", 0, 0));
  const out = cGet("shardOut");
  if (!out) return;
  out.classList.remove("hidden");

  if (tar <= cur) {
    showCalcError(out, t("invalidTargetStar"));
    return;
  }

  const starCosts = [10, 40, 115, 300, 600];
  if (cur >= starCosts.length || tar > starCosts.length) {
    showCalcError(out, t("invalidTargetStar"));
    return;
  }
  let needed = 0;
  for (let i = cur; i < tar; i++) needed += starCosts[i];
  const kvkPts = needed * 3040;

  out.classList.remove("danger");
  out.innerHTML = '<div><strong>⭐ ' + tf("shardNeed", { from: cur, to: tar }) + '</strong></div>' +
    '<div class="result-summary-block">' +
    formatSummaryLine(t("shards"), owned, needed) +
    "</div>" +
    '<div><strong>🏆 ' + t("kvkDayTwoPoints") + ":</strong> " + kvkPts.toLocaleString() + " " + t("pointsUnit") + " (3,040 " + t("pointsUnit") + " / " + t("shards") + ")</div>";
}

function calcPets() {
  if (typeof runConfiguredCalculator === "function" && runConfiguredCalculator("pets")) return;
  const food = Math.max(0, cReadInt("petFood", 0, 0));
  const marks = Math.max(0, cReadInt("petMarks", 0, 0));
  const medals = Math.max(0, cReadInt("petMedals", 0, 0));

  const pts = marks * 1000 + medals * 15000 + Math.floor(food / 100) * 50;
  const out = cGet("petOut");
  if (!out) return;
  out.classList.remove("hidden");
  out.classList.remove("danger");
  out.innerHTML =
    '<div><strong>🐺 ' + t("petsDayThreePoints") + ':</strong></div>' +
    '<div class="result-summary-block">' + formatSummaryLine(t("pointsUnit"), pts, pts) + "</div>" +
    '<div style="font-size:12px;color:var(--muted);margin-top:4px">💡 ' + t("petsPlanningHint") + '</div>';
}

function calcVip() {
  if (typeof runConfiguredCalculator === "function" && runConfiguredCalculator("vip")) return;
  const cur = cReadInt("vipCur", 5, 5, 12);
  const tar = cReadInt("vipTar", 9, 5, 12);
  const owned = Math.max(0, cReadInt("vipOwned", 0, 0));

  // Przybliżone skumulowane punkty VIP od 0 do poziomu 1..12
  const vipCum = {
    5: 35000, 6: 75000, 7: 150000, 8: 300000,
    9: 600000, 10: 1200000, 11: 2400000, 12: 4500000
  };
  const out = cGet("vipOut");
  if (!out) return;
  out.classList.remove("hidden");
  if (tar <= cur || !vipCum[cur] || !vipCum[tar]) {
    showCalcError(out, t("invalidVipTarget"));
    return;
  }
  const req = Math.max(0, (vipCum[tar] - vipCum[cur]) - owned);
  out.classList.remove("danger");
  out.innerHTML =
    '<div><strong>👑 ' + tf("vipPointsMissing", { from: cur, to: tar }) + '</strong></div>' +
    '<div class="result-summary-block">' + formatSummaryLine("VIP " + t("pointsUnit"), owned, (vipCum[tar] - vipCum[cur])) + "</div>" +
    '<div style="font-size:12px;color:var(--accent)">1 Gem = 1 VIP ' + t("pointsUnit") + " | " + t("calcSummaryMissing") + ": " + req.toLocaleString() + "</div>" +
    '<div style="font-size:12px;color:var(--info);margin-top:4px">💡 ' + t("vipPlanningHint") + '</div>';
}

function initializeTacticalTools() {
  window.initializeRallySync?.();
  initializeRallyJoinerSkillCheck();
  const now = Date.now();
  const nextSlot = Math.ceil(now / (30 * 60 * 1000)) * 30 * 60 * 1000;
  const raidImpact = cGet("raidImpact");
  const ministryStart = cGet("ministryStart");
  const modeSelect = cGet("kMode");
  if (raidImpact) raidImpact.value = formatUtcInput(now + 15 * 60 * 1000, true);
  if (ministryStart) ministryStart.value = formatUtcInput(nextSlot, false);
  const savedMode = localStorage.getItem("doa_event_mode");
  if (modeSelect && ["kvk", "mobilization", "governor"].includes(savedMode)) {
    modeSelect.value = savedMode;
    lastKvkMode = savedMode;
  }
  loadKvkRates();
  updateKvkPrepTracker();
  document.querySelectorAll("[id^='kvkPlanDone'], [id^='kvkPlanPoints']").forEach(control => {
    control.addEventListener("input", updateKvkPrepTracker);
    control.addEventListener("change", updateKvkPrepTracker);
  });
  Object.values(EVENT_RATE_FIELDS).forEach(id => {
    const input = cGet(id);
    if (input) input.addEventListener("change", () => {
      const mode = cReadText("kMode", "kvk");
      saveKvkRates(mode);
    });
  });
  renderWarAcademyRows();
  addCalculatorHelpSections();
  addInputTooltips();
  const langSelect = cGet("langSelect");
  if (langSelect && !langSelect.dataset.calcHelpBound) {
    langSelect.addEventListener("change", () => {
      addCalculatorHelpSections();
      addInputTooltips();
    });
    langSelect.dataset.calcHelpBound = "1";
  }
}

