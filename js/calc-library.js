(function () {
  "use strict";

  const FAVORITES = "doa_calc_favorites_v1";
  const HISTORY = "doa_calc_history_v1";
  const LIMIT = 10;
  const CHANGE_EVENT = "doa:calculator-library-change";
  const ids = new Set([
    "kvkOut", "tgOut", "advancedTgOut", "academyOut", "bagOut", "shardOut", "petOut", "vipOut",
    "top3Out", "widgetOut", "govOut", "ggOut", "troopOut", "healOut", "buildOut", "stOut",
    "bearOut", "heroCompareOut", "simOut", "raidSyncOut", "marchOut"
  ]);
  const timers = new WeakMap();
  const wrappedConfigs = new WeakSet();
  let activeCalculation = null;
  let generation = 0;
  const formations = [
    ["bear", "calcPresetBear", [50, 20, 30]],
    ["rally", "calcPresetRally", [60, 20, 20]],
    ["garrison", "calcPresetGarrison", [50, 30, 20]],
    ["f2p", "calcPresetF2p", [50, 20, 30]]
  ];
  const structuredInputs = {
    top3Out: () => ["heroOptGoal", "budHam", "budMit",
      ...["inf", "arc", "cav"].flatMap(type => ["C", "G", "H", "B", "M"].map(part => type + part))],
    widgetOut: () => ["widCur", "widTar", "widOwned"],
    govOut: () => ["cGuides", "cDesigns", "cSecrets",
      ...["inf", "arc", "cav"].flatMap(type => Array.from({ length: 6 }, (_, index) => `ch_${type}_${index + 1}`)),
      ...Array.from({ length: 6 }, (_, index) => `chiefGearSlot${index + 1}`),
      ...(["chiefGearSlot1", "chiefGearSlot2", "chiefGearSlot3", "chiefGearSlot4", "chiefGearSlot5", "chiefGearSlot6"]
        .some(id => document.getElementById(id)?.value) ? ["ggSatin", "ggThreads", "ggVision"] : [])],
    ggOut: () => ["ggCur", "ggTar", "ggPieces", "ggSatin", "ggThreads", "ggVision"],
    troopOut: () => ["trMode", "trTier", "trCount", "trSpeed", "trBuff",
      ...(document.getElementById("trMode")?.value === "promo" ? ["trFromTier"] : []),
      ...(window.DoaGameMath ? ["sp1m", "sp5m", "sp1h", "sp3h", "sp8h", "sp24h"] : [])],
    healOut: () => ["wTotal", "wBatch", "hSpeed", "hHelps", "healAutoWindow", "kvkDead", "triageGems"],
    buildOut: () => ["bH", "sB", "bHelps", "aS"],
    stOut: () => ["stCap", "stBw", "stSi"],
    // Listy pól pomijają nazwy, rostery, listy graczy i inne dane tekstowe.
    bearOut: () => ["bearGen", "bearRole"],
    heroCompareOut: () => ["A", "B"].flatMap(side =>
      ["Gen", "Class", "Attack", "Lethality", "Damage"].map(field => "hero" + side + field)),
    simOut: () => ["simAttCnt", "simAttTier", "simAttStat", "simAttForm",
      "simDefCnt", "simDefTier", "simDefStat", "simDefForm"],
    raidSyncOut: () => [],
    marchOut: () => ["mCap", "mMode", "mQueues",
      ...(document.getElementById("mMode")?.value === "custom" ? ["custInf", "custCav", "custArc"] : [])]
  };
  // Widoczny wynik może zawierać nazwy, więc historia zapisuje tylko bezpieczne podsumowanie.
  const summaryOnly = new Set(["bearOut", "heroCompareOut", "raidSyncOut"]);

  function read(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw || raw.length > 100000) return [];
      const value = JSON.parse(raw);
      return Array.isArray(value) ? value : [];
    } catch (_) {
      return [];
    }
  }

  function favorites() {
    return [...new Set(read(FAVORITES).filter(id => typeof id === "string" && ids.has(id)))];
  }

  function history() {
    return read(HISTORY).filter(item => item && ids.has(item.id) &&
      typeof item.result === "string" && item.result.length > 0 && item.result.length <= 400 &&
      typeof item.time === "number" && Number.isFinite(item.time) && item.time >= 0 && item.time <= 8640000000000000 &&
      typeof item.demo === "boolean").slice(0, LIMIT).map(item => {
        const entry = { id: item.id, result: item.result, time: item.time, demo: item.demo };
        for (const [field, validator] of [
          ["inputs", value => typeof value === "string" && value.length <= 64 && /^[\w.,+\-]+$/.test(value)],
          ["outputs", value => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e15]
        ]) {
          const data = item[field];
          if (!data || typeof data !== "object" || Array.isArray(data)) continue;
          const pairs = Object.entries(data);
          if (pairs.length <= 128 && pairs.every(([key, value]) => /^[a-zA-Z][\w-]{0,63}$/.test(key) && validator(value))) {
            entry[field] = Object.fromEntries(pairs);
          }
        }
        return entry;
      });
  }

  function notify(key, action) {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { key, action } }));
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      notify(key, "set");
      return true;
    } catch (_) {
      showToast(t("stateSaveError"), "error");
      return false;
    }
  }

  function cardFor(id) {
    return document.getElementById(id)?.closest(".calculator-card");
  }

  function titleFor(id) {
    return cardFor(id)?.querySelector("h2")?.textContent.trim() || id;
  }

  function navigate(id) {
    const card = cardFor(id);
    if (card) quickSearchNavigate(card);
  }

  function render() {
    const list = document.getElementById("calculatorFavorites");
    const recent = document.getElementById("calculatorHistory");
    if (!list || !recent) return;
    const pinned = favorites();
    list.replaceChildren();
    pinned.forEach(id => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn-sm";
      button.dataset.favoriteLink = id;
      button.textContent = titleFor(id);
      button.addEventListener("click", () => navigate(id));
      list.append(button);
    });
    document.querySelectorAll("[data-favorite-toggle]").forEach(button => {
      const selected = pinned.includes(button.dataset.favoriteToggle);
      button.textContent = selected ? "★" : "☆";
      button.setAttribute("aria-pressed", String(selected));
      button.setAttribute("aria-label", `${t("calcFavoriteToggle")}: ${titleFor(button.dataset.favoriteToggle)}`);
    });
    list.hidden = !pinned.length;
    document.getElementById("calculatorFavoritesSection").hidden = !pinned.length;
    recent.replaceChildren();
    history().forEach(item => {
      const entry = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn-sm";
      button.dataset.historyLink = item.id;
      button.textContent = titleFor(item.id);
      button.addEventListener("click", () => navigate(item.id));
      const result = document.createElement("span");
      result.textContent = `${item.demo ? `${t("profileModeDemo")} · ` : ""}${item.result}`;
      const time = document.createElement("time");
      time.dateTime = new Date(item.time).toISOString();
      time.textContent = new Date(item.time).toLocaleString(document.documentElement.lang);
      entry.append(button, result, time);
      recent.append(entry);
    });
    document.getElementById("calculatorHistoryEmpty").hidden = recent.childElementCount > 0;
  }

  function install() {
    Object.values(window.CALC_CONFIGS || {}).forEach(config => {
      if (!config || typeof config.compute !== "function" || wrappedConfigs.has(config)) return;
      const compute = config.compute;
      config.compute = function (...args) {
        const result = compute.apply(this, args);
        if (activeCalculation?.output === config.outputId) {
          activeCalculation.computed = result && typeof result === "object" ? { ...result } : result;
          activeCalculation.config = config;
        }
        return result;
      };
      wrappedConfigs.add(config);
    });
    let changed = false;
    document.querySelectorAll(".calculator-card").forEach(card => {
      const id = card.querySelector(".res[id]")?.id;
      const actions = card.querySelector(":scope > .calc-quick-actions");
      if (!ids.has(id) || !actions || actions.querySelector("[data-favorite-toggle]")) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn-sm calc-favorite";
      button.dataset.favoriteToggle = id;
      button.addEventListener("click", () => {
        const pinned = favorites();
        const next = pinned.includes(id) ? pinned.filter(value => value !== id) : [...pinned, id];
        if (write(FAVORITES, next)) render();
      });
      actions.append(button);
      changed = true;
    });
    ["mMode", "simAttForm", "simDefForm"].forEach(id => {
      const select = document.getElementById(id);
      if (!select || select.dataset.formationPresetsReady) return;
      select.dataset.formationPresetsReady = "true";
      if (id !== "mMode" && ![...select.options].some(option => option.value === "50,30,20")) {
        select.add(new Option("50 / 30 / 20", "50,30,20"));
      }
      const group = document.createElement("div");
      group.className = "formation-presets";
      const guide = document.createElement("p");
      guide.dataset.i18n = "calcPresetGuide";
      guide.textContent = t("calcPresetGuide");
      group.append(guide);
      formations.forEach(([key, label, ratios]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn-sm";
        button.dataset.formationPreset = key;
        const name = document.createElement("span");
        name.dataset.i18n = label;
        name.textContent = t(label);
        button.append(name, document.createTextNode(` ${ratios.join("/")}`));
        button.addEventListener("click", () => {
          if (id === "mMode") {
            ["custInf", "custCav", "custArc"].forEach((inputId, index) => {
              const input = document.getElementById(inputId);
              input.value = String(ratios[index]);
              input.dispatchEvent(new Event("input", { bubbles: true }));
            });
            select.value = "custom";
          } else {
            select.value = ratios.join(",");
          }
          select.dispatchEvent(new Event("change", { bubbles: true }));
        });
        group.append(button);
      });
      select.parentElement.append(group);
    });
    if (changed) render();
  }

  function resultText(output) {
    if (output.classList.contains("hidden") || output.classList.contains("danger")) return "";
    const clone = output.cloneNode(true);
    clone.querySelectorAll(".calc-next-step, .calc-demo-notice, .tactical-icon").forEach(node => node.remove());
    const text = clone.textContent.replace(/\s+/g, " ").trim();
    return /\b(?:NaN|Infinity|undefined)\b|∞/.test(text) ? "" : text.slice(0, 400);
  }

  function rawInputs(card, output) {
    const values = {};
    const demoBag = output.id === "bagOut" && output.dataset.calcDemo === "true";
    const controls = structuredInputs[output.id] ?
      structuredInputs[output.id]().map(id => document.getElementById(id)) :
      card.querySelectorAll(demoBag ? "[data-calc-demo-panel] [data-calc-demo-field]" : "input, select, textarea");
    for (const control of controls) {
      if (!control) return null;
      if (output.contains(control) || control.disabled || control.closest("[data-calc-demo-panel]") && !demoBag) continue;
      const value = control.value;
      if (!value) {
        if (control.validity?.badInput) return null;
        continue;
      }
      if (control.tagName === "SELECT") {
        if (!control.selectedOptions.length || !/^[\w.,+\-]{1,64}$/.test(value)) return null;
      } else if (control.type === "number" || control.hasAttribute("data-quick-increment") || control.hasAttribute("data-compact-number")) {
        if (value.length > 64 || !/^[\d.,+\-]+(?:[kKmMbB])?$/.test(value)) return null;
        const number = window.parseCompactNumber ? window.parseCompactNumber(value) : Number(value);
        if (!Number.isFinite(number) || Math.abs(number) > 1e12 || !control.validity.valid ||
            (control.min !== "" && number < Number(control.min)) || (control.max !== "" && number > Number(control.max))) return null;
      } else {
        if (value.trim() && resultText(output).includes(value.trim())) return null;
        continue;
      }
      const key = control.id || (demoBag ? `demo-${control.dataset.calcDemoField}` : "");
      if (!key || !/^[a-zA-Z][\w-]{0,63}$/.test(key)) return null;
      values[key] = value;
      if (Object.keys(values).length > 128) return null;
    }
    return values;
  }

  function numericOutputs(calculation) {
    const result = calculation.computed;
    if (!result || typeof result !== "object" || result.error) return null;
    const inputs = calculation.config?.inputs || {};
    const values = Object.entries(result).filter(([key, value]) =>
      !Object.hasOwn(inputs, key) && /^[a-zA-Z][\w-]{0,63}$/.test(key) &&
      !(key === "timeGain" && !result.timeKnown) && !(key === "powerGain" && !result.powerKnown) &&
      typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e15);
    return values.length && values.length <= 128 ? Object.fromEntries(values) : null;
  }

  window.recordCalculatorComputation = (id, result, summary) => {
    if (!activeCalculation || activeCalculation.output !== id || !structuredInputs[id]) return;
    const output = document.getElementById(id);
    const card = output?.closest(".calculator-card");
    if (!card) return;
    activeCalculation.computed = { ...result };
    activeCalculation.computedInputs = rawInputs(card, output);
    activeCalculation.summary = typeof summary === "string" ? summary.slice(0, 400) : "";
  };

  function observeUserCalculation(event) {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const card = event.target.closest(".calculator-card");
    const output = card?.querySelector(".res[id]");
    if (!output || !ids.has(output.id)) return;
    const pending = timers.get(card);
    if (pending) {
      clearTimeout(pending.timer);
      pending.observer.disconnect();
      if (activeCalculation === pending) activeCalculation = null;
    }
    const target = event.target.closest("button, input, select, textarea");
    if (!target || target.closest(".res")) return;
    const action = target.getAttribute("onclick") || "";
    const fieldAction = target.getAttribute(event.type === "change" ? "onchange" : "oninput") || "";
    const demo = target.dataset.calcAction === "demo";
    const preset = Boolean(target.dataset.formationPreset) && output.id === "marchOut";
    if (event.type === "click" ? !demo && !preset && !/\b(?:calc|run|compare)\w*\s*\(/i.test(action) :
      !/\b(?:calc|run|compare)\w*\s*\(/i.test(fieldAction)) return;
    const currentGeneration = generation;
    const calculation = { output: output.id, computed: null, config: null, failed: false, records: [] };
    activeCalculation = calculation;
    const observer = new MutationObserver(records => calculation.records.push(...records));
    observer.observe(output, { childList: true, characterData: true, subtree: true });
    calculation.observer = observer;
    calculation.finish = () => {
      calculation.inputs = rawInputs(card, output);
      calculation.result = resultText(output);
      calculation.demo = output.dataset.calcDemo === "true";
    };
    calculation.timer = setTimeout(() => {
      if (activeCalculation === calculation) activeCalculation = null;
      const records = calculation.records.concat(observer.takeRecords());
      observer.disconnect();
      if (currentGeneration !== generation) return;
      const result = resultText(output);
      const changed = records.some(record => {
        if (record.target.nodeType === Node.ELEMENT_NODE && record.target.closest(".calc-next-step, .calc-demo-notice, .tactical-icon")) return false;
        return record.type === "characterData" || [...record.addedNodes, ...record.removedNodes].some(node =>
          node.nodeType !== Node.ELEMENT_NODE || !node.matches(".calc-next-step, .calc-demo-notice, .tactical-icon"));
      });
      const inputs = rawInputs(card, output);
      if (!changed || calculation.failed || calculation.computed?.error || !result || !inputs ||
          (structuredInputs[output.id] && (!calculation.computed || !calculation.computedInputs ||
            JSON.stringify(inputs) !== JSON.stringify(calculation.computedInputs))) ||
          !calculation.inputs || JSON.stringify(inputs) !== JSON.stringify(calculation.inputs) ||
          result !== calculation.result || (output.dataset.calcDemo === "true") !== calculation.demo) return;
      const safeResult = summaryOnly.has(output.id) ? calculation.summary : result;
      if (!safeResult) return;
      const entry = { id: output.id, result: safeResult, time: Date.now(), demo: output.dataset.calcDemo === "true", inputs };
      const outputs = numericOutputs(calculation);
      if (outputs) entry.outputs = outputs;
      const previous = history();
      const last = previous[0];
      // Wpisywanie nazwy nie może zapełniać historii identycznymi wynikami.
      if (summaryOnly.has(output.id) && last &&
          JSON.stringify([last.id, last.demo, last.result, last.inputs, last.outputs]) ===
          JSON.stringify([entry.id, entry.demo, entry.result, entry.inputs, entry.outputs])) previous.shift();
      const next = [entry, ...previous].slice(0, LIMIT);
      if (write(HISTORY, next)) render();
    }, 0);
    timers.set(card, calculation);
  }

  ["click", "input", "change"].forEach(type => document.addEventListener(type, event => {
    if (event.isTrusted && activeCalculation) {
      activeCalculation.finish();
      activeCalculation = null;
    }
  }));
  window.addEventListener("error", () => {
    if (activeCalculation) activeCalculation.failed = true;
  });

  window.refreshCalculatorLibrary = render;
  window.clearCalculatorLibrary = () => {
    generation++;
    try {
      for (const key of [FAVORITES, HISTORY]) {
        localStorage.removeItem(key);
        notify(key, "remove");
      }
    } catch (_) {}
    render();
  };
  ["click", "input", "change"].forEach(type => document.addEventListener(type, observeUserCalculation, true));
  new MutationObserver(install).observe(document.documentElement, { childList: true, subtree: true });
  install();
})();
