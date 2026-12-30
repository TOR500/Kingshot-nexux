(function () {
  "use strict";

  const FAVORITES = "doa_calc_favorites_v1";
  const HISTORY = "doa_calc_history_v1";
  const LIMIT = 10;
  const ids = new Set([
    "kvkOut", "tgOut", "advancedTgOut", "academyOut", "bagOut", "shardOut", "petOut", "vipOut",
    "top3Out", "widgetOut", "govOut", "ggOut", "troopOut", "healOut", "buildOut", "stOut",
    "bearOut", "heroCompareOut", "simOut", "raidSyncOut", "marchOut"
  ]);
  const timers = new WeakMap();
  let generation = 0;
  const formations = [
    ["bear", "calcPresetBear", [50, 20, 30]],
    ["rally", "calcPresetRally", [60, 20, 20]],
    ["garrison", "calcPresetGarrison", [50, 30, 20]],
    ["f2p", "calcPresetF2p", [50, 20, 30]]
  ];

  function read(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw || raw.length > 20000) return [];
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
      typeof item.demo === "boolean").slice(0, LIMIT);
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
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

  function observeUserCalculation(event) {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const card = event.target.closest(".calculator-card");
    const output = card?.querySelector(".res[id]");
    if (!output || !ids.has(output.id)) return;
    const target = event.target.closest("button, input, select, textarea");
    if (!target || target.closest(".res")) return;
    const action = target.getAttribute("onclick") || "";
    const fieldAction = target.getAttribute(event.type === "change" ? "onchange" : "oninput") || "";
    const demo = target.dataset.calcAction === "demo";
    const preset = Boolean(target.dataset.formationPreset) && output.id === "marchOut";
    if (event.type === "click" ? !demo && !preset && !/\b(?:calc|run|compare)\w*\s*\(/i.test(action) :
      !/\b(?:calc|run|compare)\w*\s*\(/i.test(fieldAction)) return;
    const before = resultText(output);
    const currentGeneration = generation;
    clearTimeout(timers.get(card));
    timers.set(card, setTimeout(() => {
      if (currentGeneration !== generation) return;
      const result = resultText(output);
      if (!result || (!demo && event.type !== "click" && result === before)) return;
      const next = [{ id: output.id, result, time: Date.now(), demo: output.dataset.calcDemo === "true" }, ...history()].slice(0, LIMIT);
      if (write(HISTORY, next)) render();
    }, 0));
  }

  window.refreshCalculatorLibrary = render;
  window.clearCalculatorLibrary = () => {
    generation++;
    try {
      localStorage.removeItem(FAVORITES);
      localStorage.removeItem(HISTORY);
    } catch (_) {}
    render();
  };
  ["click", "input", "change"].forEach(type => document.addEventListener(type, observeUserCalculation, true));
  new MutationObserver(install).observe(document.documentElement, { childList: true, subtree: true });
  install();
})();
