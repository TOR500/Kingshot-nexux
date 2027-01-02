function compareHeroes() {
  const output = document.getElementById("heroCompareOut");
  if (!output) return;
  const heroes = ["A", "B"].map(side => ({
    name: readText("hero" + side + "Name"),
    generation: readText("hero" + side + "Gen"),
    troopValue: readText("hero" + side + "Class"),
    troop: readSelectText("hero" + side + "Class"),
    attack: readNumber("hero" + side + "Attack"),
    lethality: readNumber("hero" + side + "Lethality"),
    damage: readNumber("hero" + side + "Damage")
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
  const raw = {};
  metrics.forEach(([, key]) => {
    const suffix = key[0].toUpperCase() + key.slice(1);
    raw["a" + suffix] = heroA[key];
    raw["b" + suffix] = heroB[key];
    raw[key + "Diff"] = heroA[key] - heroB[key];
  });
  window.recordCalculatorComputation?.("heroCompareOut", raw, t("heroCompareDifference") + ": " +
    metrics.map(([label, key]) => t(label) + " " +
      (heroA[key] - heroB[key]).toLocaleString(undefined, { maximumFractionDigits: 2 }) + "%").join(" · "));
}

/* ==========================================================================
   TACTICS, BEAR TRAP & BATTLE COUNTER SIMULATOR
   ========================================================================== */
let activeCustomBearGen = "";
const BEAR_META_PRESETS = {
  g1: { leader: "Jabel + Chenko + Yeonwoo", joiners: "Chenko / Yeonwoo / Amane / Jabel" },
  g2: { leader: "Zoe + Hilde + Marlin", joiners: "Chenko / Yeonwoo / Amane / Marlin" },
  g3: { leader: "Petra + Jaeger + Zoe / Marlin", joiners: "Chenko / Yeonwoo / Amane / Jaeger" },
  g4: { leader: "Alcar + Rosa + Margot", joiners: "Chenko / Yeonwoo / Margot / Rosa" },
  g5: { leader: "Long Fei + Thrud + Vivian", joiners: "Vivian / Margot / Chenko / Yeonwoo" }
};
const HERO_META_RECORDS = [
  { name: "Jabel", generation: "g1", troop: "cavalry", rarity: "mythic", roles: ["garrison"] },
  { name: "Chenko", generation: "g1", troop: "cavalry", rarity: "epic", roles: ["joiner"] },
  { name: "Amane", generation: "g1", troop: "archer", rarity: "epic", roles: ["joiner"] },
  { name: "Yeonwoo", generation: "g1", troop: "archer", rarity: "epic", roles: ["joiner"] },
  { name: "Zoe", generation: "g2", troop: "infantry", rarity: "mythic", roles: ["garrison"] },
  { name: "Hilde", generation: "g2", troop: "cavalry", rarity: "mythic", roles: ["garrison", "joiner"] },
  { name: "Marlin", generation: "g2", troop: "archer", rarity: "mythic", roles: ["leader"] }
];

function getEl(id) {
  return document.getElementById(id);
}

function readText(id, fallback = "") {
  const el = getEl(id);
  return el && typeof el.value === "string" ? el.value.trim() : fallback;
}

function readInt(id, fallback = 0, min = -Infinity, max = Infinity) {
  const value = Number.parseInt(readText(id, String(fallback)), 10);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function readNumber(id, fallback = 0, min = -Infinity, max = Infinity) {
  const value = Number.parseFloat(readText(id, String(fallback)));
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function readSelectText(id, fallback = "") {
  const el = getEl(id);
  if (!el || !el.selectedOptions || !el.selectedOptions[0]) return fallback;
  return String(el.selectedOptions[0].textContent || "").trim();
}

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
  const gen = readText("bearGen", "g1");
  const role = readText("bearRole", "both");
  const customWrap = getEl("bearCustomRoster");
  const customHint = getEl("bearCustomHint");
  const leaderInput = getEl("bearCustomLeader");
  const joinersInput = getEl("bearCustomJoiners");
  if (!customWrap || !customHint || !leaderInput || !joinersInput) return;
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
      leaderInput.value = saved.leader || "";
      joinersInput.value = saved.joiners || "";
      activeCustomBearGen = gen;
    } else {
      localStorage.setItem("doa_bear_" + gen, JSON.stringify({
        leader: leaderInput.value,
        joiners: joinersInput.value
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
    ...BEAR_META_PRESETS,
    g6: { leader: leaderInput.value.trim(), joiners: joinersInput.value.trim() },
    g7: { leader: leaderInput.value.trim(), joiners: joinersInput.value.trim() }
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
  const pack = typeof getCurrentLangPack === "function" ? getCurrentLangPack() : null;
  if (!pack || !Array.isArray(pack.bearNotes)) return;
  const notes = pack.bearNotes;
  html += '<div style="margin-top:6px"><strong>' + t("bearFormation") + '</strong> ' + t("bearRatios") + '</div>';
  html += '<div style="color:var(--muted);font-size:12px;margin-top:4px">💡 ' + notes[genIndex] + ' ' + t("bearJoinerWarning") + '</div>';
  const out = document.getElementById("bearOut");
  if (!out) return;
  out.innerHTML = html;
  const formation = window.DoaGameMath?.FORMATIONS?.bear;
  const generation = genIndex + 1;
  const roleKey = role === "leader" ? "bearRoleLeader" : role === "joiner" ? "bearRoleJoiner" : "bearRoleBoth";
  window.recordCalculatorComputation?.("bearOut", {
    generation,
    leaderShown: Number(role !== "joiner"),
    joinerShown: Number(role !== "leader"),
    presetLineup: Number(Object.hasOwn(BEAR_META_PRESETS, gen)),
    ...(formation ? { infantryPct: formation[0], cavalryPct: formation[1], archerPct: formation[2] } : {})
  }, [t("heroGenerationShort") + " " + generation, t(roleKey), formation?.join("/")].filter(Boolean).join(" · "));
}

function heroMetaGenerationLabel(generation) {
  if (generation === "g1") return t("bearGen1");
  if (generation === "g2") return t("bearGen2");
  if (generation === "g3") return t("bearGen3");
  if (generation === "g4") return t("bearGen4");
  return t("bearGen5");
}

function heroMetaRarityLabel(rarity) {
  return rarity === "epic" ? t("heroRarityEpic") : t("heroRarityMythic");
}

function heroMetaTroopLabel(troop) {
  if (troop === "infantry") return t("heroInfantry");
  if (troop === "cavalry") return t("heroCavalry");
  return t("heroArcher");
}

function renderHeroMetaGuide() {
  const list = getEl("heroMetaList");
  const generationSelect = getEl("heroMetaGeneration");
  const roleSelect = getEl("heroMetaRole");
  const applyButton = getEl("heroMetaApplyBtn");
  if (!list || !generationSelect || !roleSelect || !applyButton) return;

  const generation = generationSelect.value;
  const role = roleSelect.value;
  const troop = getEl("heroMetaTroop")?.value || "all";
  const showApply = generation !== "all" && troop === "all" && ["leader", "joiner"].includes(role);
  applyButton.classList.toggle("hidden", !showApply);

  const heroRecords = HERO_META_RECORDS.filter(hero =>
    (generation === "all" || hero.generation === generation) &&
    (role === "all" || hero.roles.includes(role)) &&
    (troop === "all" || hero.troop === troop)
  ).map(hero => {
    const roleBadges = hero.roles.map(heroRole => {
      const labelKey = heroRole === "garrison" ? "heroMetaGarrison" :
        heroRole === "leader" ? "bearRoleLeader" : "bearRoleJoiner";
      return '<span class="badge info">' + escapeHtml(t(labelKey)) + "</span>";
    }).join("");
    const skillPriority = hero.roles.includes("joiner") ?
      '<span class="badge optimal">' + escapeHtml(t("bearFirstSlotOnly")) + "</span>" : "";
    return '<article class="hero-meta-card" data-rarity="' + hero.rarity + '">' +
      '<div class="hero-meta-tags"><span class="badge rarity-' + hero.rarity + '">' +
      escapeHtml(heroMetaRarityLabel(hero.rarity)) +
      "</span><span class=\"badge info\">" + escapeHtml(heroMetaTroopLabel(hero.troop)) +
      "</span></div><h3>" + escapeHtml(hero.name) + "</h3><div class=\"hero-meta-tags\">" +
      roleBadges + skillPriority + "</div></article>";
  });

  const generations = generation === "all" ? Object.keys(BEAR_META_PRESETS) : [generation];
  const roles = role === "all" ? ["leader", "joiner"] : ["leader", "joiner"].includes(role) ? [role] : [];
  const squadCards = troop === "all" ? generations.flatMap(gen => {
    const preset = BEAR_META_PRESETS[gen];
    if (!preset) return [];
    return roles.map(presetRole => {
      const isLeader = presetRole === "leader";
      const generationLabel = heroMetaGenerationLabel(gen);
      return '<article class="hero-meta-card hero-meta-squad">' +
        '<div class="hero-meta-tags"><span class="badge info">' + escapeHtml(generationLabel) + "</span>" +
        '<span class="badge ' + (isLeader ? "ready" : "optimal") + '">' +
        escapeHtml(t(isLeader ? "bearMainRally" : "bearFirstSlotOnly")) + "</span></div>" +
        "<h3>" + escapeHtml(t(isLeader ? "bearLeaderTitle" : "bearJoinerTitle")) +
        "</h3><p>" + escapeHtml(isLeader ? preset.leader : preset.joiners) + "</p></article>";
    });
  }) : [];

  list.innerHTML = heroRecords.concat(squadCards).join("") ||
    '<p class="info-box hero-meta-empty">' + t("heroMetaNoPreset") + "</p>";
}

function applyHeroMetaSquad() {
  const generation = readText("heroMetaGeneration");
  const role = readText("heroMetaRole");
  if (!BEAR_META_PRESETS[generation] || !["leader", "joiner"].includes(role)) return;
  const bearGeneration = getEl("bearGen");
  const bearRole = getEl("bearRole");
  if (!bearGeneration || !bearRole) return;
  bearGeneration.value = generation;
  bearRole.value = role;
  openTab("tactics");
  calcBear();
  getEl("bearOut")?.scrollIntoView({ behavior: "smooth", block: "center" });
  showToast(t("heroMetaApplied"));
}

function calcRaidSync() {
  const out = getEl("raidSyncOut");
  const impactInput = getEl("raidImpact");
  const playersInput = getEl("raidPlayers");
  if (!out || !impactInput || !playersInput) return;
  out.classList.remove("hidden");
  const impact = parseUtcInput(impactInput.value);
  if (!Number.isFinite(impact)) {
    out.textContent = t("raidInvalidTarget");
    out.classList.add("danger");
    return;
  }
  const lines = playersInput.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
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
  const marchSeconds = players.map(player => player.seconds);
  // Historia przyjmuje tylko agregaty z ograniczonej listy (do 100 marszów po maks. 24 h).
  if (players.length > 100 || marchSeconds.some(seconds => seconds > 86400)) return;
  const minMarchSeconds = Math.min(...marchSeconds);
  const maxMarchSeconds = Math.max(...marchSeconds);
  window.recordCalculatorComputation?.("raidSyncOut", {
    playerCount: players.length,
    minMarchSeconds,
    maxMarchSeconds,
    launchSpreadSeconds: maxMarchSeconds - minMarchSeconds
  }, t("raidResultTitle") + " " + players.length + " · " + minMarchSeconds + "–" + maxMarchSeconds + "s");
}

const RALLY_SKILL_OPTIONS = Object.freeze([
  ["", "rallySkillNotSpecified"],
  ["attack", "rallySkillAttack"],
  ["defense", "rallySkillDefense"],
  ["health", "rallySkillHealth"],
  ["lethality", "rallySkillLethality"],
  ["other", "rallySkillOther"],
  ["none", "rallySkillNone"]
]);

function refreshRallyJoinerSkillLabels() {
  for (let index = 1; index <= 4; index++) {
    const select = getEl("rallyJoinerSkill" + index);
    if (!select) continue;
    const selected = select.value;
    select.replaceChildren();
    RALLY_SKILL_OPTIONS.forEach(([value, key]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = t(key);
      select.appendChild(option);
    });
    select.value = RALLY_SKILL_OPTIONS.some(([value]) => value === selected) ? selected : "";
  }
  updateRallyJoinerSkillCheck();
}

function updateRallyJoinerSkillCheck() {
  const output = getEl("rallyJoinerSkillCheck");
  if (!output) return;
  const slots = [1, 2, 3, 4].map(index => ({
    index,
    name: readText("rallyJoiner" + index),
    skill: getEl("rallyJoinerSkill" + index)?.value || ""
  })).filter(slot => slot.name);
  const specified = slots.filter(slot => slot.skill);
  if (!slots.length || !specified.length || specified.length < slots.length) {
    output.textContent = slots.length ?
      tf("rallySkillPartialPrompt", { selected: specified.length, total: slots.length }) :
      t("rallySkillPrompt");
    return;
  }
  const missing = slots.find(slot => slot.skill === "none");
  if (missing) {
    output.textContent = tf("rallySkillSwapHint", { slot: missing.index });
    return;
  }
  const counts = new Map();
  slots.forEach(slot => counts.set(slot.skill, (counts.get(slot.skill) || 0) + 1));
  const repeated = [...counts.entries()].filter(([skill, count]) => skill !== "other" && count > 1).map(([skill]) =>
    t(RALLY_SKILL_OPTIONS.find(([value]) => value === skill)?.[1] || "rallySkillOther"));
  output.textContent = repeated.length ?
    tf("rallySkillDuplicates", { skills: repeated.join(", ") }) :
    t("rallySkillCheckClear");
}

function initializeRallyJoinerSkillCheck() {
  refreshRallyJoinerSkillLabels();
  const check = getEl("rallyJoinerSkillCheck");
  if (!check || check.dataset.skillCheckInitialized === "true") return;
  check.dataset.skillCheckInitialized = "true";
  for (let index = 1; index <= 4; index++) {
    getEl("rallyJoinerSkill" + index)?.addEventListener("change", updateRallyJoinerSkillCheck);
    getEl("rallyJoiner" + index)?.addEventListener("input", updateRallyJoinerSkillCheck);
  }
}

window.refreshRallyJoinerSkillLabels = refreshRallyJoinerSkillLabels;

function generateRallyCallout() {
  const output = getEl("rallyCalloutOut");
  const text = getEl("rallyCalloutText");
  if (!output || !text) return;
  output.classList.remove("hidden");
  const target = readText("rallyTarget");
  const leader = readText("rallyLeader");
  const joiners = [1, 2, 3, 4].map(index => readText("rallyJoiner" + index));
  updateRallyJoinerSkillCheck();
  const impact = parseUtcInput(readText("rallyImpact"));
  const travelSeconds = Number(readText("rallyTravelSeconds"));
  if (!target || !leader || joiners.some(name => !name) || !Number.isFinite(impact) ||
      !Number.isSafeInteger(travelSeconds) || travelSeconds < 1 || travelSeconds > 86400) {
    text.value = t("rallyCalloutError");
    text.classList.add("danger");
    return;
  }

  const launch = impact - travelSeconds * 1000;
  if (!Number.isSafeInteger(launch) || launch < 0) {
    text.value = t("rallyCalloutError");
    text.classList.add("danger");
    return;
  }
  text.classList.remove("danger");
  text.value = tf("rallyCalloutFormat", {
    target: target,
    impact: formatUtc(impact),
    launch: formatUtc(launch),
    leader: leader,
    joiners: joiners.join(" · ")
  });
}

async function copyRallyCallout() {
  const text = getEl("rallyCalloutText");
  if (!text || !text.value || text.classList.contains("danger")) return;
  try {
    await navigator.clipboard.writeText(text.value);
    showToast(t("rallyCopied"));
  } catch (error) {
    console.error("Could not copy rally callout:", error);
    showToast(t("clipboardCopyError"), "error");
  }
}

const RALLY_SYNC_MODES = Object.freeze(["bear", "solo", "hybrid", "arena", "garrison"]);
const RALLY_SYNC_MODE_LABELS = Object.freeze({
  bear: "marchModeBear",
  solo: "scanGoalSolo",
  hybrid: "scanGoalHybrid",
  arena: "scanGoalArena",
  garrison: "scanGoalGarrison"
});
let rallySyncSignature = "";

function rallySyncMode() {
  const selected = getEl("wargameCombatMode")?.value ||
    document.querySelector("[data-tactical-mode][aria-pressed='true']")?.dataset.tacticalMode ||
    window.readTacticalSnapshot?.()?.goal;
  return RALLY_SYNC_MODES.includes(selected) ? selected : "solo";
}

function rallySyncRatio(mode, snapshot) {
  const codex = window.KINGSHOT_CODEX;
  if (!codex?.referenceFormations) return null;
  if (snapshot && !snapshot.demo && snapshot.marchMode === "custom" && snapshot.customFormation) {
    const total = snapshot.customFormation.reduce((sum, value) => sum + value, 0);
    if (total > 0) {
      const exact = snapshot.customFormation.map(value => value * 100 / total);
      const ratio = exact.map(Math.floor);
      const remainder = 100 - ratio.reduce((sum, value) => sum + value, 0);
      exact.map((value, index) => ({ index, fraction: value - ratio[index] }))
        .sort((left, right) => right.fraction - left.fraction)
        .slice(0, remainder)
        .forEach(({ index }) => { ratio[index] += 1; });
      return ratio;
    }
  }
  if (snapshot && !snapshot.demo && ["hybrid", "arena"].includes(mode)) {
    const scannedFormation = {
      bear: "bear",
      bear_pure: "bearHigh",
      pvp: "pvp",
      def: "garrison"
    }[snapshot.marchMode];
    const scannedReference = scannedFormation && codex.referenceFormations[scannedFormation];
    if (Array.isArray(scannedReference)) return [...scannedReference];
  }
  const formationName = mode === "bear" ? "bear" : mode === "garrison" ? "garrison" : "pvp";
  const reference = codex.referenceFormations[formationName];
  return Array.isArray(reference) ? [...reference] : null;
}

function rallySyncHeroPool(mode, snapshot) {
  const codex = window.KINGSHOT_CODEX;
  if (!codex?.heroes) return [];
  const goalRule = codex.backpackGoalRules[mode] || {};
  const candidate = hero => (mode === "garrison" ?
    hero.roles.includes("garrison") || hero.roles.includes("leader") :
    hero.roles.includes("joiner"));
  const order = hero => goalRule.preferredTroop && hero.troop === goalRule.preferredTroop ? 0 : 1;
  const scannedNames = snapshot && !snapshot.demo ?
    new Set(snapshot.heroes.map(hero => hero.name.trim().toLocaleLowerCase()).filter(Boolean)) : new Set();
  return codex.heroes.filter(candidate).sort((left, right) =>
    Number(scannedNames.has(right.name.toLocaleLowerCase())) -
      Number(scannedNames.has(left.name.toLocaleLowerCase())) ||
    order(left) - order(right) || left.generation - right.generation || left.name.localeCompare(right.name));
}

function currentRallySyncData() {
  const mode = rallySyncMode();
  const ratio = ["rallyRatioInfantry", "rallyRatioCavalry", "rallyRatioArchers"]
    .map(id => getEl(id)?.value.trim() ? Number(getEl(id).value) : NaN);
  const heroes = [1, 2, 3].map(index => getEl("rallySyncHero" + index)?.value || "");
  const validRatio = ratio.every(value => Number.isInteger(value) && value >= 0 && value <= 100) &&
    ratio.reduce((sum, value) => sum + value, 0) === 100;
  const codexHeroes = new Set((window.KINGSHOT_CODEX?.heroes || []).map(hero => hero.name));
  if (!validRatio || heroes.some(name => !codexHeroes.has(name)) || new Set(heroes).size !== 3) return null;
  return { mode, ratio, heroes };
}

function updateRallySyncPreview() {
  const preview = getEl("rallySyncPreview");
  if (!preview) return;
  const data = currentRallySyncData();
  if (!data) {
    preview.textContent = t("rallySyncInvalid");
    return;
  }
  const draft = window.getTacticalPreview?.();
  const names = draft?.draft ? draft.heroes.filter(hero => hero.name).map(hero => hero.name).slice(0, 3) : data.heroes;
  const quality = evaluateRallyQuality(data.mode, window.readTacticalSnapshot?.());
  preview.textContent = `${t(RALLY_SYNC_MODE_LABELS[data.mode])} · ${t("battleFormation")}: ${data.ratio.join("/")}` +
    `${names.length ? ` · ${names.join(", ")}` : ""}` +
    (draft?.draft ? `\n${t("scanVerificationNote")}` : "") +
    `\n${quality.ok ? t("rallyQualityReady") : quality.issues.join(" · ")}`;
}

function evaluateRallyQuality(mode, snapshot) {
  const issues = [];
  const joiners = [1, 2, 3, 4].map(index => ({
    name: readText("rallyJoiner" + index),
    skill: getEl("rallyJoinerSkill" + index)?.value || ""
  })).filter(item => item.name);
  if (joiners.length < 4) issues.push(t("rallyQualityNeedFourJoiners"));
  if (joiners.some(item => !item.skill || item.skill === "none")) issues.push(t("rallyQualityMissingSkill"));
  const grouped = joiners
    .map(item => item.skill)
    .filter(skill => skill && skill !== "other" && skill !== "none")
    .reduce((map, skill) => map.set(skill, (map.get(skill) || 0) + 1), new Map());
  if ([...grouped.values()].some(count => count > 2)) issues.push(t("rallyQualityConflictingSkills"));
  const fields = snapshot?.fields || {};
  const thresholds = mode === "garrison" ?
    [{ key: "InfantryDefense", value: 250 }, { key: "InfantryHealth", value: 250 }, { key: "CavalryDefense", value: 220 }] :
    [{ key: "ArcherAttack", value: 250 }, { key: "ArcherLethality", value: 250 }, { key: "CavalryAttack", value: 220 }];
  const weak = thresholds.filter(({ key, value }) =>
    !Number.isFinite(fields[key]) || Number(fields[key]) < value);
  if (weak.length) {
    const labels = weak.map(({ key }) => {
      const map = {
        InfantryDefense: "ocrStatInfantryDefense",
        InfantryHealth: "ocrStatInfantryHealth",
        CavalryDefense: "ocrStatCavalryDefense",
        ArcherAttack: "ocrStatArcherAttack",
        ArcherLethality: "ocrStatArcherLethality",
        CavalryAttack: "ocrStatCavalryAttack"
      };
      return t(map[key] || key);
    }).join(", ");
    issues.push(tf("rallyQualityWeakStats", { stats: labels }));
  }
  return { ok: issues.length === 0, issues };
}

function refreshRallySync(force = false) {
  if (!getEl("rallySyncPreview")) return;
  const mode = rallySyncMode();
  const snapshot = window.readTacticalSnapshot?.() || null;
  const signature = `${mode}|${snapshot?.savedAt || ""}|${snapshot?.demo === true}`;
  if (force || signature !== rallySyncSignature) {
    const ratio = rallySyncRatio(mode, snapshot);
    if (ratio) ["rallyRatioInfantry", "rallyRatioCavalry", "rallyRatioArchers"]
      .forEach((id, index) => { if (getEl(id)) getEl(id).value = String(ratio[index]); });
    const pool = rallySyncHeroPool(mode, snapshot);
    [1, 2, 3].forEach(index => {
      const select = getEl("rallySyncHero" + index);
      if (!select) return;
      select.replaceChildren(...pool.map(hero => {
        const option = document.createElement("option");
        option.value = hero.name;
        option.textContent = hero.name;
        return option;
      }));
      if (pool[index - 1]) select.value = pool[index - 1].name;
    });
    rallySyncSignature = signature;
  }
  updateRallySyncPreview();
  const status = getEl("rallySyncStatus");
  if (status) {
    const quality = evaluateRallyQuality(mode, snapshot);
    status.textContent = quality.ok ? t("rallyQualityReady") : quality.issues.join(" · ");
    status.classList.remove("hidden");
    status.classList.toggle("danger", !quality.ok);
  }
}

function validateRallySyncPayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !["v", "mode", "ratio", "heroes"].includes(key)) ||
      value.v !== 1 || !RALLY_SYNC_MODES.includes(value.mode) ||
      !Array.isArray(value.ratio) || value.ratio.length !== 3 ||
      !value.ratio.every(part => Number.isInteger(part) && part >= 0 && part <= 100) ||
      value.ratio.reduce((sum, part) => sum + part, 0) !== 100 ||
      !Array.isArray(value.heroes) || value.heroes.length !== 3 ||
      !value.heroes.every(name => typeof name === "string" && name.length <= 40) ||
      new Set(value.heroes).size !== 3) return null;
  const heroes = value.heroes.map(name => window.KINGSHOT_CODEX?.heroes.find(hero => hero.name === name));
  const allowedRoles = value.mode === "garrison" ? ["garrison", "leader"] : ["joiner"];
  if (heroes.some(hero => !hero || !hero.roles.some(role => allowedRoles.includes(role)))) return null;
  return { mode: value.mode, ratio: [...value.ratio], heroes: heroes.map(hero => hero.name) };
}

function encodeRallySyncCode(data) {
  const payload = validateRallySyncPayload({ v: 1, ...data });
  if (!payload) return "";
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, ...payload }));
  if (bytes.length > 1024) return "";
  let binary = "";
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return "RLY1:" + btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeRallySyncCode(input) {
  if (typeof input !== "string" || input.length > 2000) return null;
  let token = input.trim();
  try {
    if (/^https?:\/\//i.test(token)) token = new URL(token).searchParams.get("rally") || "";
  } catch (_) {
    return null;
  }
  if (!/^RLY1:[A-Za-z0-9_-]+$/.test(token)) return null;
  try {
    const encoded = token.slice(5).replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(encoded + "=".repeat((4 - encoded.length % 4) % 4));
    if (binary.length > 1024) return null;
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    return validateRallySyncPayload(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  } catch (_) {
    return null;
  }
}

async function copyRallySyncCode() {
  const data = currentRallySyncData();
  const code = data && encodeRallySyncCode(data);
  if (!code) {
    window.showToast?.(t("rallySyncInvalid"), "error");
    return;
  }
  const currentUrl = new URL(window.location.href);
  const url = new URL(currentUrl.pathname, currentUrl.origin);
  if (currentUrl.searchParams.get("preview") === "1") url.searchParams.set("preview", "1");
  const language = currentUrl.searchParams.get("lang");
  if (window.SITE_CONFIG?.languages?.includes(language)) url.searchParams.set("lang", language);
  url.searchParams.set("rally", code);
  const field = getEl("rallySyncCode");
  if (field) field.value = url.href;
  try {
    await navigator.clipboard.writeText(url.href);
    showToast(t("rallySyncCopied"));
  } catch (_) {
    showToast(t("clipboardCopyError"), "error");
  }
}

function loadRallySyncCode(input) {
  const data = decodeRallySyncCode(input);
  if (!data) {
    const status = getEl("rallySyncStatus");
    if (status) {
      status.textContent = t("rallySyncInvalid");
      status.classList.remove("hidden");
      status.classList.add("danger");
    }
    return false;
  }
  if (typeof window.setTacticalGoal === "function") window.setTacticalGoal(data.mode);
  if (getEl("wargameCombatMode")) getEl("wargameCombatMode").value = data.mode;
  ["rallyRatioInfantry", "rallyRatioCavalry", "rallyRatioArchers"]
    .forEach((id, index) => { if (getEl(id)) getEl(id).value = String(data.ratio[index]); });
  data.heroes.forEach((name, index) => {
    const select = getEl("rallySyncHero" + (index + 1));
    if (select && [...select.options].some(option => option.value === name)) select.value = name;
  });
  updateRallySyncPreview();
  const status = getEl("rallySyncStatus");
  if (status) {
    status.textContent = t("rallySyncLoaded");
    status.classList.remove("hidden", "danger");
  }
  return true;
}

function rallySyncOrderText(data) {
  return `⚔️ ${t(RALLY_SYNC_MODE_LABELS[data.mode])} · ${t("battleFormation")}: ${data.ratio.join("/")} · ${data.heroes.join(", ")}`;
}

async function copyRallySyncOrder() {
  const data = currentRallySyncData();
  if (!data) {
    showToast(t("rallySyncInvalid"), "error");
    return;
  }
  const text = rallySyncOrderText(data);
  if (Array.from(text).length > 240) {
    showToast(t("rallySyncInvalid"), "error");
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast(t("rallySyncCopied"));
  } catch (_) {
    showToast(t("clipboardCopyError"), "error");
  }
}

function speakRallySyncOrder() {
  const synthesis = window.speechSynthesis;
  const Utterance = window.SpeechSynthesisUtterance;
  const data = currentRallySyncData();
  if (!synthesis || typeof synthesis.speak !== "function" || typeof Utterance !== "function") {
    showToast(t("aiSpeechUnsupported"), "error");
    return false;
  }
  if (!data) {
    showToast(t("rallySyncInvalid"), "error");
    return false;
  }
  try {
    synthesis.cancel();
    const utterance = new Utterance(rallySyncOrderText(data));
    utterance.lang = document.documentElement.lang || "en";
    synthesis.speak(utterance);
    return true;
  } catch (_) {
    showToast(t("aiSpeechUnsupported"), "error");
    return false;
  }
}

function initializeRallySync() {
  const preview = getEl("rallySyncPreview");
  if (!preview || preview.dataset.rallySyncInitialized) return;
  preview.dataset.rallySyncInitialized = "true";
  document.querySelectorAll("#rallyRatioInfantry, #rallyRatioCavalry, #rallyRatioArchers, #rallySyncHero1, #rallySyncHero2, #rallySyncHero3")
    .forEach(control => control.addEventListener("input", updateRallySyncPreview));
  getEl("rallySyncCopyCode")?.addEventListener("click", copyRallySyncCode);
  getEl("rallySyncLoad")?.addEventListener("click", () => loadRallySyncCode(getEl("rallySyncLoadInput")?.value || ""));
  refreshRallySync(true);
  const queryCode = new URL(window.location.href).searchParams.get("rally");
  if (queryCode) {
    if (getEl("rallySyncLoadInput")) getEl("rallySyncLoadInput").value = queryCode;
    loadRallySyncCode(queryCode);
  }
}

function generateMinistrySchedule() {
  const out = getEl("ministryCopyStatus");
  const startInput = getEl("ministryStart");
  const slotsInput = getEl("ministrySlots");
  const playersInput = getEl("ministryPlayers");
  const scheduleOutput = getEl("ministryOut");
  const scheduleText = getEl("ministryScheduleText");
  if (!out || !startInput || !slotsInput || !playersInput || !scheduleOutput || !scheduleText) return;
  out.classList.add("hidden");
  const start = parseUtcInput(startInput.value);
  const slots = Number(slotsInput.value);
  const players = playersInput.value.split(",").map(name => name.trim()).filter(Boolean);
  scheduleOutput.classList.remove("hidden");
  if (!Number.isFinite(start) || !Number.isInteger(slots) || slots < 1 || slots > 48 || players.length === 0) {
    scheduleText.value = t("ministryInvalid");
    return;
  }
  const pack = typeof getCurrentLangPack === "function" ? getCurrentLangPack() : null;
  if (!pack || !Array.isArray(pack.ministryRoles)) {
    scheduleText.value = t("ministryInvalid");
    return;
  }
  const roles = pack.ministryRoles;
  if (!Array.isArray(roles) || roles.length === 0) {
    scheduleText.value = t("ministryInvalid");
    return;
  }
  const rows = [];
  for (let index = 0; index < slots; index++) {
    const slotStart = start + index * 30 * 60 * 1000;
    const slotEnd = slotStart + 30 * 60 * 1000;
    const date = new Date(slotStart).toISOString().slice(0, 10);
    const timeRange = new Date(slotStart).toISOString().slice(11, 16) + "–" + new Date(slotEnd).toISOString().slice(11, 16);
    rows.push("• **" + date + " " + timeRange + " UTC — " + roles[index % roles.length] + ":** " + players[index % players.length]);
  }
  scheduleText.value = rows.join("\n");
}

async function copyMinistrySchedule() {
  const status = getEl("ministryCopyStatus");
  const source = getEl("ministryScheduleText");
  if (!status || !source) return;
  status.classList.remove("hidden", "danger");
  try {
    await navigator.clipboard.writeText(source.value);
    status.textContent = t("ministryCopied");
  } catch (error) {
    status.textContent = t("ministryCopyFailed");
    status.classList.add("danger");
  }
}

function runBattleSim() {
  const out = getEl("simOut");
  const aCnt = Math.max(1000, readInt("simAttCnt", 150000, 0));
  const aTier = Math.max(0.1, readNumber("simAttTier", 1.5, 0.1));
  const dCnt = Math.max(1000, readInt("simDefCnt", 160000, 0));
  const dTier = Math.max(0.1, readNumber("simDefTier", 1.5, 0.1));
  const aStat = Math.max(0, readNumber("simAttStat", 0, 0));
  const dStat = Math.max(0, readNumber("simDefStat", 0, 0));
  if (!out) return;

  const aFormRaw = readText("simAttForm", "33,33,34");
  const dFormRaw = readText("simDefForm", "33,33,34");
  const aForm = aFormRaw.split(",").map(value => Number(value));
  const dForm = dFormRaw.split(",").map(value => Number(value));
  if (aForm.length !== 3 || dForm.length !== 3 || aForm.some(value => !Number.isFinite(value)) || dForm.some(value => !Number.isFinite(value))) {
    out.classList.remove("hidden");
    out.classList.add("danger");
    out.textContent = t("simFormationInvalid");
    return;
  }

  // Kontry formacji (Inf > Cav > Arc > Inf) jako SkillMod.
  const [ai, ac, aa] = aForm.map(x => x / 100);
  const [di, dc, da] = dForm.map(x => x / 100);
  const attCounterBonus = Math.max(0.75, 1 + ((ai * dc + ac * da + aa * di) - (di * ac + dc * aa + da * ai)) * 0.45);
  const defCounterBonus = Math.max(0.75, 1 + ((di * ac + dc * aa + da * ai) - (ai * dc + ac * da + aa * di)) * 0.45);

  // Referencyjny model: sqrt(Troops) * ((Attack*Lethality)/(EnemyDefense*EnemyHealth)) * SkillMod
  const attAttack = aTier * (1 + aStat / 100);
  const attLethality = 1 + aStat / 100;
  const defDefense = dTier * (1 + dStat / 100);
  const defHealth = 1 + dStat / 100;

  const defAttack = dTier * (1 + dStat / 100);
  const defLethality = 1 + dStat / 100;
  const attDefense = aTier * (1 + aStat / 100);
  const attHealth = 1 + aStat / 100;

  const denomAtt = Math.max(1e-9, defDefense * defHealth);
  const denomDef = Math.max(1e-9, attDefense * attHealth);
  const attEffective = window.DoaGameMath ?
    window.DoaGameMath.battleKills(aCnt, attAttack, attLethality, defDefense, defHealth, attCounterBonus) :
    Math.sqrt(aCnt) * ((attAttack * attLethality) / denomAtt) * attCounterBonus;
  const defEffective = window.DoaGameMath ?
    window.DoaGameMath.battleKills(dCnt, defAttack, defLethality, attDefense, attHealth, defCounterBonus * 1.05) :
    Math.sqrt(dCnt) * ((defAttack * defLethality) / denomDef) * defCounterBonus * 1.05;

  if (!Number.isFinite(attEffective) || !Number.isFinite(defEffective) || attEffective < 0 || defEffective < 0) {
    out.classList.remove("hidden");
    out.classList.add("danger");
    out.textContent = t("simFormationInvalid");
    return;
  }

  const ratio = defEffective > 0 ? attEffective / defEffective : 0;
  const winProb = Math.min(98, Math.max(2, Math.round(50 + (ratio - 1) * 110)));
  const attWin = ratio >= 1.0;

  out.classList.remove("hidden", "danger");
  out.innerHTML =
    '<div><strong>⚔️ ' + t("battleResultTitle") + ':</strong> ' + (attWin ? '<span style="color:var(--ok);font-size:15px">' + tf("battleAttackerVictory", { chance: winProb }) + '</span>' : '<span style="color:var(--err);font-size:15px">' + tf("battleDefenseHeld", { chance: 100 - winProb }) + '</span>') + '</div>' +
    '<div style="margin-top:4px">• ' + t("battleAttackPower") + ': <strong>' + Math.round(attEffective).toLocaleString() + '</strong> | ' + t("battleDefensePower") + ': <strong>' + Math.round(defEffective).toLocaleString() + '</strong></div>' +
    '<div style="font-size:12px;color:var(--info);margin-top:4px">💡 ' + t("battleTacticalHint") + ': ' + (aa > 0.5 ? t("battleTipLowInfantry") : (di >= 0.7 ? t("battleTipDefHeavy") : t("battleTipBalanced"))) + '</div>';
  window.recordCalculatorComputation?.("simOut", {
    attackerCount: aCnt,
    defenderCount: dCnt,
    attackerPower: attEffective,
    defenderPower: defEffective,
    ratio,
    attackerCounterBonus: attCounterBonus,
    defenderCounterBonus: defCounterBonus,
    attackerWinChance: winProb,
    attackerWins: Number(attWin)
  });
}

function calcMarch() {
  const cap = Math.max(0, readInt("mCap", 0, 0));
  const mode = readText("mMode", "bear");
  const queues = Math.max(1, Math.min(6, readInt("mQueues", 1, 1)));
  const custBox = getEl("customRatioBox");
  const out = getEl("marchOut");
  if (!custBox || !out) return;

  const formations = window.DoaGameMath?.FORMATIONS;
  const ratios = {
    bear: formations ? formations.bear.map(value => value / 100) : [0.10, 0.10, 0.80],
    bear_pure: [0.05, 0.05, 0.90],
    pvp: formations ? formations.pvp.map(value => value / 100) : [0.50, 0.20, 0.30],
    def: formations ? formations.garrison.map(value => value / 100) : [0.60, 0.20, 0.20],
    cj: [0.80, 0.20, 0.00]
  };

  let ri, rc, ra;
  if (mode === "custom") {
    custBox.classList.remove("hidden");
    const pi = Math.max(0, readNumber("custInf", 0, 0));
    const pc = Math.max(0, readNumber("custCav", 0, 0));
    const pa = Math.max(0, readNumber("custArc", 0, 0));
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
  out.innerHTML = html;
  window.recordCalculatorComputation?.("marchOut", {
    capacity: cap,
    queues,
    infantry: i,
    cavalry: c,
    archers: a,
    totalCapacity: cap * queues,
    totalInfantry: i * queues,
    totalCavalry: c * queues,
    totalArchers: a * queues
  });
}

