(function () {
  "use strict";

  if (window.UnifiedAdvisor) return;

  const KEYS = Object.freeze({
    player: "doa_nexus_player_state_v2",
    legacyPlayer: "doa_player_profile_v7",
    favorites: "doa_calc_favorites_v1",
    history: "doa_calc_history_v1",
    playstyle: "titan_playstyle_v1"
  });
  const LIMITS = Object.freeze({ player: 1000000, library: 200000 });
  const T11_REFERENCE = Object.freeze({ truegold: 10324, dust: 13421, gold: 3974000 });
  const DEMO_STOCK = Object.freeze({ truegold: 6000, dust: 5000 });
  const CALCULATORS = Object.freeze({
    kvkOut: { tab: "events", label: "advisorProOpenEvents" },
    tgOut: { tab: "events", label: "advisorProOpenTruegold" },
    advancedTgOut: { tab: "events", label: "advisorProOpenTruegold" },
    academyOut: { tab: "events", label: "advisorProOpenEvents" },
    bagOut: { tab: "events", label: "advisorProOpenResources" },
    shardOut: { tab: "events", label: "advisorProOpenShards" },
    petOut: { tab: "events", label: "advisorProOpenEvents" },
    vipOut: { tab: "events", label: "advisorProOpenEvents" },
    top3Out: { tab: "optimizer", label: "advisorProOpenGear" },
    widgetOut: { tab: "optimizer", label: "advisorProOpenGear" },
    govOut: { tab: "optimizer", label: "advisorProOpenGear" },
    ggOut: { tab: "optimizer", label: "advisorProOpenGear" },
    troopOut: { tab: "tactics", label: "advisorProOpenTroops" },
    healOut: { tab: "tactics", label: "advisorProOpenHealing" },
    buildOut: { tab: "optimizer", label: "advisorProOpenEvents" },
    stOut: { tab: "optimizer", label: "advisorProOpenEvents" },
    bearOut: { tab: "tactics", label: "advisorProOpenBear" },
    heroCompareOut: { tab: "tactics", label: "advisorProOpenHeroes" },
    simOut: { tab: "tactics", label: "advisorProOpenFormation" },
    raidSyncOut: { tab: "tactics", label: "advisorProOpenJoiners" },
    marchOut: { tab: "tactics", label: "advisorProOpenFormation" }
  });
  const FIELD_GROUPS = Object.freeze({
    account: ["audPower", "audFurnace", "audVip", "audTier"],
    troops: [
      "infC", "infG", "infH", "infB", "infM", "infMi", "arcH", "arcB", "arcC", "arcG", "arcM",
      "arcMi", "cavH", "cavB", "cavC", "cavG", "cavM", "cavMi", "trCount", "wTotal"
    ],
    equipment: [
      "ch_inf_1", "ch_inf_2", "ch_inf_3", "ch_inf_4", "ch_inf_5", "ch_inf_6",
      "ch_arc_1", "ch_arc_2", "ch_arc_3", "ch_arc_4", "ch_arc_5", "ch_arc_6",
      "ch_cav_1", "ch_cav_2", "ch_cav_3", "ch_cav_4", "ch_cav_5", "ch_cav_6",
      "chiefGearSlot1", "chiefGearSlot2", "chiefGearSlot3", "chiefGearSlot4", "chiefGearSlot5",
      "chiefGearSlot6", "budHam", "budMit", "widOwned", "cGuides", "cDesigns", "cSecrets",
      "ggSatin", "ggThreads", "ggVision"
    ],
    eventStock: [
      "tgOwned", "ttgOwned", "tgDustOwned", "sp1m", "sp5m", "sp1h", "sp3h", "sp8h", "sp24h", "shOwned",
      "petFood", "petMarks", "petMedals", "vipOwned", "kSpeed", "kTg", "kTtg", "kDust", "kMythic",
      "kEpic", "kEssence", "kHammer", "kMithril", "kWidget", "kCharmPts", "kGearPts"
    ],
    healing: ["wTotal", "hSpeed", "hHelps"]
  });
  const REQUIRED_TRANSLATION_KEYS = Object.freeze([
    "unifiedAdvisorT11Shortfall",
    "unifiedAdvisorT11NoKnownShortfall",
    "unifiedAdvisorEvidenceUnavailable",
    "unifiedAdvisorT11Demo",
    "unifiedAdvisorStateNoData",
    "unifiedAdvisorStateDemo",
    "unifiedAdvisorStateReal",
    "unifiedAdvisorVerdictTitle",
    "unifiedAdvisorBottleneck",
    "unifiedAdvisorNoBottleneck",
    "unifiedAdvisorNeedHistory",
    "unifiedAdvisorStepReview",
    "unifiedAdvisorStepInventory",
    "unifiedAdvisorStepEvent",
    "unifiedAdvisorBestAction",
    "unifiedAdvisorReviewAction",
    "unifiedAdvisorWidgetGap",
    "unifiedAdvisorSatinGap",
    "unifiedAdvisorThreadsGap",
    "unifiedAdvisorVisionGap",
    "unifiedAdvisorHammerGap",
    "unifiedAdvisorShareLabel",
    "unifiedAdvisorPngLabel",
    "unifiedAdvisorToolsSummary",
    "unifiedAdvisorRunDemo",
    "unifiedContextTitle",
    "unifiedContextMode",
    "unifiedContextAuto",
    "unifiedContextField",
    "unifiedContextBear",
    "unifiedContextObservation",
    "unifiedContextDelta",
    "unifiedContextDeltaUnchanged",
    "unifiedContextDeltaMissing",
    "unifiedPriorityField",
    "unifiedPriorityRally",
    "unifiedPriorityGarrison",
    "unifiedPriorityBear"
  ]);
  const HISTORY_RECORD_SCHEMA = Object.freeze({
    id: "allowlisted calculator output id",
    result: "optional formatted display text; never parsed for numbers",
    time: "finite epoch milliseconds",
    demo: "boolean",
    inputs: "bounded object snapshot captured with the calculation",
    outputs: "bounded object of raw finite numeric outputs"
  });
  const liveFieldIds = new Set(Object.values(FIELD_GROUPS).flat());
  let demoVisible = false;
  let refreshTimer = 0;
  let observer = null;
  let langObserver = null;
  let initialized = false;
  let lastBriefing = "";
  let currentPlaystyle = "f2p";
  const PLAYSTYLES = new Set(["f2p", "low", "leader", "garrison"]);
  const MODES = Object.freeze({
    field: { label: "unifiedContextField", priority: "unifiedPriorityField", calculator: "simOut" },
    rally: { label: "rallyLeaderLabel", priority: "unifiedPriorityRally", calculator: "raidSyncOut" },
    garrison: { label: "calcPresetGarrison", priority: "unifiedPriorityGarrison", calculator: "marchOut" },
    bear: { label: "unifiedContextBear", priority: "unifiedPriorityBear", calculator: "bearOut" }
  });
  const COMBAT_STATS = ["Attack", "Defense", "Health", "Lethality"];
  const PREFERRED_STATS = Object.freeze({
    field: COMBAT_STATS,
    rally: ["Attack", "Lethality", "Defense", "Health"],
    bear: ["Attack", "Lethality", "Defense", "Health"],
    garrison: ["Defense", "Health", "Attack", "Lethality"]
  });
  const TROOPS = ["Infantry", "Cavalry", "Archer"];
  let modeOverride = "auto";
  let activeCalculator = "";
  let comparison = null;

  function resolveMode(calculator, marchMode) {
    if (calculator === "bearOut") return "bear";
    if (calculator === "raidSyncOut") return "rally";
    if (calculator === "marchOut") {
      if (["bear", "bear_pure"].includes(marchMode)) return "bear";
      if (marchMode === "def") return "garrison";
    }
    return "field";
  }

  function compareCombatStats(fields, mode = "field") {
    if (!plainObject(fields)) return null;
    let best = null;
    for (const stat of PREFERRED_STATS[mode] || PREFERRED_STATS.field) {
      const values = TROOPS.map(troop => ({ key: `${troop}${stat}`, value: fields[`${troop}${stat}`] }))
        .filter(item => typeof item.value === "number" && Number.isFinite(item.value) &&
          item.value >= 0 && item.value <= 1e12);
      if (values.length < 2) continue;
      values.sort((a, b) => a.value - b.value);
      const spread = values[values.length - 1].value - values[0].value;
      if (spread > 0 && (!best || spread > best.spread)) {
        best = { lower: values[0], higher: values[values.length - 1], spread };
      }
    }
    return best;
  }

  function snapshotDelta(before, current) {
    const valid = value => plainObject(value) && value.version === 1 && value.verified === true &&
      value.demo === false && value.draft !== true && plainObject(value.fields) &&
      Array.isArray(value.heroes) && value.heroes.length <= 30;
    if (!valid(before) || !valid(current)) return null;
    const changes = [];
    let compared = 0;
    for (const stat of COMBAT_STATS) for (const troop of TROOPS) {
      const key = `${troop}${stat}`;
      const from = before.fields[key];
      const to = current.fields[key];
      if ([from, to].every(value => typeof value === "number" && Number.isFinite(value) &&
          value >= 0 && value <= 1e12)) {
        compared++;
        if (from !== to) changes.push({ key, from, to });
      }
    }
    const heroChanges = [];
    for (const hero of current.heroes) {
      if (!plainObject(hero) || typeof hero.name !== "string" || !hero.name.trim() || hero.name.length > 40) continue;
      const previous = before.heroes.find(item => plainObject(item) && typeof item.name === "string" &&
        item.name.trim().toLocaleLowerCase() === hero.name.trim().toLocaleLowerCase());
      if (!previous) continue;
      for (const [field, pattern] of [["stars", /^[1-5]$/], ["gear", /^\d{1,3}$/], ["weapon", /^(?:[0-9]|10)$/]]) {
        if (typeof previous[field] !== "string" || typeof hero[field] !== "string" ||
            !pattern.test(previous[field]) || !pattern.test(hero[field])) continue;
        compared++;
        if (previous[field] !== hero[field]) {
          heroChanges.push({ name: hero.name.trim(), field, from: previous[field], to: hero[field] });
        }
      }
    }
    return { changes, heroChanges, compared };
  }

  function describeDelta(delta) {
    if (!delta.compared) return { state: "missing" };
    const count = delta.changes.length + delta.heroChanges.length;
    if (!count) return { state: "unchanged" };
    return { state: "changed", count, change: delta.changes[0] || delta.heroChanges[0],
      hero: !delta.changes.length };
  }

  function formatCombatPair(from, to, lang) {
    const format = value => value.toLocaleString(lang || undefined, { maximumFractionDigits: 20 });
    const formatted = [format(from), format(to)];
    return from !== to && formatted[0] === formatted[1] ? [String(from), String(to)] : formatted;
  }

  function compareSnapshot(before, current) {
    comparison = snapshotDelta(before, current);
    renderAll();
    return comparison !== null;
  }

  function appendContext(parent, demo) {
    const mode = modeOverride === "auto" ?
      resolveMode(activeCalculator, document.getElementById("mMode")?.value) : modeOverride;
    const section = document.createElement("section");
    section.className = "context-advisor";
    const heading = document.createElement("h3");
    heading.textContent = translate("unifiedContextTitle");
    section.append(heading);
    parent.append(section);
    const control = document.createElement("label");
    control.textContent = translate("unifiedContextMode");
    const select = document.createElement("select");
    select.dataset.unifiedContext = "true";
    for (const [value, key] of [["auto", "unifiedContextAuto"],
      ...Object.entries(MODES).map(([id, config]) => [id, config.label])]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = translate(key);
      select.append(option);
    }
    select.value = modeOverride;
    control.append(select);
    const priority = document.createElement("p");
    priority.dataset.unifiedPriority = mode;
    priority.textContent = `${translate(MODES[mode].label)}: ${translate(MODES[mode].priority)}`;
    section.append(control, priority);
    const link = calculatorLink(MODES[mode].calculator);
    if (link) section.append(link);
    if (demo) return;
    const tactical = window.readTacticalSnapshot?.();
    const draft = window.getTacticalPreview?.()?.draft;
    const observation = !draft && tactical?.version === 1 && tactical.verified === true &&
      tactical.demo === false ? compareCombatStats(tactical.fields, mode) : null;
    if (observation) {
      const note = document.createElement("p");
      note.dataset.unifiedObservation = "true";
      const [lowerValue, higherValue] = formatCombatPair(
        observation.lower.value, observation.higher.value, document.documentElement.lang);
      note.textContent = fill("unifiedContextObservation", {
        lower: translate(`ocrStat${observation.lower.key}`),
        lowerValue,
        higher: translate(`ocrStat${observation.higher.key}`),
        higherValue
      });
      section.append(note);
    }
    const counterPlan = window.getLatestEnemyReportContext?.()?.plan;
    if (counterPlan) {
      const counter = document.createElement("p");
      const troopMap = {
        infantry: "gearInfantry",
        cavalry: "gearCavalry",
        archer: "gearArchers"
      };
      counter.textContent = `${translate("tacticalCounterTitle")}: ${translate(troopMap[counterPlan.dominantTroop] || counterPlan.dominantTroop)} ${counterPlan.dominantRatio.toFixed(1)}% · ${translate("battleFormation")}: ${counterPlan.formation.join("/")}`;
      section.append(counter);
    }
    if (comparison) {
      const summary = document.createElement("p");
      summary.dataset.unifiedDelta = "true";
      const delta = describeDelta(comparison);
      if (delta.state === "changed") {
        const change = delta.change;
        const item = delta.hero ? `${change.name} · ${translate(`accountProgressHero${change.field[0].toUpperCase()}${change.field.slice(1)}`)}` :
          translate(`ocrStat${change.key}`);
        const values = delta.hero ? [change.from, change.to] :
          formatCombatPair(change.from, change.to, document.documentElement.lang).map(value => `${value}%`);
        summary.textContent = fill("unifiedContextDelta", {
          count: delta.count.toLocaleString(document.documentElement.lang || undefined),
          item, from: values[0], to: values[1]
        });
      } else {
        summary.textContent = translate(delta.state === "missing" ? "unifiedContextDeltaMissing" : "unifiedContextDeltaUnchanged");
      }
      section.append(summary);
    }
  }

  function handleContext(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (event.type === "change" && target.matches("[data-unified-context]")) {
      modeOverride = target.value === "auto" || Object.hasOwn(MODES, target.value) ? target.value : "auto";
      renderAll();
      return;
    }
    if (target.closest("#unifiedBriefing, #unifiedMiniBriefing")) return;
    const card = target.closest(".calculator-card, .card");
    if (!card) return;
    const id = Object.keys(CALCULATORS).find(key => card.querySelector(`#${key}`));
    if (id && id !== activeCalculator) {
      activeCalculator = id;
      scheduleRefresh();
    }
  }

  function readPlaystyle() {
    const stored = storageRead(KEYS.playstyle, 30);
    if (PLAYSTYLES.has(stored.value)) currentPlaystyle = stored.value;
    else if (stored.present) currentPlaystyle = "f2p";
    return currentPlaystyle;
  }

  function setPlaystyle(value) {
    currentPlaystyle = PLAYSTYLES.has(value) ? value : "f2p";
    try { window.localStorage.setItem(KEYS.playstyle, currentPlaystyle); } catch (_) {}
    renderAll();
    window.updateWargamePlan?.();
  }

  function appendPlaystyle(parent) {
    const role = readPlaystyle();
    const paragraph = document.createElement("p");
    const advice = {
      f2p: "wargameGemsF2p",
      low: "wargameGemsLow",
      leader: "wargameGemsLeader",
      garrison: "advisorFormation"
    };
    paragraph.textContent = translate(advice[role]);
    parent.append(paragraph);
    const action = calculatorLink(role === "garrison" ? "marchOut" :
      role === "leader" ? "raidSyncOut" : "bagOut");
    if (action) parent.append(action);
  }

  function renderTools() {
    const role = readPlaystyle();
    document.querySelectorAll("[data-playstyle]").forEach(select => { select.value = role; });
    const select = document.getElementById("titanScenarioCalculator");
    const results = document.getElementById("titanScenarioResults");
    if (select && results) {
      const selected = select.value;
      const options = Object.keys(CALCULATORS).map(id => {
        const option = document.createElement("option");
        option.value = id;
        option.textContent = document.getElementById(id)?.closest(".calculator-card")
          ?.querySelector("h2")?.textContent.trim() || translate(CALCULATORS[id].label);
        return option;
      });
      const signature = JSON.stringify(options.map(option => [option.value, option.textContent]));
      if (select.dataset.optionsSignature !== signature) {
        select.replaceChildren(...options);
        if (Object.hasOwn(CALCULATORS, selected)) select.value = selected;
        select.dataset.optionsSignature = signature;
      }
      const scenarios = window.readCalculatorScenarios?.(select.value) || {};
      const resultSignature = JSON.stringify([select.value, document.documentElement.lang, scenarios]);
      if (results.dataset.resultSignature !== resultSignature) {
        results.replaceChildren();
        for (const slot of ["A", "B"]) {
          const scenario = scenarios[slot];
          if (!scenario) continue;
          const item = document.createElement("p");
          item.textContent = `${slot}${scenario.demo ? ` · ${translate("calcDemoBadge")}` : ""}: ${scenario.result}`;
          const inputs = document.createElement("details");
          const summary = document.createElement("summary");
          summary.textContent = translate("calcScenarioInputs");
          const values = document.createElement("p");
          values.textContent = scenario.inputs.map(input => `${input.label}: ${input.value}`).join(" · ");
          inputs.append(summary, values);
          results.append(item, inputs);
        }
        if (!results.childNodes.length) results.textContent = translate("calcScenarioUnavailable");
        results.dataset.resultSignature = resultSignature;
      }
    }
    const tacticalResult = document.getElementById("titanTacticsResult");
    if (tacticalResult) {
      const defensive = document.getElementById("titanOpponent")?.value === "rally" || role === "garrison";
      tacticalResult.textContent = translate(defensive ? "marchModeDefense" : "marchModePvp");
    }
  }

  function handleToolsChange(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.matches("[data-playstyle]")) setPlaystyle(target.value);
    else if (target.matches("#titanScenarioCalculator, #titanOpponent")) renderTools();
  }

  function handleToolsClick(event) {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest("#titanScenarioOpen")) {
      const id = document.getElementById("titanScenarioCalculator")?.value;
      if (Object.hasOwn(CALCULATORS, id)) {
        navigateToCalculator(id);
        const section = document.querySelector(`[data-calc-scenario-for="${id}"]`);
        section?.scrollIntoView({ block: "center" });
      }
    } else if (event.target.closest("#titanApplyFormation")) {
      const select = document.getElementById("mMode");
      if (!select) return;
      const defensive = document.getElementById("titanOpponent")?.value === "rally" || readPlaystyle() === "garrison";
      select.value = defensive ? "def" : "pvp";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      navigateToCalculator("marchOut");
    }
  }

  function translate(key, fallbackKey) {
    const get = typeof window.t === "function" ? window.t : value => value;
    const value = get(key);
    if (value && value !== key) return value;
    if (fallbackKey) return get(fallbackKey);
    return key;
  }

  function fill(key, values, fallbackKey) {
    return Object.entries(values || {}).reduce(
      (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
      translate(key, fallbackKey)
    );
  }

  function storageRead(key, maxLength) {
    try {
      const raw = window.localStorage.getItem(key);
      if (typeof raw !== "string" || raw.length > maxLength) {
        return { present: raw !== null, value: null, malformed: raw !== null };
      }
      return { present: raw !== null, value: raw, malformed: false };
    } catch (_) {
      return { present: false, value: null, unavailable: true };
    }
  }

  function plainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function savedFieldValue(fields, id) {
    if (!plainObject(fields) || !Object.hasOwn(fields, id)) return null;
    const field = fields[id];
    const value = plainObject(field) && Object.hasOwn(field, "value") ? field.value : field;
    if (typeof value === "string") return value.trim() ? value.trim() : null;
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "boolean") return value;
    return null;
  }

  function parseResource(value) {
    if (value === null || typeof value === "boolean") return null;
    const parsed = typeof value === "number" ? value :
      (typeof window.parseCompactNumber === "function" ? window.parseCompactNumber(value) : Number(value));
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }

  function assessT11(truegold, dust) {
    const truegoldShort = Math.max(0, T11_REFERENCE.truegold - truegold);
    const dustShort = Math.max(0, T11_REFERENCE.dust - dust);
    const gaps = [
      { id: "truegold", have: truegold, need: T11_REFERENCE.truegold, missing: truegoldShort },
      { id: "dust", have: dust, need: T11_REFERENCE.dust, missing: dustShort }
    ];
    const binding = gaps.filter(item => item.missing > 0)
      .sort((a, b) => (a.have / a.need) - (b.have / b.need))[0] || null;
    return { gaps, binding, noKnownShortfall: binding === null };
  }

  function readPlayer() {
    const current = storageRead(KEYS.player, LIMITS.player);
    if (!current.present) {
      const legacy = storageRead(KEYS.legacyPlayer, LIMITS.player);
      return {
        status: current.unavailable || legacy.unavailable ? "unavailable" :
          legacy.present ? "legacy" : "absent",
        mode: "empty",
        categories: {},
        validFields: 0,
        t11: null
      };
    }
    if (current.malformed) return { status: "malformed", mode: "empty", categories: {}, validFields: 0, t11: null };
    try {
      const state = JSON.parse(current.value);
      if (!plainObject(state)) throw new Error("invalid player state");
      if (!plainObject(state.fields)) {
        return {
          status: "legacy",
          mode: typeof state.profileMode === "string" ? state.profileMode : "empty",
          categories: {},
          validFields: 0,
          t11: null
        };
      }
      const mode = ["empty", "demo", "user"].includes(state.profileMode) ? state.profileMode : "unknown";
      if (mode === "demo") {
        return { status: "demo", mode, categories: {}, validFields: 0, t11: null };
      }
      if (mode !== "user") {
        return { status: "empty", mode, categories: {}, validFields: 0, t11: null };
      }
      const categories = {};
      for (const [category, ids] of Object.entries(FIELD_GROUPS)) {
        categories[category] = ids.filter(id => savedFieldValue(state.fields, id) !== null).length;
      }
      const validFields = [...liveFieldIds].filter(id => savedFieldValue(state.fields, id) !== null).length;
      const tg = parseResource(savedFieldValue(state.fields, "tgOwned"));
      const dust = parseResource(savedFieldValue(state.fields, "tgDustOwned"));
      return {
        status: validFields ? "user" : "empty",
        mode,
        categories,
        validFields,
        t11: tg !== null && dust !== null ? assessT11(tg, dust) : null
      };
    } catch (_) {
      return { status: "malformed", mode: "empty", categories: {}, validFields: 0, t11: null };
    }
  }

  function readFavorites() {
    const stored = storageRead(KEYS.favorites, LIMITS.library);
    if (!stored.value) return [];
    try {
      const value = JSON.parse(stored.value);
      return Array.isArray(value) ? [...new Set(value.filter(id =>
        typeof id === "string" && Object.hasOwn(CALCULATORS, id)
      ))] : [];
    } catch (_) {
      return [];
    }
  }

  function readHistory() {
    const stored = storageRead(KEYS.history, LIMITS.library);
    if (!stored.value) return { entries: [], malformed: stored.malformed, unavailable: stored.unavailable };
    try {
      const parsed = JSON.parse(stored.value);
      const items = Array.isArray(parsed) ? parsed :
        (plainObject(parsed) && Array.isArray(parsed.entries) ? parsed.entries : null);
      if (!items) return { entries: [], malformed: true, unavailable: false };
      const entries = items.slice(0, 10).flatMap(item => {
        if (!plainObject(item) || typeof item.id !== "string" ||
            !Object.hasOwn(CALCULATORS, item.id) || typeof item.demo !== "boolean") return [];
        const rawTime = item.time ?? item.timestamp ?? item.createdAt;
        const time = typeof rawTime === "number" ? rawTime : Date.parse(rawTime);
        if (!Number.isFinite(time) || time < 0 || time > 8640000000000000) return [];
        const inputEntries = plainObject(item.inputs) ? Object.entries(item.inputs) : [];
        const outputEntries = plainObject(item.outputs) ? Object.entries(item.outputs) : [];
        const validInputs = inputEntries.length > 0 && inputEntries.length <= 50 &&
          inputEntries.every(([id, value]) =>
            /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(id) && typeof value === "string" && value.length <= 200
          );
        const validOutputs = outputEntries.length > 0 && outputEntries.length <= 50 &&
          outputEntries.every(([name, value]) =>
            /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(name) && typeof value === "number" && Number.isFinite(value)
          );
        const structured = validInputs && validOutputs;
        const demo = item.demo;
        const entry = {
          id: item.id,
          time,
          demo,
          structured
        };
        if (structured) {
          entry.inputs = Object.fromEntries(inputEntries);
          entry.outputs = Object.fromEntries(outputEntries);
        }
        return [entry];
      });
      return { entries, malformed: false, unavailable: false };
    } catch (_) {
      return { entries: [], malformed: true, unavailable: false };
    }
  }

  function getSnapshot() {
    const player = readPlayer();
    const history = readHistory();
    return {
      player,
      favorites: readFavorites(),
      history: history.entries,
      historyMalformed: history.malformed,
      historyUnavailable: history.unavailable,
      liveHistory: history.entries.filter(item => !item.demo).sort((a, b) => b.time - a.time),
      demoHistoryCount: history.entries.filter(item => item.demo).length
    };
  }

  function calculatorLink(id, linkText, options = {}) {
    const config = CALCULATORS[id];
    if (!config) return null;
    const link = document.createElement("a");
    link.href = `#${id}`;
    link.textContent = linkText || translate(config.label, "calcDetailsLabel");
    link.dataset.unifiedCalculator = id;
    link.addEventListener("click", event => {
      event.preventDefault();
      navigateToCalculator(id, config);
    });
    link.className = options.className || "btn-sm";
    return link;
  }

  function navigateToCalculator(id, config = CALCULATORS[id]) {
    const target = document.getElementById(id);
    if (!target || !config) return false;
    activeCalculator = id;
    scheduleRefresh();
    if (typeof window.openTab === "function") window.openTab(config.tab);
    const eventPanel = target.closest(".evsub");
    if (eventPanel && eventPanel.classList.contains("hidden") &&
        typeof window.openEventSub === "function") {
      const trigger = document.querySelector(`#tab-events .subtab[onclick*="${eventPanel.id}"]`);
      window.openEventSub(eventPanel.id, trigger);
    }
    const optimizerPanel = target.closest(".subsec");
    if (optimizerPanel && optimizerPanel.classList.contains("hidden") &&
        typeof window.openSubTab === "function") {
      const trigger = document.querySelector(`#tab-optimizer .subtab[onclick*="${optimizerPanel.id}"]`);
      window.openSubTab(optimizerPanel.id, trigger);
    }
    const card = target.closest(".card, .calculator-card") || target;
    card.scrollIntoView?.({ block: "center", behavior: "smooth" });
    return true;
  }

  function playerStatus(player) {
    if (player.status === "user") return translate("profileModeUser");
    if (player.status === "demo") return translate("calcDemoNotice");
    if (["absent", "empty", "legacy"].includes(player.status)) {
      return translate("profileAuditNeedsData");
    }
    return translate("unifiedAdvisorEvidenceUnavailable", "profileAuditNeedsData");
  }

  function makeActivity(parent, snapshot) {
    const history = snapshot.liveHistory;
    if (history.length) {
      const latest = history[0];
      const heading = document.createElement("h3");
      heading.textContent = translate("calcHistoryTitle");
      const link = calculatorLink(latest.id);
      const time = document.createElement("time");
      time.dateTime = new Date(latest.time).toISOString();
      time.textContent = new Date(latest.time).toLocaleString(document.documentElement.lang || undefined);
      parent.append(heading);
      if (link) parent.append(link);
      parent.append(time);
    }
  }

  function makeFavorites(parent, snapshot) {
    if (!snapshot.favorites.length) return;
    const heading = document.createElement("h3");
    heading.textContent = translate("calcFavoritesTitle");
    parent.append(heading);
    const list = document.createElement("ul");
    snapshot.favorites.forEach(id => {
      const item = document.createElement("li");
      const title = document.getElementById(id)?.closest(".calculator-card")?.querySelector("h2")?.textContent.trim();
      const link = calculatorLink(id, title || translate(CALCULATORS[id].label, "calcDetailsLabel"));
      if (link) item.append(link);
      list.append(item);
    });
    parent.append(list);
  }

  function appendStep(list, description, calculatorId) {
    const item = document.createElement("li");
    const text = document.createElement("p");
    text.textContent = description;
    const link = calculatorLink(calculatorId);
    item.append(text);
    if (link) item.append(link);
    list.append(item);
  }

  function recordedBottleneck(snapshot) {
    const supportedGaps = {
      widgetOut: [{ missing: "missing", needed: "needed", label: "unifiedAdvisorWidgetGap" }],
      ggOut: [
        { missing: "missingS", needed: "reqS", label: "unifiedAdvisorSatinGap" },
        { missing: "missingT", needed: "reqT", label: "unifiedAdvisorThreadsGap" },
        { missing: "missingV", needed: "reqV", label: "unifiedAdvisorVisionGap" }
      ],
      top3Out: [{ missing: "nextMasteryMissing", needed: "nextMasteryCost", label: "unifiedAdvisorHammerGap" }]
    };
    for (const entry of snapshot.liveHistory) {
      const gaps = supportedGaps[entry.id];
      if (!entry.structured || !gaps) continue;
      const candidates = gaps.flatMap(gap => {
        const missing = entry.outputs[gap.missing];
        const needed = entry.outputs[gap.needed];
        if (!Number.isFinite(missing) || !Number.isFinite(needed) || needed <= 0 ||
            missing <= 0 || missing > needed) return [];
        return [{ ...gap, missing, needed, ratio: missing / needed }];
      });
      if (candidates.length) {
        const binding = candidates.sort((a, b) => b.ratio - a.ratio)[0];
        return { id: entry.id, ...binding, source: "history" };
      }
    }
    const profileGap = snapshot.player.status === "user" ? snapshot.player.t11?.binding : null;
    if (profileGap) {
      return {
        id: "tgOut",
        missing: profileGap.missing,
        needed: profileGap.need,
        label: profileGap.id === "truegold" ? "pointsTg" : "academyDust",
        source: "profile"
      };
    }
    return null;
  }

  function appendEvidencePlan(parent, snapshot, bottleneck) {
    const historyAction = snapshot.liveHistory.find(entry => entry.structured)?.id;
    const actionId = bottleneck?.id || historyAction;
    const heading = document.createElement("h3");
    const list = document.createElement("ol");
    if (bottleneck) {
      heading.textContent = translate("calcNextStepLabel");
      appendStep(list, translate("unifiedAdvisorStepReview"), actionId);
      appendStep(list, translate("unifiedAdvisorStepInventory"), "bagOut");
      appendStep(list, translate("unifiedAdvisorStepEvent"), "kvkOut");
      const best = calculatorLink(actionId, translate("unifiedAdvisorBestAction"), { className: "btn" });
      if (best) {
        best.dataset.unifiedBestAction = "true";
        parent.append(best);
      }
    } else if (historyAction) {
      heading.textContent = translate("calcNextStepLabel");
      appendStep(list, translate("unifiedAdvisorReviewAction"), historyAction);
      appendStep(list, translate("unifiedAdvisorStepInventory"), "bagOut");
      appendStep(list, translate("unifiedAdvisorStepEvent"), "kvkOut");
    } else {
      return;
    }
    parent.append(heading, list);
  }

  function appendVerdict(root, snapshot, options = {}) {
    const verdict = document.createElement("section");
    verdict.className = "unified-advisor-verdict";
    verdict.dataset.advisorMode = options.demo ? "demo" :
      snapshot && (snapshot.player.status === "user" || snapshot.liveHistory.length) ? "real" : "empty";
    const badge = document.createElement("span");
    badge.className = `badge ${options.demo ? "info" : snapshot && verdict.dataset.advisorMode === "real" ? "ok" : "warning"}`;
    badge.textContent = translate(options.demo ? "unifiedAdvisorStateDemo" :
      verdict.dataset.advisorMode === "real" ? "unifiedAdvisorStateReal" : "unifiedAdvisorStateNoData");
    const heading = document.createElement("h3");
    heading.textContent = translate("unifiedAdvisorVerdictTitle");
    verdict.append(badge, heading);
    if (options.demo) {
      const diagnosis = document.createElement("p");
      diagnosis.textContent = translate("calcDemoNotice");
      verdict.append(diagnosis);
      root.append(verdict);
      return;
    }
    if (!snapshot || verdict.dataset.advisorMode === "empty") {
      const diagnosis = document.createElement("p");
      diagnosis.textContent = translate("unifiedAdvisorNeedHistory");
      verdict.append(diagnosis);
      root.append(verdict);
      return;
    }
    const bottleneck = recordedBottleneck(snapshot);
    const diagnosis = document.createElement("p");
    if (bottleneck) {
      diagnosis.textContent = fill("unifiedAdvisorBottleneck", {
        resource: translate(bottleneck.label),
        missing: bottleneck.missing.toLocaleString(document.documentElement.lang || undefined),
        needed: bottleneck.needed.toLocaleString(document.documentElement.lang || undefined)
      }, "unifiedAdvisorEvidenceUnavailable");
    } else if (snapshot.liveHistory.some(entry => entry.structured)) {
      diagnosis.textContent = translate("unifiedAdvisorNoBottleneck");
    } else {
      diagnosis.textContent = translate("unifiedAdvisorNeedHistory");
    }
    verdict.append(diagnosis);
    root.append(verdict);
    appendEvidencePlan(root, snapshot, bottleneck);
  }

  function t11Diagnosis(player) {
    if (player.status !== "user" || !player.t11) {
      return translate("unifiedAdvisorEvidenceUnavailable", "profileAuditNeedsData");
    }
    if (player.t11.noKnownShortfall) {
      return fill("unifiedAdvisorT11NoKnownShortfall", {
        goldNeed: T11_REFERENCE.gold.toLocaleString(document.documentElement.lang || undefined)
      }, "calcNextStepHint");
    }
    const gap = player.t11.binding;
    return fill("unifiedAdvisorT11Shortfall", {
      resource: translate(gap.id === "truegold" ? "pointsTg" : "academyDust"),
      have: gap.have.toLocaleString(document.documentElement.lang || undefined),
      need: gap.need.toLocaleString(document.documentElement.lang || undefined),
      missing: gap.missing.toLocaleString(document.documentElement.lang || undefined),
      goldNeed: T11_REFERENCE.gold.toLocaleString(document.documentElement.lang || undefined)
    }, "unifiedAdvisorEvidenceUnavailable");
  }

  function appendDemoPlan(parent, assessment) {
    const demoText = fill("unifiedAdvisorT11Demo", {
      truegoldHave: DEMO_STOCK.truegold.toLocaleString(document.documentElement.lang || undefined),
      truegoldNeed: T11_REFERENCE.truegold.toLocaleString(document.documentElement.lang || undefined),
      truegoldMissing: assessment.gaps[0].missing.toLocaleString(document.documentElement.lang || undefined),
      dustHave: DEMO_STOCK.dust.toLocaleString(document.documentElement.lang || undefined),
      dustNeed: T11_REFERENCE.dust.toLocaleString(document.documentElement.lang || undefined),
      dustMissing: assessment.gaps[1].missing.toLocaleString(document.documentElement.lang || undefined),
      goldNeed: T11_REFERENCE.gold.toLocaleString(document.documentElement.lang || undefined)
    }, "calcDemoNotice");
    const heading = document.createElement("h3");
    heading.textContent = translate("calcNextStepLabel");
    const list = document.createElement("ol");
    appendStep(list, demoText, "tgOut");
    appendStep(list, translate("calcNextStepHint"), "academyOut");
    appendStep(list, translate("advisorKvkReference"), "kvkOut");
    parent.append(heading, list);
  }

  function makeDemoBriefing(target) {
    const section = document.createElement("section");
    const title = document.createElement("h2");
    title.textContent = translate("calcDemoBadge", "calcShowDemo");
    const notice = document.createElement("p");
    notice.textContent = translate("calcDemoNotice");
    section.append(title, notice);
    appendDemoPlan(section, assessT11(DEMO_STOCK.truegold, DEMO_STOCK.dust));
    siteLink(section);
    target.replaceChildren(section);
    return section.innerText || section.textContent || "";
  }

  function siteLink(parent) {
    const siteConfig = window.SITE_CONFIG || {};
    let siteUrl = siteConfig.productionUrl || siteConfig.appBaseUrl || window.location?.origin;
    try {
      const parsed = new URL(siteUrl, window.location.href);
      if (!["https:", "http:"].includes(parsed.protocol)) return;
      siteUrl = parsed.href;
      const link = document.createElement("a");
      link.href = siteUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = siteUrl;
      link.className = "btn-sm";
      link.setAttribute("aria-label", translate("advisorProTitle"));
      parent.append(link);
    } catch (_) {
      return;
    }
  }

  function buildBriefing(options = {}) {
    const snapshot = getSnapshot();
    const demo = options.demo === true || demoVisible || snapshot.player.status === "demo";
    if (demo) {
      const root = document.createElement("section");
      const title = document.createElement("h2");
      title.textContent = translate("wargameTitle");
      const notice = document.createElement("p");
      notice.textContent = translate("calcDemoNotice");
      root.append(title, notice);
      appendContext(root, true);
      appendPlaystyle(root);
      appendVerdict(root, snapshot, { demo: true });
      appendDemoPlan(root, assessT11(DEMO_STOCK.truegold, DEMO_STOCK.dust));
      siteLink(root);
      return { root, snapshot, demo: true };
    }
    const root = document.createElement("section");
    const heading = document.createElement("h2");
    heading.textContent = translate("wargameTitle");
    root.append(heading);
    appendContext(root, false);
    appendPlaystyle(root);
    appendVerdict(root, snapshot);
    const status = document.createElement("p");
    status.textContent = playerStatus(snapshot.player);
    root.append(status);
    if (!options.mini) {
      makeActivity(root, snapshot);
      makeFavorites(root, snapshot);
    }
    siteLink(root);
    return { root, snapshot };
  }

  function renderBriefing(target = document.getElementById("unifiedBriefing")) {
    if (!target) return "";
    const { root } = buildBriefing();
    target.replaceChildren(...Array.from(root.childNodes));
    lastBriefing = target.innerText || target.textContent || "";
    return lastBriefing;
  }

  function renderMiniBriefing(target = document.getElementById("unifiedMiniBriefing")) {
    if (!target) return "";
    const { root } = buildBriefing({ demo: demoVisible, mini: true });
    target.replaceChildren(...Array.from(root.childNodes));
    return target.innerText || target.textContent || "";
  }

  function renderDemo(target = document.getElementById("unifiedDemo")) {
    if (!target) return "";
    if (/^(BUTTON|INPUT|A)$/.test(target.tagName)) {
      target.textContent = translate(demoVisible ? "calcClearResult" : "unifiedAdvisorRunDemo");
      return target.textContent;
    }
    return makeDemoBriefing(target);
  }

  function renderEnterData(target = document.getElementById("unifiedEnterData")) {
    if (!target) return "";
    const label = translate("manualProfileAction");
    if ("textContent" in target) target.textContent = label;
    return label;
  }

  function renderShare(target = document.getElementById("unifiedShare")) {
    if (!target) return "";
    const label = translate("unifiedAdvisorShareLabel");
    if ("textContent" in target) target.textContent = label;
    return label;
  }

  function shareText() {
    const { root, snapshot, demo } = buildBriefing({ demo: demoVisible });
    const tacticalLines = window.TacticalAdvisor?.getTacticalReportLines() || [];
    if (demo) return [
      window.SITE_CONFIG?.brand || "TITAN NEXUS",
      root.innerText || root.textContent || "",
      ...tacticalLines
    ].filter(Boolean).join("\n");
    const parts = [window.SITE_CONFIG?.brand || "TITAN NEXUS", translate("wargameTitle"),
      translate(snapshot.player.status === "user" || snapshot.liveHistory.length ?
        "unifiedAdvisorStateReal" : "unifiedAdvisorStateNoData")];
    ["[data-unified-priority]", "[data-unified-observation]", "[data-unified-delta]"].forEach(selector => {
      const text = root.querySelector(selector)?.textContent;
      if (text) parts.push(text);
    });
    const bottleneck = recordedBottleneck(snapshot);
    if (bottleneck) {
      parts.push(fill("unifiedAdvisorBottleneck", {
        resource: translate(bottleneck.label),
        missing: bottleneck.missing.toLocaleString(document.documentElement.lang || undefined),
        needed: bottleneck.needed.toLocaleString(document.documentElement.lang || undefined)
      }, "unifiedAdvisorEvidenceUnavailable"));
      parts.push(
        `1. ${translate("unifiedAdvisorStepReview")}`,
        `2. ${translate("unifiedAdvisorStepInventory")}`,
        `3. ${translate("unifiedAdvisorStepEvent")}`
      );
    } else {
      parts.push(translate(snapshot.liveHistory.some(entry => entry.structured) ?
        "unifiedAdvisorNoBottleneck" : "unifiedAdvisorNeedHistory"));
    }
    if (snapshot.player.status === "user" && snapshot.player.t11) parts.push(t11Diagnosis(snapshot.player));
    parts.push(...tacticalLines);
    if (snapshot.liveHistory.length) {
      const latest = snapshot.liveHistory[0];
      parts.push(`${translate("calcHistoryTitle")}: ${translate(CALCULATORS[latest.id].label, "calcDetailsLabel")}`);
    }
    const site = window.SITE_CONFIG?.productionUrl;
    if (site) parts.push(`${translate("advisorProTitle")}: ${site}`);
    return parts.join("\n");
  }

  async function copyShare() {
    const text = shareText();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        const toast = translate("calcCopied");
        if (typeof window.showToast === "function") window.showToast(toast);
        return true;
      }
      if (navigator.share) {
        await navigator.share({ text });
        return true;
      }
    } catch (_) {
      // Clipboard/share can be unavailable or cancelled; keep the live briefing intact.
    }
    if (typeof window.showToast === "function") {
      window.showToast(translate("calcCopyFailed"), "error");
    }
    return false;
  }

  function downloadPng() {
    try {
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 630;
      const context = canvas.getContext("2d");
      if (!context) return false;
      context.scale(scale, scale);
      context.fillStyle = "#090d16";
      context.fillRect(0, 0, 600, 315);
      context.fillStyle = "#f59e0b";
      context.fillRect(24, 24, 552, 2);
      context.fillStyle = "#f59e0b";
      context.font = "bold 18px system-ui, sans-serif";
      context.fillText(window.SITE_CONFIG?.brand || "TITAN NEXUS", 28, 54, 540);
      context.fillStyle = "#e5e7eb";
      context.font = "12px system-ui, sans-serif";
      const lines = shareText().split(/\r?\n/).slice(1, 8);
      lines.forEach((line, index) => {
        const value = line.length > 92 ? `${line.slice(0, 89)}…` : line;
        context.fillText(value, 28, 86 + index * 26, 540);
      });
      context.fillStyle = "#38bdf8";
      context.font = "11px system-ui, sans-serif";
      const site = window.SITE_CONFIG?.productionUrl;
      if (site) context.fillText(site, 28, 288, 540);
      const link = document.createElement("a");
      link.download = "titan-nexus-ai-tactical-briefing.png";
      link.href = canvas.toDataURL("image/png");
      link.click();
      return true;
    } catch (_) {
      return false;
    }
  }

  function openDataEntry() {
    if (typeof window.openTab === "function") window.openTab("audit");
    if (typeof window.openManualProfile === "function") {
      window.openManualProfile();
      return true;
    }
    const button = document.getElementById("manualProfileShortcut");
    if (button) {
      button.click();
      return true;
    }
    document.dispatchEvent(new CustomEvent("unified-advisor:enter-data"));
    return false;
  }

  function renderAll() {
    renderTools();
    renderBriefing();
    renderMiniBriefing();
    const demo = document.getElementById("unifiedDemo");
    if (demo) renderDemo(demo);
    renderEnterData();
    renderShare();
  }

  function scheduleRefresh() {
    window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(renderAll, 450);
  }

  function handleClick(event) {
    const trigger = event.target instanceof Element ?
      event.target.closest("#unifiedDemo, #unifiedEnterData, #unifiedShare, #unifiedMiniShare, #unifiedPng, #unifiedMiniPng") : null;
    if (!trigger) return;
    if (trigger.id === "unifiedDemo") {
      if (!/^(BUTTON|INPUT|A)$/.test(trigger.tagName)) return;
      event.preventDefault();
      demoVisible = !demoVisible;
      renderDemo(trigger);
      renderAll();
    } else if (trigger.id === "unifiedEnterData") {
      event.preventDefault();
      demoVisible = false;
      openDataEntry();
      renderAll();
    } else if (trigger.id === "unifiedShare" || trigger.id === "unifiedMiniShare") {
      event.preventDefault();
      void copyShare();
    } else if (trigger.id === "unifiedPng" || trigger.id === "unifiedMiniPng") {
      event.preventDefault();
      if (!downloadPng() && typeof window.showToast === "function") {
        window.showToast(translate("calcCopyFailed"), "error");
      }
    }
  }

  function handleStorage(event) {
    if (event.key === KEYS.playstyle && !PLAYSTYLES.has(event.newValue)) currentPlaystyle = "f2p";
    if (!event.key || Object.values(KEYS).includes(event.key)) scheduleRefresh();
  }

  function handleLibraryChange(event) {
    if (!event.detail?.key || [KEYS.history, KEYS.favorites].includes(event.detail.key)) scheduleRefresh();
  }

  function handleLanguageChange() {
    renderAll();
    const demo = document.getElementById("unifiedDemo");
    if (demo && /^(BUTTON|INPUT|A)$/.test(demo.tagName)) renderDemo(demo);
  }

  function init() {
    if (initialized || typeof document === "undefined") return api;
    initialized = true;
    document.addEventListener("click", handleClick);
    document.addEventListener("click", handleToolsClick);
    document.addEventListener("change", handleToolsChange);
    document.addEventListener("change", handleContext);
    document.addEventListener("focusin", handleContext);
    document.addEventListener("click", handleContext);
    document.addEventListener("input", scheduleRefresh, true);
    document.addEventListener("change", scheduleRefresh, true);
    document.addEventListener("click", scheduleRefresh, true);
    document.addEventListener("unified-advisor:refresh", renderAll);
    window.addEventListener("storage", handleStorage);
    window.addEventListener("doa:calculator-library-change", handleLibraryChange);
    document.addEventListener("doa:calculator-library-change", handleLibraryChange);
    window.addEventListener("languagechange", handleLanguageChange);
    langObserver = new MutationObserver(records => {
      if (records.some(record => record.attributeName === "lang")) handleLanguageChange();
    });
    langObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    observer = new MutationObserver(records => {
      const selectors = "#unifiedBriefing, #unifiedMiniBriefing, #unifiedDemo, #unifiedEnterData, #unifiedShare, #unifiedMiniShare, #unifiedPng, #unifiedMiniPng";
      const hasMount = records.some(record => Array.from(record.addedNodes).some(node =>
        node.nodeType === Node.ELEMENT_NODE && (node.matches(selectors) || node.querySelector(selectors))
      ));
      if (hasMount) renderAll();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    renderAll();
    const demo = document.getElementById("unifiedDemo");
    if (demo && /^(BUTTON|INPUT|A)$/.test(demo.tagName)) renderDemo(demo);
    return api;
  }

  function destroy() {
    if (!initialized) return;
    document.removeEventListener("click", handleClick);
    document.removeEventListener("click", handleToolsClick);
    document.removeEventListener("change", handleToolsChange);
    document.removeEventListener("change", handleContext);
    document.removeEventListener("focusin", handleContext);
    document.removeEventListener("click", handleContext);
    document.removeEventListener("input", scheduleRefresh, true);
    document.removeEventListener("change", scheduleRefresh, true);
    document.removeEventListener("click", scheduleRefresh, true);
    document.removeEventListener("unified-advisor:refresh", renderAll);
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener("doa:calculator-library-change", handleLibraryChange);
    document.removeEventListener("doa:calculator-library-change", handleLibraryChange);
    window.removeEventListener("languagechange", handleLanguageChange);
    observer?.disconnect();
    langObserver?.disconnect();
    window.clearTimeout(refreshTimer);
    initialized = false;
  }

  const api = Object.freeze({
    init,
    destroy,
    refresh: renderAll,
    getSnapshot,
    compareSnapshot,
    resolveMode,
    compareCombatStats,
    snapshotDelta,
    describeDelta,
    formatCombatPair,
    buildBriefing,
    renderBriefing,
    renderMiniBriefing,
    renderDemo,
    renderEnterData,
    shareText,
    copyShare,
    openDataEntry,
    resetPlaystyle: () => { currentPlaystyle = "f2p"; renderAll(); },
    navigateToCalculator,
    renderShare,
    get requiredTranslationKeys() { return [...REQUIRED_TRANSLATION_KEYS]; },
    get historyRecordSchema() { return { ...HISTORY_RECORD_SCHEMA }; },
    getRecordedBottleneck: () => recordedBottleneck(getSnapshot()),
    downloadPng,
    get calculatorIds() { return Object.keys(CALCULATORS); },
    get demoVisible() { return demoVisible; },
    get lastBriefing() { return lastBriefing; }
  });

  window.UnifiedAdvisor = api;
  window.renderUnifiedBriefing = renderBriefing;
  window.renderUnifiedMiniBriefing = renderMiniBriefing;
  window.renderUnifiedDemo = renderDemo;
  window.renderUnifiedEnterData = renderEnterData;
  window.renderUnifiedShare = renderShare;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
