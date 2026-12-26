/* ==========================================================================
   ACCOUNT AUDIT & MISTAKE DETECTOR ENGINE
   ========================================================================== */
function runFullAudit() {
  const nick = document.getElementById("audNick").value.trim() || "DOA_Player";
  const power = parseFloat(document.getElementById("audPower").value) || 0;
  const vip = parseInt(document.getElementById("audVip").value, 10) || 1;
  const tier = document.getElementById("audTier").value;

  const infC = parseInt(document.getElementById("infC").value, 10) || 0;
  const infG = parseInt(document.getElementById("infG").value, 10) || 0;
  const infH = parseInt(document.getElementById("infH").value, 10) || 0;
  const infB = parseInt(document.getElementById("infB").value, 10) || 0;
  const infM = parseInt(document.getElementById("infM").value, 10) || 0;

  const arcH = parseInt(document.getElementById("arcH").value, 10) || 0;
  const arcB = parseInt(document.getElementById("arcB").value, 10) || 0;
  const arcC = parseInt(document.getElementById("arcC").value, 10) || 0;
  const arcG = parseInt(document.getElementById("arcG").value, 10) || 0;
  const arcM = parseInt(document.getElementById("arcM").value, 10) || 0;

  const cavH = parseInt(document.getElementById("cavH").value, 10) || 0;
  const cavB = parseInt(document.getElementById("cavB").value, 10) || 0;
  const cavM = parseInt(document.getElementById("cavM").value, 10) || 0;

  let chInfSum = 0, chArcSum = 0, chCavSum = 0;
  const allCharms = [];
  for (let i = 1; i <= 6; i++) {
    const vi = parseInt(document.getElementById("ch_inf_" + i).value, 10) || 1;
    const va = parseInt(document.getElementById("ch_arc_" + i).value, 10) || 1;
    const vc = parseInt(document.getElementById("ch_cav_" + i).value, 10) || 1;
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
  const mins = (parseInt(document.getElementById("sp1m").value,10)||0)*1 + (parseInt(document.getElementById("sp5m").value,10)||0)*5 + (parseInt(document.getElementById("sp1h").value,10)||0)*60 + (parseInt(document.getElementById("sp3h").value,10)||0)*180 + (parseInt(document.getElementById("sp8h").value,10)||0)*480 + (parseInt(document.getElementById("sp24h").value,10)||0)*1440;
  const tgOwn = parseInt(document.getElementById("tgOwned").value,10)||0;
  const shOwn = parseInt(document.getElementById("shOwned").value,10)||0;
  const kvkStockPts = mins * 30 + tgOwn * 2000 + shOwn * 3040;

  document.getElementById("auditDashboard").classList.remove("hidden");
  document.getElementById("audScoreVal").textContent = score + "/100";
  document.getElementById("audRankBadge").textContent = rank;

  const infPct = Math.min(100, Math.round(((infC + infG) / 200) * 100));
  const arcPct = Math.min(100, Math.round(((arcH + arcB) / 200) * 100));
  document.getElementById("audInfIdx").textContent = infPct + "%";
  document.getElementById("audInfBar").style.width = infPct + "%";
  document.getElementById("audArcIdx").textContent = arcPct + "%";
  document.getElementById("audArcBar").style.width = arcPct + "%";
  document.getElementById("audKvkReady").textContent = (kvkStockPts / 1000000).toFixed(2) + "M pkt";

  const findBox = document.getElementById("auditFindings");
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

  const shareTxt = [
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
  document.getElementById("auditShareText").value = shareTxt;
}

function copyAuditReport() {
  const txt = document.getElementById("auditShareText").value;
  if (!txt) return;
  navigator.clipboard.writeText(txt);
  alert(t("auditCopied"));
}
const ACADEMY_TECHS = Array.from({ length: 30 }, (_, index) => ({
  index,
  group: Math.floor(index / 10)
}));

function renderWarAcademyRows() {
  const container = document.getElementById("academyTechRows");
  if (!container) return;
  const oldValues = new Map(Array.from(container.querySelectorAll(".tech-row")).map(row => [
    row.dataset.index,
    [row.querySelector(".tech-from").value, row.querySelector(".tech-to").value]
  ]));
  container.innerHTML = "";
  const names = (LANG_PACK[currentLang] || LANG_PACK.en).academyTechNames || LANG_PACK.en.academyTechNames;
  const groups = (LANG_PACK[currentLang] || LANG_PACK.en).academyGroups || LANG_PACK.en.academyGroups;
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
      '<label><span class="hidden">' + escapeHtml(t("academyStartLevel")) + '</span><input class="tech-from" type="number" min="0" max="30" value="' + escapeHtml(values[0]) + '" aria-label="' + escapeHtml(t("academyStartLevel")) + '"></label>' +
      '<label><span class="hidden">' + escapeHtml(t("academyTargetLevel")) + '</span><input class="tech-to" type="number" min="0" max="30" value="' + escapeHtml(values[1]) + '" aria-label="' + escapeHtml(t("academyTargetLevel")) + '"></label>';
    container.appendChild(row);
  });
}

function applyAcademyLevels() {
  const from = Number(document.getElementById("academyDefaultFrom").value);
  const to = Number(document.getElementById("academyDefaultTo").value);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from || to > 30) {
    const output = document.getElementById("academyOut");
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
  output.classList.remove("hidden", "danger");
  const rows = Array.from(document.querySelectorAll(".tech-row"));
  const totals = { dust: 0, food: 0, wood: 0, stone: 0, iron: 0, hours: 0, levels: 0 };
  for (const row of rows) {
    const index = Number(row.dataset.index);
    const from = Number(row.querySelector(".tech-from").value);
    const to = Number(row.querySelector(".tech-to").value);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from || to > 30) {
      output.textContent = t("academyInvalidLevels");
      output.classList.add("danger");
      return;
    }
    for (let level = from + 1; level <= to; level++) {
      const scale = Math.pow(1.12, level - 1) * (1 + index * 0.025);
      totals.dust += Math.round((120 + index * 18) * scale);
      totals.food += Math.round((25000 + index * 3500) * Math.pow(1.10, level - 1));
      totals.wood += Math.round((22000 + index * 3200) * Math.pow(1.10, level - 1));
      totals.stone += Math.round((9000 + index * 1700) * Math.pow(1.10, level - 1));
      totals.iron += Math.round((5000 + index * 1200) * Math.pow(1.10, level - 1));
      totals.hours += (1.5 + index * 0.18) * Math.pow(1.11, level - 1);
      totals.levels++;
    }
  }
  const format = number => Math.round(number).toLocaleString();
  output.innerHTML = '<strong>' + t("academyTotalTitle") + ' ' + totals.levels + ' ' + t("academyLevels") + ':</strong>' +
    '<div class="grid3" style="margin-top:8px">' +
    '<div>' + t("academyDust") + ': <strong>' + format(totals.dust) + '</strong></div>' +
    '<div>' + t("academyFood") + ': <strong>' + format(totals.food) + '</strong></div>' +
    '<div>' + t("academyWood") + ': <strong>' + format(totals.wood) + '</strong></div>' +
    '<div>' + t("academyStone") + ': <strong>' + format(totals.stone) + '</strong></div>' +
    '<div>' + t("academyIron") + ': <strong>' + format(totals.iron) + '</strong></div>' +
    '<div>' + t("academyTime") + ': <strong>' + totals.hours.toFixed(1) + ' ' + t("academyHours") + ' (' + (totals.hours / 24).toFixed(1) + ' d)</strong></div></div>';
}

function calcAdvancedTruegold() {
  const current = Number(document.getElementById("atgCurrent").value);
  const target = Number(document.getElementById("atgTarget").value);
  const owned = Math.max(0, Number(document.getElementById("atgOwned").value) || 0);
  const output = document.getElementById("advancedTgOut");
  output.classList.remove("hidden", "danger");
  if (!Number.isInteger(current) || !Number.isInteger(target) || current < 0 || target > 30 || target <= current) {
    output.textContent = t("advancedTgInvalid");
    output.classList.add("danger");
    return;
  }
  let required = 0;
  for (let level = current + 1; level <= target; level++) required += Math.round(10 * Math.pow(1.12, level - 1));
  output.innerHTML = '<div>' + t("advancedTgResult") + ' <strong>' + required.toLocaleString() + '</strong></div>' +
    '<div>' + t("advancedTgShortage") + ' <strong>' + Math.max(0, required - owned).toLocaleString() + '</strong></div>';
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
  const goal = document.getElementById("heroOptGoal").value;
  const budHam = Math.max(0, parseInt(document.getElementById("budHam").value, 10) || 0);
  const budMit = Math.max(0, parseInt(document.getElementById("budMit").value, 10) || 0);

  const wMap = {
    balanced: { infPrio: 1.00, arcPrio: 1.00, cavPrio: 1.25, sec: 1.65 },
    bear:     { infPrio: 1.20, arcPrio: 0.90, cavPrio: 1.05, sec: 1.70 },
    pvp:      { infPrio: 0.90, arcPrio: 1.05, cavPrio: 1.30, sec: 1.60 }
  };
  const w = wMap[goal] || wMap.balanced;

  const items = [
    { hero: t("gearInfantry"), piece: t("gearChestHp"), lvl: parseInt(document.getElementById("infC").value, 10)||0, mast: parseInt(document.getElementById("infM").value, 10)||0, weight: w.infPrio, prio: true },
    { hero: t("gearInfantry"), piece: t("gearGlovesHp"), lvl: parseInt(document.getElementById("infG").value, 10)||0, mast: parseInt(document.getElementById("infM").value, 10)||0, weight: w.infPrio, prio: true },
    { hero: t("gearInfantry"), piece: t("gearHelm"), lvl: parseInt(document.getElementById("infH").value, 10)||0, mast: parseInt(document.getElementById("infM").value, 10)||0, weight: w.sec, prio: false },
    { hero: t("gearInfantry"), piece: t("gearBoots"), lvl: parseInt(document.getElementById("infB").value, 10)||0, mast: parseInt(document.getElementById("infM").value, 10)||0, weight: w.sec, prio: false },

    { hero: t("gearArchers"), piece: t("gearHelmLethality"), lvl: parseInt(document.getElementById("arcH").value, 10)||0, mast: parseInt(document.getElementById("arcM").value, 10)||0, weight: w.arcPrio, prio: true },
    { hero: t("gearArchers"), piece: t("gearBootsLethality"), lvl: parseInt(document.getElementById("arcB").value, 10)||0, mast: parseInt(document.getElementById("arcM").value, 10)||0, weight: w.arcPrio, prio: true },
    { hero: t("gearArchers"), piece: t("gearChestHp").replace(/\s*[\(（].*$/, ""), lvl: parseInt(document.getElementById("arcC").value, 10)||0, mast: parseInt(document.getElementById("arcM").value, 10)||0, weight: w.sec, prio: false },
    { hero: t("gearArchers"), piece: t("gearGlovesHp").replace(/\s*[\(（].*$/, ""), lvl: parseInt(document.getElementById("arcG").value, 10)||0, mast: parseInt(document.getElementById("arcM").value, 10)||0, weight: w.sec, prio: false },

    { hero: t("gearCavalry"), piece: t("gearHelmLethality"), lvl: parseInt(document.getElementById("cavH").value, 10)||0, mast: parseInt(document.getElementById("cavM").value, 10)||0, weight: w.cavPrio, prio: true },
    { hero: t("gearCavalry"), piece: t("gearBootsLethality"), lvl: parseInt(document.getElementById("cavB").value, 10)||0, mast: parseInt(document.getElementById("cavM").value, 10)||0, weight: w.cavPrio, prio: true },
    { hero: t("gearCavalry"), piece: t("gearChestHp").replace(/\s*[\(（].*$/, ""), lvl: parseInt(document.getElementById("cavC").value, 10)||0, mast: parseInt(document.getElementById("cavM").value, 10)||0, weight: w.sec + 0.15, prio: false },
    { hero: t("gearCavalry"), piece: t("gearGlovesHp").replace(/\s*[\(（].*$/, ""), lvl: parseInt(document.getElementById("cavG").value, 10)||0, mast: parseInt(document.getElementById("cavM").value, 10)||0, weight: w.sec + 0.15, prio: false }
  ];

  items.sort((a, b) => (a.lvl * a.weight) - (b.lvl * b.weight));
  const best = items[0];
  const second = items[1];

  const mastQueue = [
    { hero: t("gearInfantryFocus"), m: parseInt(document.getElementById("infM").value, 10)||0, w: w.infPrio },
    { hero: t("gearArchersFocus"), m: parseInt(document.getElementById("arcM").value, 10)||0, w: w.arcPrio },
    { hero: t("gearCavalryFocus"), m: parseInt(document.getElementById("cavM").value, 10)||0, w: w.cavPrio }
  ];
  let remHam = budHam;
  const mastSteps = [];
  let guard = 0;
  while (remHam > 0 && guard < 15) {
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

  if (mastSteps.length > 0) {
    html += '<div style="margin-top:8px"><strong>' + tf("gearHammerPlan", { amount: budHam, remaining: remHam }) + '</strong></div>';
    mastSteps.slice(0, 6).forEach((st, idx) => {
      html += '<div class="step-item"><span>' + (idx + 1) + '. ' + st + '</span><span class="badge">MASTERY</span></div>';
    });
  } else {
    mastQueue.sort((a, b) => a.m - b.m);
    const nextCost = getMasteryHammerCost(mastQueue[0].m);
    html += '<div style="margin-top:6px;color:var(--muted)">' + tf("gearHammerNext", { amount: budHam, cost: nextCost }) + '</div>';
  }

  if (redReady.length > 0) {
    html += '<div style="margin-top:6px;color:var(--red-gear)">' + tf("gearRedReady", { items: redReady.map(r => r.hero + " " + r.piece).join(", "), amount: budMit }) + '</div>';
  } else if (nearRed.length > 0) {
    html += '<div style="margin-top:6px;color:var(--accent)">' + tf("gearNearRed", { items: nearRed.map(r => r.hero + " " + r.piece + " [Lv " + r.lvl + ", M" + r.mast + "]").join(", ") }) + '</div>';
  }

  html += '<div style="color:var(--muted);font-size:12px;margin-top:6px">' + t("gearRedWarning") + '</div>';
  const out = document.getElementById("top3Out");
  out.classList.remove("hidden");
  out.innerHTML = html;
}

/* ==========================================================================
   EXCLUSIVE WEAPONS, 18 CHARMS & GOVERNOR GEAR
   ========================================================================== */
function calcWidgets() {
  const cur = parseInt(document.getElementById("widCur").value, 10) || 0;
  const tar = parseInt(document.getElementById("widTar").value, 10) || 0;
  const owned = Math.max(0, parseInt(document.getElementById("widOwned").value, 10) || 0);
  const out = document.getElementById("widgetOut");
  out.classList.remove("hidden");

  if (tar <= cur) {
    out.innerHTML = '<span style="color:var(--accent)">' + t("invalidTargetLevel") + '</span>';
    return;
  }
  const costs = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50];
  let needed = 0;
  for (let i = cur; i < tar; i++) needed += costs[i];
  const missing = Math.max(0, needed - owned);
  const kvkPts = needed * 8000;

  out.innerHTML =
    '<div><strong>' + tf("widgetRequired", { current: cur, target: tar }) + '</strong> <span style="color:var(--accent);font-size:15px">' + tf("widgetPieceCount", { count: needed }) + '</span></div>' +
    '<div><strong>' + tf("widgetOwnedMissing", { owned: owned, status: missing === 0 ? tf("widgetComplete", { count: owned - needed }) : t("widgetMissing").replace("{count}", missing) }) + '</strong></div>' +
    '<div><strong>' + tf("widgetKvkPoints", { points: kvkPts.toLocaleString() }) + '</strong></div>';
}

const CHARM_COSTS = {
  1: { g: 5, d: 5, s: 0, stat: 1.5, score: 150 }, 2: { g: 15, d: 15, s: 0, stat: 2.0, score: 300 },
  3: { g: 40, d: 40, s: 0, stat: 2.5, score: 600 }, 4: { g: 100, d: 100, s: 0, stat: 3.0, score: 1200 },
  5: { g: 180, d: 180, s: 0, stat: 3.5, score: 2000 }, 6: { g: 280, d: 280, s: 0, stat: 4.0, score: 3000 },
  7: { g: 400, d: 400, s: 0, stat: 4.5, score: 4200 }, 8: { g: 550, d: 550, s: 0, stat: 5.0, score: 5600 },
  9: { g: 720, d: 720, s: 0, stat: 5.5, score: 7200 }, 10: { g: 920, d: 920, s: 0, stat: 6.0, score: 9000 },
  11: { g: 1150, d: 1150, s: 10, stat: 6.5, score: 11000 }, 12: { g: 1400, d: 1400, s: 20, stat: 7.0, score: 13500 }
};

function getCharmStepCost(lvl) {
  if (CHARM_COSTS[lvl]) return CHARM_COSTS[lvl];
  return { g: 1700 + (lvl - 12) * 350, d: 1700 + (lvl - 12) * 350, s: 35 + (lvl - 12) * 20, stat: 7.5, score: 16500 + (lvl - 12) * 3500 };
}

function calcGovCharms() {
  let remG = Math.max(0, parseInt(document.getElementById("cGuides").value, 10) || 0);
  let remD = Math.max(0, parseInt(document.getElementById("cDesigns").value, 10) || 0);
  let remS = Math.max(0, parseInt(document.getElementById("cSecrets").value, 10) || 0);

  const slots = [];
  const names = {
    inf: t("charmInfantry") + " (" + t("charmCoatPants") + ")",
    arc: t("charmArchers") + " (" + t("charmRingCane") + ")",
    cav: t("charmCavalry") + " (" + t("charmHatWatch") + ")"
  };
  const weights = { inf: 1.00, arc: 0.98, cav: 1.22 };

  ["inf", "arc", "cav"].forEach(type => {
    for (let i = 1; i <= 6; i++) {
      const el = document.getElementById("ch_" + type + "_" + i);
      const lvl = Math.max(1, Math.min(22, parseInt(el.value, 10) || 1));
      slots.push({ label: names[type] + " #" + i, lvl: lvl, w: weights[type] });
    }
  });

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

  const out = document.getElementById("govOut");
  out.classList.remove("hidden");
  slots.sort((a, b) => (a.lvl * a.w) - (b.lvl * b.w));
  const nextUp = slots[0];
  const nextCost = getCharmStepCost(nextUp.lvl);

  let html = '<div><strong>' + tf("charmPriority", { slot: nextUp.label, level: nextUp.lvl }) + '</strong></div>';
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
  const tiers = ["green","blue","purple","purple1","purple2","purple3","gold","gold1","gold2","gold3","red","red3"];
  const stepCosts = [
    { s: 1500, t: 15, v: 0, score: 1200 }, { s: 4500, t: 45, v: 0, score: 2500 },
    { s: 8000, t: 80, v: 0, score: 3800 }, { s: 12000, t: 120, v: 0, score: 5000 },
    { s: 16000, t: 160, v: 0, score: 6500 }, { s: 22000, t: 220, v: 15, score: 9000 },
    { s: 28000, t: 280, v: 30, score: 12000 }, { s: 35000, t: 350, v: 50, score: 15500 },
    { s: 42000, t: 420, v: 75, score: 19500 }, { s: 55000, t: 550, v: 110, score: 26000 },
    { s: 180000, t: 1800, v: 360, score: 85000 }
  ];
  const cIdx = tiers.indexOf(document.getElementById("ggCur").value);
  const tIdx = tiers.indexOf(document.getElementById("ggTar").value);
  const pieces = Math.max(1, Math.min(6, parseInt(document.getElementById("ggPieces").value, 10) || 1));
  const ownS = parseInt(document.getElementById("ggSatin").value, 10) || 0;
  const ownT = parseInt(document.getElementById("ggThreads").value, 10) || 0;
  const ownV = parseInt(document.getElementById("ggVision").value, 10) || 0;

  const out = document.getElementById("ggOut");
  out.classList.remove("hidden");
  if (tIdx <= cIdx) {
    out.innerHTML = '<span style="color:var(--accent)">' + t("invalidTargetRank") + '</span>';
    return;
  }
  let reqS = 0, reqT = 0, reqV = 0, gainScore = 0;
  for (let i = cIdx; i < tIdx; i++) {
    reqS += stepCosts[i].s * pieces; reqT += stepCosts[i].t * pieces;
    reqV += stepCosts[i].v * pieces; gainScore += stepCosts[i].score * pieces;
  }
  out.innerHTML =
    '<div><strong>' + tf("govGearCost", { count: pieces }) + '</strong></div>' +
    '<div>• ' + tf("govGearResource", { name: "Satin", required: reqS.toLocaleString(), missing: Math.max(0, reqS - ownS).toLocaleString() }) + '</div>' +
    '<div>• ' + tf("govGearResource", { name: "Gilded Threads", required: reqT.toLocaleString(), missing: Math.max(0, reqT - ownT).toLocaleString() }) + '</div>' +
    '<div>• ' + tf("govGearResource", { name: "Artisan Vision", required: reqV.toLocaleString(), missing: Math.max(0, reqV - ownV).toLocaleString() }) + '</div>' +
    '<div style="margin-top:6px;color:var(--ok)"><strong>' + tf("govGearKvk", { points: (gainScore * 36).toLocaleString() }) + '</strong></div>';
}
/* ==========================================================================
   TROOPS, BATCH HEALING, KVK TRIAGE (90%), TIMERS & STOREHOUSE
   ========================================================================== */
function formatSeconds(sec) {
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
  const mode = document.getElementById("trMode").value;
  const wrap = document.getElementById("trFromWrap");
  if (mode === "promo") wrap.classList.remove("hidden");
  else wrap.classList.add("hidden");
}

function calcTroops() {
  const mode = document.getElementById("trMode").value;
  const fromTier = document.getElementById("trFromTier").value;
  const tier = document.getElementById("trTier").value;
  const count = Math.max(1, parseInt(document.getElementById("trCount").value, 10) || 0);
  const baseSpeed = Math.max(0, parseFloat(document.getElementById("trSpeed").value) || 0);
  const buffSpeed = Math.max(0, parseFloat(document.getElementById("trBuff").value) || 0);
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
  let unitSec = tTarget.sec;
  let unitPts = tTarget.kvkPts;
  let unitBread = tTarget.bread, unitWood = tTarget.wood, unitStone = tTarget.stone, unitIron = tTarget.iron;

  if (mode === "promo") {
    const tFrom = tierData[fromTier];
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

  const out = document.getElementById("troopOut");
  out.classList.remove("hidden");
  out.innerHTML =
    '<div><strong>' + t("troopTime") + '</strong> <span style="color:var(--accent);font-size:15px">' + formatSeconds(realSec) + '</span> (' + tf("troopSpeedups", { count: speedMins }) + ')</div>' +
    '<div><strong>' + t("troopKvk") + '</strong> <strong>' + (troopPts + speedupPts).toLocaleString() + ' ' + t("troopPointUnit") + '</strong> (' + tf("troopKvkBreakdown", { troops: troopPts.toLocaleString(), speedups: speedupPts.toLocaleString() }) + ')</div>' +
    '<div style="font-size:12px;color:var(--info);margin-top:4px">' + t("troopResources") + ' 🍞 ' + (count * unitBread).toLocaleString() + ' | 🪵 ' + (count * unitWood).toLocaleString() + ' | 🪨 ' + (count * unitStone).toLocaleString() + ' | ⛓️ ' + (count * unitIron).toLocaleString() + '</div>';
}

function calcHeal() {
  const wounded = Math.max(1, parseInt(document.getElementById("wTotal").value, 10) || 0);
  const batch = Math.max(100, parseInt(document.getElementById("wBatch").value, 10) || 2500);
  const hSpeed = Math.max(0, parseFloat(document.getElementById("hSpeed").value) || 0);
  const helps = Math.max(1, Math.min(40, parseInt(document.getElementById("hHelps").value, 10) || 25));
  const autoHelpWindow = Math.max(1, Math.min(1440, parseInt(document.getElementById("healAutoWindow").value, 10) || 30));
  const dead = Math.max(0, parseInt(document.getElementById("kvkDead").value, 10) || 0);
  const gemBonus = parseInt(document.getElementById("triageGems").value, 10) || 0;

  const batches = Math.ceil(wounded / batch);
  const rawBatchSec = (batch * 3.2) / (1 + hSpeed / 100);
  const helpReduction = Math.max(rawBatchSec * (helps * 0.015), helps * 180);
  const finalBatchSec = Math.max(0, rawBatchSec - helpReduction);
  const targetSec = autoHelpWindow * 60;
  let low = 0;
  let high = Math.max(1, wounded);
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const rawSec = (mid * 3.2) / (1 + hSpeed / 100);
    const reductionSec = Math.max(rawSec * (helps * 0.015), helps * 180);
    if (Math.max(0, rawSec - reductionSec) <= targetSec) low = mid;
    else high = mid - 1;
  }
  const recommendedBatch = low;

  const kvkPct = 30 + gemBonus + 50;
  const kvkSaved = Math.floor(dead * (kvkPct / 100));
  const enlistSaved = Math.floor(dead * 0.70);

  const out = document.getElementById("healOut");
  out.classList.remove("hidden");
  let html =
    '<div><strong>🏥 ' + t("healBatchCount") + ':</strong> <span style="color:var(--accent);font-size:15px">' + batches + ' ' + t("healBatchUnit") + '</span> (' + batch.toLocaleString() + ' ' + t("healBatchSize") + ')</div>' +
    '<div><strong>⏱️ ' + t("healTimeOneBatch") + ' ' + helps + 'x ' + t("healAllianceHelp") + ':</strong> ' +
    (finalBatchSec === 0 ? '<span style="color:var(--ok)">' + t("healInstant") + '</span>' :
      '<strong>' + formatSeconds(finalBatchSec) + ' (' + (finalBatchSec / 60).toFixed(1) + ' ' + t("healMinutes") + ')</strong> (' + t("healTimeBeforeHelp") + ': ' + formatSeconds(rawBatchSec) + ')') + '</div>' +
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
  const baseH = Math.max(0, parseFloat(document.getElementById("bH").value) || 0);
  const bonus = Math.max(0, parseFloat(document.getElementById("sB").value) || 0);
  const helps = Math.max(0, parseInt(document.getElementById("bHelps").value, 10) || 0);
  const speedupsH = Math.max(0, parseFloat(document.getElementById("aS").value) || 0);

  const realSecAfterBonus = (baseH * 3600) / (1 + bonus / 100);
  const helpRedSec = Math.max(realSecAfterBonus * (helps * 0.015), helps * 180);
  const afterHelpSec = Math.max(0, realSecAfterBonus - helpRedSec);
  const remSec = Math.max(0, afterHelpSec - speedupsH * 3600);

  const out = document.getElementById("buildOut");
  out.classList.remove("hidden");
  out.innerHTML =
    '<div><strong>' + tf("buildActualTime", { bonus: bonus, helps: helps }) + '</strong> ' + formatSeconds(afterHelpSec) + '</div>' +
    '<div><strong>' + t("buildRemaining") + '</strong> ' + (remSec === 0 ? '<span style="color:var(--ok)">' + t("buildInstant") + '</span>' : '<span style="color:var(--accent)">' + formatSeconds(remSec) + '</span> ' + tf("buildShortfall", { hours: (remSec / 3600).toFixed(1) })) + '</div>';
}

function calcStorehouse() {
  const cap = Math.max(0, parseFloat(document.getElementById("stCap").value) || 0);
  const bw = Math.max(0, parseFloat(document.getElementById("stBw").value) || 0);
  const si = Math.max(0, parseFloat(document.getElementById("stSi").value) || 0);

  const riskBw = Math.max(0, bw - cap);
  const riskSi = Math.max(0, si - cap * 0.25); // Kamień/Żelazo mają proporcjonalnie mniejszy limit ochrony
  const out = document.getElementById("stOut");
  out.classList.remove("hidden");
  if (riskBw === 0 && riskSi === 0) {
    out.innerHTML = '<span style="color:var(--ok)">' + t("storehouseSafe") + '</span>';
  } else {
    out.innerHTML =
      '<div style="color:var(--err)"><strong>' + t("storehouseRisk") + '</strong></div>' +
      '<div>' + t("storehouseFoodWood") + ' <strong>' + riskBw.toFixed(1) + 'M</strong></div>' +
      '<div>' + t("storehouseStoneIron") + ' <strong>' + riskSi.toFixed(1) + 'M</strong></div>' +
      '<div style="font-size:12px;color:var(--muted);margin-top:4px">' + t("storehouseAdvice") + '</div>';
  }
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

function calcBag() {
  const m1  = Math.max(0, parseInt(document.getElementById("sp1m").value, 10) || 0);
  const m5  = Math.max(0, parseInt(document.getElementById("sp5m").value, 10) || 0);
  const h1  = Math.max(0, parseInt(document.getElementById("sp1h").value, 10) || 0);
  const h3  = Math.max(0, parseInt(document.getElementById("sp3h").value, 10) || 0);
  const h8  = Math.max(0, parseInt(document.getElementById("sp8h").value, 10) || 0);
  const h24 = Math.max(0, parseInt(document.getElementById("sp24h").value, 10) || 0);

  const totalMins = m1 * 1 + m5 * 5 + h1 * 60 + h3 * 180 + h8 * 480 + h24 * 1440;
  const totalHours = (totalMins / 60).toFixed(1);
  const totalDays = (totalMins / 1440).toFixed(2);
  const kvkPts = totalMins * 30;

  const kSpeedEl = document.getElementById("kSpeed");
  if (kSpeedEl) kSpeedEl.value = totalMins;

  const out = document.getElementById("bagOut");
  out.classList.remove("hidden");
  out.innerHTML =
    '<div><strong>🎒 ' + t("bagSpeedupsTotal") + '</strong> <span style="color:var(--accent);font-size:15px">' + totalHours + 'h (' + totalDays + ' ' + t("days") + ')</span> (' + totalMins.toLocaleString() + ' ' + t("minutes") + ')</div>' +
    '<div><strong>🏆 ' + t("bagKvkPoints") + '</strong> <span style="color:var(--ok)">' + kvkPts.toLocaleString() + ' ' + t("pointsUnit") + '</span></div>';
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
    rates[key] = Math.max(0, Number(document.getElementById(id).value) || 0);
  });
  localStorage.setItem("doa_event_rates_" + mode, JSON.stringify(rates));
}

function loadKvkRates() {
  const select = document.getElementById("kMode");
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
    const input = document.getElementById(id);
    input.value = Number.isFinite(Number(rates[key])) ? Number(rates[key]) : 0;
  });
  lastKvkMode = mode;
  localStorage.setItem("doa_event_mode", mode);
}

function calcKvk() {
  const mins    = Math.max(0, parseInt(document.getElementById("kSpeed").value, 10) || 0);
  const tg      = Math.max(0, parseInt(document.getElementById("kTg").value, 10) || 0);
  const ttg     = Math.max(0, parseInt(document.getElementById("kTtg").value, 10) || 0);
  const dust    = Math.max(0, parseInt(document.getElementById("kDust").value, 10) || 0);
  const mythic  = Math.max(0, parseInt(document.getElementById("kMythic").value, 10) || 0);
  const epic    = Math.max(0, parseInt(document.getElementById("kEpic").value, 10) || 0);
  const essence = Math.max(0, parseInt(document.getElementById("kEssence").value, 10) || 0);
  const hammer  = Math.max(0, parseInt(document.getElementById("kHammer").value, 10) || 0);
  const mithril = Math.max(0, parseInt(document.getElementById("kMithril").value, 10) || 0);
  const widget  = Math.max(0, parseInt(document.getElementById("kWidget").value, 10) || 0);
  const charmSc = Math.max(0, parseInt(document.getElementById("kCharmPts").value, 10) || 0);
  const gearSc  = Math.max(0, parseInt(document.getElementById("kGearPts").value, 10) || 0);

  const rates = Object.fromEntries(Object.entries(EVENT_RATE_FIELDS).map(([key, id]) =>
    [key, Math.max(0, Number(document.getElementById(id).value) || 0)]));
  const mode = document.getElementById("kMode").value;

  const out = document.getElementById("kvkOut");
  out.classList.remove("hidden");
  if (mode !== "kvk" && Object.values(rates).every(rate => rate === 0)) {
    out.textContent = t("eventRatesMissing");
    out.classList.add("warn");
    return;
  }
  out.classList.remove("warn");
  const total = mins * rates.speed + tg * rates.tg + ttg * rates.ttg + dust * rates.dust +
    mythic * rates.mythic + epic * rates.epic + essence * rates.essence + hammer * rates.hammer +
    mithril * rates.mithril + widget * rates.widget + charmSc * rates.charm + gearSc * rates.gear;
  const eventName = document.getElementById("kMode").selectedOptions[0].textContent;
  out.innerHTML = '<div><strong>🎯 ' + t("kvkTotalLabel") + ' ' + escapeHtml(eventName) + ':</strong> ' +
    '<span style="color:var(--ok);font-size:18px;font-weight:800">' + Math.round(total).toLocaleString() + ' ' + t("pointsUnit") + '</span></div>';
}

function calcTruegold() {
  const cur = parseInt(document.getElementById("tgCur").value, 10) || 0;
  const tar = parseInt(document.getElementById("tgTar").value, 10) || 0;
  const scope = document.getElementById("tgScope").value;
  const ownTg = Math.max(0, parseInt(document.getElementById("tgOwned").value, 10) || 0);
  const ownTtg = Math.max(0, parseInt(document.getElementById("ttgOwned").value, 10) || 0);

  const out = document.getElementById("tgOut");
  out.classList.remove("hidden");

  if (tar <= cur) {
    out.innerHTML = '<span style="color:var(--accent)">' + t("invalidTargetLevel") + '</span>';
    return;
  }

  const tcLevels = [
    { tg: 660, ttg: 0 }, { tg: 790, ttg: 0 }, { tg: 1190, ttg: 0 }, { tg: 1400, ttg: 0 },
    { tg: 1675, ttg: 0 }, { tg: 1850, ttg: 45 }, { tg: 2100, ttg: 75 }, { tg: 2450, ttg: 120 }
  ];

  const mult = (scope === "tc_only") ? 1.0 : (scope === "core" ? 2.45 : 2.85);
  let reqTg = 0, reqTtg = 0;
  for (let i = cur; i < tar; i++) {
    reqTg += Math.round(tcLevels[i].tg * mult);
    reqTtg += Math.round(tcLevels[i].ttg * mult);
  }

  const kvkPts = reqTg * 2000 + reqTtg * 30000;
  out.innerHTML =
    '<div><strong>🔥 ' + tf("truegoldNeed", { from: cur, to: tar }) + '</strong></div>' +
    '<div>• ' + tf("resourceNeed", { resource: "Truegold", needed: reqTg.toLocaleString() }) + ' (' + t("resourceShortage") + ' <span style="color:' + (reqTg > ownTg ? 'var(--err)' : 'var(--ok)') + '">' + Math.max(0, reqTg - ownTg).toLocaleString() + '</span>)</div>' +
    (reqTtg > 0 ? '<div>• ' + tf("resourceNeed", { resource: "Tempered Truegold", needed: reqTtg.toLocaleString() }) + ' (' + t("resourceShortage") + ' <span style="color:' + (reqTtg > ownTtg ? 'var(--err)' : 'var(--ok)') + '">' + Math.max(0, reqTtg - ownTtg).toLocaleString() + '</span>)</div>' : '') +
    '<div style="margin-top:6px;color:var(--ok)"><strong>🏆 ' + t("kvkDayOnePoints") + ':</strong> ' + kvkPts.toLocaleString() + ' ' + t("pointsUnit") + '</div>';
}

function calcShards() {
  const cur = parseInt(document.getElementById("shCur").value, 10) || 0;
  const tar = parseInt(document.getElementById("shTar").value, 10) || 0;
  const owned = Math.max(0, parseInt(document.getElementById("shOwned").value, 10) || 0);
  const out = document.getElementById("shardOut");
  out.classList.remove("hidden");

  if (tar <= cur) {
    out.innerHTML = '<span style="color:var(--accent)">' + t("invalidTargetStar") + '</span>';
    return;
  }

  const starCosts = [10, 40, 115, 300, 600];
  let needed = 0;
  for (let i = cur; i < tar; i++) needed += starCosts[i];
  const missing = Math.max(0, needed - owned);
  const kvkPts = needed * 3040;

  out.innerHTML =
    '<div><strong>⭐ ' + tf("shardNeed", { from: cur, to: tar }) + '</strong> <span style="color:var(--accent);font-size:15px">' + needed + ' ' + t("shards") + '</span></div>' +
    '<div><strong>🎒 ' + t("bagStatus") + '</strong> ' + owned + ' → ' + (missing === 0 ? '<span style="color:var(--ok)">' + t("shardEnough") + '</span>' : '<span style="color:var(--err)">' + t("shardShortage") + ' ' + missing + '</span>') + '</div>' +
    '<div><strong>🏆 ' + t("kvkDayTwoPoints") + ':</strong> ' + kvkPts.toLocaleString() + ' ' + t("pointsUnit") + ' (3,040 ' + t("pointsUnit") + ' / ' + t("shards") + ')</div>';
}

function calcPets() {
  const food = Math.max(0, parseInt(document.getElementById("petFood").value, 10) || 0);
  const marks = Math.max(0, parseInt(document.getElementById("petMarks").value, 10) || 0);
  const medals = Math.max(0, parseInt(document.getElementById("petMedals").value, 10) || 0);

  const pts = marks * 1000 + medals * 15000 + Math.floor(food / 100) * 50;
  const out = document.getElementById("petOut");
  out.classList.remove("hidden");
  out.innerHTML =
    '<div><strong>🐺 ' + t("petsDayThreePoints") + ':</strong> <span style="color:var(--ok);font-size:16px">' + pts.toLocaleString() + ' ' + t("pointsUnit") + '</span></div>' +
    '<div style="font-size:12px;color:var(--muted);margin-top:4px">💡 ' + t("petsPlanningHint") + '</div>';
}

function calcVip() {
  const cur = parseInt(document.getElementById("vipCur").value, 10) || 5;
  const tar = parseInt(document.getElementById("vipTar").value, 10) || 9;
  const owned = Math.max(0, parseInt(document.getElementById("vipOwned").value, 10) || 0);

  // Przybliżone skumulowane punkty VIP od 0 do poziomu 1..12
  const vipCum = {
    5: 35000, 6: 75000, 7: 150000, 8: 300000,
    9: 600000, 10: 1200000, 11: 2400000, 12: 4500000
  };
  const out = document.getElementById("vipOut");
  out.classList.remove("hidden");
  if (tar <= cur) {
    out.innerHTML = '<span style="color:var(--accent)">' + t("invalidVipTarget") + '</span>';
    return;
  }
  const req = Math.max(0, (vipCum[tar] - vipCum[cur]) - owned);
  out.innerHTML =
    '<div><strong>👑 ' + tf("vipPointsMissing", { from: cur, to: tar }) + '</strong> <span style="color:var(--accent);font-size:15px">' + req.toLocaleString() + ' ' + t("pointsUnit") + ' (1 Gem = 1 VIP ' + t("pointsUnit") + ')</span></div>' +
    '<div style="font-size:12px;color:var(--info);margin-top:4px">💡 ' + t("vipPlanningHint") + '</div>';
}

function initializeTacticalTools() {
  const now = Date.now();
  const nextSlot = Math.ceil(now / (30 * 60 * 1000)) * 30 * 60 * 1000;
  document.getElementById("raidImpact").value = formatUtcInput(now + 15 * 60 * 1000, true);
  document.getElementById("ministryStart").value = formatUtcInput(nextSlot, false);
  const savedMode = localStorage.getItem("doa_event_mode");
  if (["kvk", "mobilization", "governor"].includes(savedMode)) {
    document.getElementById("kMode").value = savedMode;
    lastKvkMode = savedMode;
  }
  loadKvkRates();
  Object.values(EVENT_RATE_FIELDS).forEach(id => {
    document.getElementById(id).addEventListener("change", () => saveKvkRates(document.getElementById("kMode").value));
  });
  renderWarAcademyRows();
}

