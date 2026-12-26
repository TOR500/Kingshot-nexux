function compareHeroes() {
  const output = document.getElementById("heroCompareOut");
  if (!output) return;
  const heroes = ["A", "B"].map(side => ({
    name: document.getElementById("hero" + side + "Name").value.trim(),
    generation: document.getElementById("hero" + side + "Gen").value,
    troopValue: document.getElementById("hero" + side + "Class").value,
    troop: document.getElementById("hero" + side + "Class").selectedOptions[0].textContent,
    attack: Number(document.getElementById("hero" + side + "Attack").value),
    lethality: Number(document.getElementById("hero" + side + "Lethality").value),
    damage: Number(document.getElementById("hero" + side + "Damage").value)
  }));
  if (heroes.every(hero => !hero.name)) {
    output.textContent = t("heroComparePrompt");
    output.classList.remove("danger");
    return;
  }
  if (heroes.some(hero => !hero.name || ![hero.attack, hero.lethality, hero.damage].every(value =>
    Number.isFinite(value) && value >= 0 && value <= 10000) || !hero.troopValue)) {
    output.textContent = t("heroCompareInvalid");
    output.classList.add("danger");
    return;
  }
  output.classList.remove("danger");
  const [heroA, heroB] = heroes;
  const metrics = [
    ["heroCompareAttack", "attack"],
    ["heroCompareLethality", "lethality"],
    ["heroCompareDamage", "damage"]
  ];
  output.innerHTML = '<strong>' + t("heroCompareStat") + '</strong><table class="hero-compare-table"><thead><tr><th></th>' +
    '<th>' + escapeHtml(heroA.name) + ' <span class="badge info">' + t("heroGenerationShort") + ' ' + heroA.generation + ' · ' + escapeHtml(heroA.troop) + '</span></th>' +
    '<th>' + escapeHtml(heroB.name) + ' <span class="badge info">' + t("heroGenerationShort") + ' ' + heroB.generation + ' · ' + escapeHtml(heroB.troop) + '</span></th>' +
    '<th>' + t("heroCompareDifference") + '</th></tr></thead><tbody>' +
    metrics.map(([label, key]) => {
      const difference = heroA[key] - heroB[key];
      const delta = (difference > 0 ? "+" : "") + difference.toLocaleString(undefined, { maximumFractionDigits: 2 }) + "%";
      return '<tr><th>' + t(label) + '</th><td>' + heroA[key].toLocaleString() + '%</td><td>' +
        heroB[key].toLocaleString() + '%</td><td>' + delta + '</td></tr>';
    }).join("") + '</tbody></table>';
}

/* ==========================================================================
   TACTICS, BEAR TRAP & BATTLE COUNTER SIMULATOR
   ========================================================================== */
let activeCustomBearGen = "";

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function parseUtcInput(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value || "");
  if (!match) return NaN;
  const parts = match.slice(1).map(part => Number(part || 0));
  const timestamp = Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3], parts[4], parts[5]);
  const date = new Date(timestamp);
  if (date.getUTCFullYear() !== parts[0] || date.getUTCMonth() !== parts[1] - 1 ||
      date.getUTCDate() !== parts[2] || date.getUTCHours() !== parts[3] ||
      date.getUTCMinutes() !== parts[4] || date.getUTCSeconds() !== parts[5]) return NaN;
  return timestamp;
}

function formatUtcInput(timestamp, includeSeconds) {
  const date = new Date(timestamp);
  return date.toISOString().slice(0, includeSeconds ? 19 : 16);
}

function formatUtc(timestamp) {
  return new Date(timestamp).toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

function calcBear() {
  const gen = document.getElementById("bearGen").value;
  const role = document.getElementById("bearRole").value;
  const customWrap = document.getElementById("bearCustomRoster");
  const customHint = document.getElementById("bearCustomHint");
  if (gen === "g6" || gen === "g7") {
    if (activeCustomBearGen !== gen) {
      let saved = {};
      try {
        saved = JSON.parse(localStorage.getItem("doa_bear_" + gen) || "{}");
        if (!saved || typeof saved !== "object" || Array.isArray(saved)) saved = {};
      } catch (error) {
        console.error("Invalid saved Bear Trap roster:", error);
        localStorage.removeItem("doa_bear_" + gen);
      }
      document.getElementById("bearCustomLeader").value = saved.leader || "";
      document.getElementById("bearCustomJoiners").value = saved.joiners || "";
      activeCustomBearGen = gen;
    } else {
      localStorage.setItem("doa_bear_" + gen, JSON.stringify({
        leader: document.getElementById("bearCustomLeader").value,
        joiners: document.getElementById("bearCustomJoiners").value
      }));
    }
    customWrap.classList.remove("hidden");
    customHint.classList.remove("hidden");
  } else {
    activeCustomBearGen = "";
    customWrap.classList.add("hidden");
    customHint.classList.add("hidden");
  }

  const setups = {
    g1: { leader: "Jabel + Chenko + Yeonwoo", joiners: "Chenko / Yeonwoo / Amane / Jabel" },
    g2: { leader: "Zoe + Hilde + Marlin", joiners: "Chenko / Yeonwoo / Amane / Marlin" },
    g3: { leader: "Petra + Jaeger + Zoe (or Marlin)", joiners: "Chenko / Yeonwoo / Amane / Jaeger" },
    g4: { leader: "Alcar + Rosa + Margot", joiners: "Chenko / Yeonwoo / Margot / Rosa" },
    g5: { leader: "Long Fei + Thrud + Vivian", joiners: "Vivian / Margot / Chenko / Yeonwoo" },
    g6: { leader: document.getElementById("bearCustomLeader").value.trim(), joiners: document.getElementById("bearCustomJoiners").value.trim() },
    g7: { leader: document.getElementById("bearCustomLeader").value.trim(), joiners: document.getElementById("bearCustomJoiners").value.trim() }
  };
  const genIndex = Math.max(0, parseInt(gen.slice(1), 10) - 1);
  const s = setups[gen] || setups.g5;
  let html = "";
  if (role === "both" || role === "leader") {
    html += '<div class="step-item"><span><strong>' + t("bearLeaderTitle") + '</strong> ' + escapeHtml(s.leader || t("bearCustomEmpty")) + '</span><span class="badge">' + t("bearMainRally") + '</span></div>';
  }
  if (role === "both" || role === "joiner") {
    html += '<div class="step-item"><span><strong>' + t("bearJoinerTitle") + '</strong> ' + escapeHtml(s.joiners || t("bearCustomEmpty")) + '</span><span class="badge ok">' + t("bearFirstSlotOnly") + '</span></div>';
  }
  const notes = (LANG_PACK[currentLang] || LANG_PACK.en).bearNotes || LANG_PACK.en.bearNotes;
  html += '<div style="margin-top:6px"><strong>' + t("bearFormation") + '</strong> ' + t("bearRatios") + '</div>';
  html += '<div style="color:var(--muted);font-size:12px;margin-top:4px">💡 ' + notes[genIndex] + ' ' + t("bearJoinerWarning") + '</div>';
  const out = document.getElementById("bearOut");
  if (out) out.innerHTML = html;
}

function calcRaidSync() {
  const out = document.getElementById("raidSyncOut");
  out.classList.remove("hidden");
  const impact = parseUtcInput(document.getElementById("raidImpact").value);
  if (!Number.isFinite(impact)) {
    out.textContent = t("raidInvalidTarget");
    out.classList.add("danger");
    return;
  }
  const lines = document.getElementById("raidPlayers").value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const players = [];
  for (const line of lines) {
    const match = /^(.+?),\s*(\d+)$/.exec(line);
    const seconds = match ? Number(match[2]) : NaN;
    if (!match || !match[1].trim() || !Number.isSafeInteger(seconds) || seconds < 0) {
      out.textContent = t("raidPlayerFormat") + " " + line;
      out.classList.add("danger");
      return;
    }
    players.push({ name: match[1].trim(), launch: impact - seconds * 1000, seconds });
  }
  if (players.length < 2) {
    out.textContent = t("raidInvalidPlayers");
    out.classList.add("danger");
    return;
  }
  players.sort((a, b) => a.launch - b.launch || a.name.localeCompare(b.name));
  out.classList.remove("danger");
  out.innerHTML = '<strong>' + t("raidResultTitle") + '</strong><div>' +
    players.map(player => '<div class="step-item"><strong>' + escapeHtml(player.name) + '</strong><span>' +
      formatUtc(player.launch) + ' <span class="badge info">' + player.seconds + 's</span></span></div>').join("") +
    '</div><div style="margin-top:8px">' + t("raidImpactResult") + ' <strong>' + formatUtc(impact) + '</strong></div>';
}

function generateMinistrySchedule() {
  const out = document.getElementById("ministryCopyStatus");
  out.classList.add("hidden");
  const start = parseUtcInput(document.getElementById("ministryStart").value);
  const slots = Number(document.getElementById("ministrySlots").value);
  const players = document.getElementById("ministryPlayers").value.split(",").map(name => name.trim()).filter(Boolean);
  const scheduleOutput = document.getElementById("ministryOut");
  scheduleOutput.classList.remove("hidden");
  if (!Number.isFinite(start) || !Number.isInteger(slots) || slots < 1 || slots > 48 || players.length === 0) {
    document.getElementById("ministryScheduleText").value = t("ministryInvalid");
    return;
  }
  const roles = (LANG_PACK[currentLang] || LANG_PACK.en).ministryRoles || LANG_PACK.en.ministryRoles;
  const rows = [];
  for (let index = 0; index < slots; index++) {
    const slotStart = start + index * 30 * 60 * 1000;
    const slotEnd = slotStart + 30 * 60 * 1000;
    const date = new Date(slotStart).toISOString().slice(0, 10);
    const timeRange = new Date(slotStart).toISOString().slice(11, 16) + "–" + new Date(slotEnd).toISOString().slice(11, 16);
    rows.push("• **" + date + " " + timeRange + " UTC — " + roles[index % roles.length] + ":** " + players[index % players.length]);
  }
  document.getElementById("ministryScheduleText").value = rows.join("\n");
}

async function copyMinistrySchedule() {
  const status = document.getElementById("ministryCopyStatus");
  status.classList.remove("hidden", "danger");
  try {
    await navigator.clipboard.writeText(document.getElementById("ministryScheduleText").value);
    status.textContent = t("ministryCopied");
  } catch (error) {
    status.textContent = t("ministryCopyFailed");
    status.classList.add("danger");
  }
}

function runBattleSim() {
  const aCnt = Math.max(1000, parseInt(document.getElementById("simAttCnt").value, 10) || 150000);
  const aTier = parseFloat(document.getElementById("simAttTier").value) || 1.5;
  const aForm = document.getElementById("simAttForm").value.split(",").map(Number);
  const aStat = Math.max(0, parseFloat(document.getElementById("simAttStat").value) || 0);

  const dCnt = Math.max(1000, parseInt(document.getElementById("simDefCnt").value, 10) || 160000);
  const dTier = parseFloat(document.getElementById("simDefTier").value) || 1.5;
  const dForm = document.getElementById("simDefForm").value.split(",").map(Number);
  const dStat = Math.max(0, parseFloat(document.getElementById("simDefStat").value) || 0);

  // Obliczenie przewagi kontr (Inf > Cav > Arc > Inf)
  const [ai, ac, aa] = aForm.map(x => x / 100);
  const [di, dc, da] = dForm.map(x => x / 100);

  const attCounterBonus = 1 + ((ai * dc + ac * da + aa * di) - (di * ac + dc * aa + da * ai)) * 0.45;
  const attEffective = aCnt * aTier * (1 + aStat / 100) * Math.max(0.75, attCounterBonus);
  const defEffective = dCnt * dTier * (1 + dStat / 100) * 1.05; // Lekki bonus obrony garnizonu

  const ratio = attEffective / defEffective;
  const winProb = Math.min(98, Math.max(2, Math.round(50 + (ratio - 1) * 110)));
  const attWin = ratio >= 1.0;

  const out = document.getElementById("simOut");
  out.classList.remove("hidden");
  out.innerHTML =
    '<div><strong>⚔️ ' + t("battleResultTitle") + ':</strong> ' + (attWin ? '<span style="color:var(--ok);font-size:15px">' + tf("battleAttackerVictory", { chance: winProb }) + '</span>' : '<span style="color:var(--err);font-size:15px">' + tf("battleDefenseHeld", { chance: 100 - winProb }) + '</span>') + '</div>' +
    '<div style="margin-top:4px">• ' + t("battleAttackPower") + ': <strong>' + Math.round(attEffective).toLocaleString() + '</strong> | ' + t("battleDefensePower") + ': <strong>' + Math.round(defEffective).toLocaleString() + '</strong></div>' +
    '<div style="font-size:12px;color:var(--info);margin-top:4px">💡 ' + t("battleTacticalHint") + ': ' + (aa > 0.5 ? t("battleTipLowInfantry") : (di >= 0.7 ? t("battleTipDefHeavy") : t("battleTipBalanced"))) + '</div>';
}

function calcMarch() {
  const cap = Math.max(0, parseInt(document.getElementById("mCap").value, 10) || 0);
  const mode = document.getElementById("mMode").value;
  const queues = Math.max(1, Math.min(6, parseInt(document.getElementById("mQueues").value, 10) || 1));
  const custBox = document.getElementById("customRatioBox");

  const ratios = {
    bear: [0.10, 0.10, 0.80],
    bear_pure: [0.05, 0.05, 0.90],
    pvp: [0.50, 0.20, 0.30],
    def: [0.60, 0.20, 0.20],
    cj: [0.80, 0.20, 0.00]
  };

  let ri, rc, ra;
  if (mode === "custom") {
    custBox.classList.remove("hidden");
    const pi = Math.max(0, parseFloat(document.getElementById("custInf").value) || 0);
    const pc = Math.max(0, parseFloat(document.getElementById("custCav").value) || 0);
    const pa = Math.max(0, parseFloat(document.getElementById("custArc").value) || 0);
    const sum = (pi + pc + pa) || 100;
    ri = pi / sum; rc = pc / sum; ra = pa / sum;
  } else {
    custBox.classList.add("hidden");
    [ri, rc, ra] = ratios[mode] || ratios.bear;
  }

  const i = Math.floor(cap * ri);
  const c = Math.floor(cap * rc);
  const a = cap - i - c;

  let html = '<div><strong>' + tf("marchSingleResult", { capacity: cap.toLocaleString(), infantry: i.toLocaleString(), cavalry: c.toLocaleString(), archers: a.toLocaleString() }) + '</strong></div>';
  if (queues > 1) {
    html += '<div style="margin-top:6px;color:var(--info)"><strong>' + tf("marchTotalResult", { queues, total: (cap * queues).toLocaleString(), infantry: (i * queues).toLocaleString(), cavalry: (c * queues).toLocaleString(), archers: (a * queues).toLocaleString() }) + '</strong></div>';
  }
  const out = document.getElementById("marchOut");
  if (out) out.innerHTML = html;
}

