(function () {
  const CALCULATOR_OUTPUT_IDS = new Set([
    "kvkOut", "tgOut", "advancedTgOut", "academyOut", "bagOut", "shardOut", "petOut", "vipOut",
    "top3Out", "widgetOut", "govOut", "ggOut", "troopOut", "healOut", "buildOut", "stOut",
    "bearOut", "heroCompareOut", "simOut", "raidSyncOut", "marchOut"
  ]);
  const INPUT_SELECTOR = "input:not([type='hidden']), select, textarea";
  const CALCULATOR_HELP_KEYS = Object.freeze({
    kvkOut: "pointsModeHint", tgOut: "truegoldCalcHint", advancedTgOut: "advancedTruegoldHelp",
    academyOut: "academyCalcHelp", bagOut: "calcBagDescription", shardOut: "shardCalcHint",
    petOut: "petCalcHint", vipOut: "vipCalcHint", top3Out: "optHeroGearHint",
    widgetOut: "calcWidgetDescription", govOut: "calcCharmDescription", ggOut: "calcGearDescription",
    troopOut: "troopTrainingHint", healOut: "calcHealingDescription", buildOut: "buildResearchHint",
    stOut: "storehouseDescription", bearOut: "bearSimHint", heroCompareOut: "heroCompareHint",
    simOut: "battleHint", raidSyncOut: "raidSyncHint", marchOut: "marchCompositionHint"
  });

  function controlUnit(control, card) {
    const grid = control.closest(".grid2, .grid3, .grid4, .grid6");
    if (grid && grid.closest(".card") === card) {
      return [...grid.children].find(child => child.contains(control)) || control;
    }
    return control.closest("label") || control.parentElement || control;
  }

  function addAdvancedCalculatorFields(card) {
    const controls = [...card.querySelectorAll(INPUT_SELECTOR)].filter(control => {
      const hiddenGroup = control.closest(".hidden");
      return !control.closest("details") && (!hiddenGroup || !card.contains(hiddenGroup)) &&
        !control.closest(".res") && !control.disabled;
    });
    const units = [...new Set(controls.map(control => controlUnit(control, card)))];
    let visibleFields = 0;
    let details;
    const advancedGrids = new Map();

    units.forEach(unit => {
      const fields = controls.filter(control => unit.contains(control)).length;
      if (visibleFields + fields <= 3) {
        visibleFields += fields;
        return;
      }

      const grid = unit.parentElement;
      if (!grid) return;
      if (!details) {
        details = document.createElement("details");
        details.className = "ux-advanced";
        details.dataset.calculatorAdvanced = "";
        const summary = document.createElement("summary");
        summary.dataset.i18n = "uxAdvancedSummary";
        summary.textContent = t("uxAdvancedSummary");
        details.appendChild(summary);
        card.insertBefore(details, card.querySelector(".btn, .res[id]"));
      }
      let fieldsGrid = advancedGrids.get(grid);
      if (!fieldsGrid) {
        fieldsGrid = document.createElement("div");
        fieldsGrid.className = [...grid.classList].filter(name => /^grid[2346]$/.test(name)).join(" ") || "grid2";
        details.appendChild(fieldsGrid);
        advancedGrids.set(grid, fieldsGrid);
      }
      fieldsGrid.appendChild(unit);
    });
  }

  function setCalculatorExampleValue(control) {
    if (control.matches("select")) {
      const option = [...control.options].find(item => item.defaultSelected && item.value !== "") ||
        [...control.options].find(item => item.value !== "");
      if (option) control.value = option.value;
      return;
    }
    if (control.type === "checkbox" || control.type === "radio" || control.readOnly) return;
    if (control.type === "datetime-local") {
      const target = new Date(Date.now() + 30 * 60 * 1000);
      target.setSeconds(0, 0);
      control.value = new Date(target.getTime() - target.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      return;
    }
    const numeric = control.type === "number" || control.hasAttribute("min") ||
      control.hasAttribute("data-quick-increment") || control.hasAttribute("data-compact-number");
    control.value = control.defaultValue || (numeric ? String(control.min || 0) : t("calcExampleValue"));
  }

  function showCalculatorResultContext(output) {
    output.classList.add("calc-result-tile");
    ensureCalculatorHelp(output);
    if (!output.textContent.trim() || output.classList.contains("hidden")) return;
    if (output.dataset.calcDemo === "true" && !output.querySelector(":scope > .calc-demo-notice")) {
      const notice = document.createElement("p");
      notice.className = "calc-demo-notice";
      notice.dataset.i18n = "calcDemoBadge";
      notice.textContent = t("calcDemoBadge");
      output.prepend(notice);
    }

    function ensureCalculatorHelp(output) {
      const key = CALCULATOR_HELP_KEYS[output.id];
      const card = output.closest(".card");
      if (!key || !card || card.querySelector(":scope > .calc-result-help")) return;
      const help = document.createElement("details");
      help.className = "calc-result-help";
      const summary = document.createElement("summary");
      summary.dataset.i18nAriaLabel = "calcFormulaHelp";
      summary.setAttribute("aria-label", t("calcFormulaHelp"));
      summary.textContent = "?";
      const description = document.createElement("p");
      description.dataset.i18n = key;
      description.textContent = t(key);
      help.append(summary, description);
      const copyRow = card.querySelector(".calc-copy-row");
      (copyRow || output).insertAdjacentElement("afterend", help);
    }
    if (!output.querySelector(":scope > .calc-next-step")) {
      const nextStep = document.createElement("p");
      nextStep.className = "calc-next-step";
      nextStep.innerHTML = `<strong>${escapeHtml(t("calcNextStepLabel"))}:</strong> <span data-i18n="calcNextStepHint">${escapeHtml(t("calcNextStepHint"))}</span>`;
      output.appendChild(nextStep);
    }
  }

  function fillCalculatorExample(card, output) {
    if (output.id === "bagOut") {
      showBagDemo();
      card.dataset.calcDemoActive = "true";
      output.dataset.calcDemo = "true";
      showCalculatorResultContext(output);
      return;
    }
    window.__calcDemoFilling = true;
    try {
      card.querySelectorAll(INPUT_SELECTOR).forEach(control => {
        if (output.contains(control)) return;
        setCalculatorExampleValue(control);
        control.dispatchEvent(new Event("input", { bubbles: true }));
        control.dispatchEvent(new Event("change", { bubbles: true }));
      });
      const calculateButton = [...card.querySelectorAll("button[onclick]")].find(button =>
        /\b(?:calc|run|compare)\w*\s*\(/i.test(button.getAttribute("onclick") || "")
      );
      calculateButton?.click();
      card.dataset.calcDemoActive = "true";
      output.dataset.calcDemo = "true";
      output.classList.remove("hidden");
      showCalculatorResultContext(output);
    } finally {
      window.__calcDemoFilling = false;
    }
  }

  const tutorialTimers = new WeakMap();
  const tutorialStepKeys = ["scanGuideBody", "calcTutorialPasteInstructions", "calcTutorialReadOrder"];

  function renderTutorialIllustration(target, step) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 300 112");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-hidden", "true");
    const rect = (x, y, width, height, className, radius = 6) => {
      const shape = document.createElementNS(ns, "rect");
      shape.setAttribute("x", x);
      shape.setAttribute("y", y);
      shape.setAttribute("width", width);
      shape.setAttribute("height", height);
      shape.setAttribute("rx", radius);
      shape.setAttribute("class", className);
      svg.appendChild(shape);
    };
    const text = (x, y, value, className) => {
      const label = document.createElementNS(ns, "text");
      label.setAttribute("x", x);
      label.setAttribute("y", y);
      label.setAttribute("class", className);
      label.textContent = value;
      svg.appendChild(label);
    };

    rect(58, 7, 184, 98, "tutorial-frame", 12);
    rect(69, 18, 162, 76, "tutorial-screen", 6);
    if (step === 0) {
      rect(79, 28, 142, 14, "tutorial-highlight", 4);
      rect(82, 49, 58, 34, "tutorial-line", 4);
      rect(148, 49, 62, 8, "tutorial-line", 4);
      rect(148, 62, 52, 8, "tutorial-line", 4);
      rect(148, 75, 42, 8, "tutorial-line", 4);
    } else if (step === 1) {
      rect(82, 28, 136, 50, "tutorial-highlight", 6);
      rect(91, 43, 37, 22, "tutorial-key", 5);
      rect(135, 43, 72, 22, "tutorial-key", 5);
      rect(106, 82, 89, 5, "tutorial-line", 3);
    } else {
      rect(82, 27, 136, 15, "tutorial-highlight", 4);
      [0, 1, 2].forEach(index => {
        const y = 49 + index * 15;
        rect(84, y, 13, 11, "tutorial-rank", 5);
        text(88, y + 9, String(index + 1), "tutorial-rank-number");
        rect(104, y + 2, 108 - index * 12, 7, "tutorial-line", 4);
      });
    }
    target.replaceChildren(svg);
  }

  function setTutorialStep(card, step) {
    const tutorial = card.querySelector(":scope > .calc-tutorial");
    if (!tutorial) return;
    const current = Math.max(0, Math.min(2, step));
    tutorial.dataset.step = String(current + 1);
    const copy = tutorial.querySelector(".calc-tutorial-copy");
    copy.dataset.i18n = tutorialStepKeys[current];
    copy.textContent = t(tutorialStepKeys[current]);
    tutorial.querySelectorAll("[data-calc-tutorial-step]").forEach(button => {
      const active = Number(button.dataset.calcTutorialStep) === current;
      button.setAttribute("aria-pressed", String(active));
    });
    renderTutorialIllustration(tutorial.querySelector(".calc-tutorial-visual"), current);
  }

  function stopTutorial(card) {
    const timer = tutorialTimers.get(card);
    if (timer) window.clearInterval(timer);
    tutorialTimers.delete(card);
  }

  function initializeCalculatorTutorial(card, output) {
    if (card.querySelector(":scope > .calc-tutorial")) return;
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "btn-sm";
    toggle.dataset.i18n = "calcHowToUse";
    toggle.textContent = t("calcHowToUse");
    toggle.setAttribute("aria-expanded", "false");
    const tutorialId = `calcTutorial-${output.id}`;
    toggle.setAttribute("aria-controls", tutorialId);

    const panel = document.createElement("section");
    panel.className = "calc-tutorial hidden";
    panel.id = tutorialId;
    panel.dataset.step = "1";
    const heading = document.createElement("h3");
    heading.dataset.i18n = "calcTutorialTitle";
    heading.textContent = t("calcTutorialTitle");
    const visual = document.createElement("div");
    visual.className = "calc-tutorial-visual";
    const copy = document.createElement("p");
    copy.className = "calc-tutorial-copy";
    copy.setAttribute("aria-live", "polite");
    const controls = document.createElement("div");
    controls.className = "calc-tutorial-controls";
    const controlButton = (key, action) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn-sm";
      button.dataset.i18n = key;
      button.textContent = t(key);
      button.addEventListener("click", action);
      return button;
    };
    const stepButtons = tutorialStepKeys.map((_, index) => controlButton(
      `calcTutorialStep${index + 1}`,
      () => {
        stopTutorial(card);
        setTutorialStep(card, index);
      }
    ));
    stepButtons.forEach((button, index) => {
      button.dataset.calcTutorialStep = String(index);
    });
    const play = controlButton("calcTutorialPlay", () => {
      stopTutorial(card);
      tutorialTimers.set(card, window.setInterval(() => {
        const next = Number(panel.dataset.step) % 3;
        setTutorialStep(card, next);
      }, 3000));
    });
    const pause = controlButton("calcTutorialPause", () => stopTutorial(card));
    controls.append(...stepButtons, play, pause);
    panel.append(heading, visual, copy, controls);

    toggle.addEventListener("click", () => {
      const open = panel.classList.toggle("hidden") === false;
      toggle.setAttribute("aria-expanded", String(open));
      if (!open) stopTutorial(card);
    });
    const actions = card.querySelector(":scope > .calc-quick-actions");
    (actions || card).appendChild(toggle);
    card.appendChild(panel);
    setTutorialStep(card, 0);
  }

  function initializeCalculatorCard(card) {
    const output = card.querySelector(".res[id]");
    if (!output || !CALCULATOR_OUTPUT_IDS.has(output.id)) return;
    const existingDemoButtons = [...card.querySelectorAll("[data-calc-action='demo']")];
    existingDemoButtons.slice(1).forEach(button => button.remove());
    if (card.dataset.calculatorUxReady) return;
    card.dataset.calculatorUxReady = "true";
    card.classList.add("calculator-card");

    const heading = card.querySelector(":scope > h2");
    if (heading && !card.querySelector(":scope > .calc-description")) {
      const description = document.createElement("p");
      description.className = "calc-description";
      description.dataset.i18n = "calcQuickHint";
      description.textContent = t("calcQuickHint");
      heading.insertAdjacentElement("afterend", description);
    }

    const actions = document.createElement("div");
    actions.className = "calc-quick-actions";
    let demoButton = existingDemoButtons[0];
    if (demoButton) {
      demoButton.dataset.i18n = "calcFillExample";
      demoButton.textContent = t("calcFillExample");
      actions.appendChild(demoButton);
    } else {
      demoButton = document.createElement("button");
      demoButton.type = "button";
      demoButton.className = "btn-sm";
      demoButton.dataset.calcAction = "demo";
      demoButton.dataset.i18n = "calcFillExample";
      demoButton.textContent = t("calcFillExample");
      demoButton.addEventListener("click", () => fillCalculatorExample(card, output));
      actions.appendChild(demoButton);
    }

    const description = card.querySelector(":scope > .calc-description");
    (description || heading || card.firstElementChild)?.insertAdjacentElement("afterend", actions);
    initializeCalculatorTutorial(card, output);
    addAdvancedCalculatorFields(card);
    output.classList.add("calc-result-tile");
    showCalculatorResultContext(output);
  }

  function initializeCalculatorUx(root = document) {
    if (root instanceof Element && root.matches(".card")) initializeCalculatorCard(root);
    root.querySelectorAll?.(".card").forEach(initializeCalculatorCard);
  }

  function parseCompactNumber(value) {
    const match = String(value ?? "").trim().match(/^([+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))\s*([km])?$/i);
    if (!match) return NaN;
    const number = Number(match[1].replace(",", "."));
    const multiplier = match[2] && match[2].toLowerCase() === "m" ? 1000000 :
      (match[2] ? 1000 : 1);
    const result = number * multiplier;
    return Number.isFinite(result) ? result : NaN;
  }

  window.parseCompactNumber = parseCompactNumber;

  function normalizeCompactInput(input) {
    const parsed = parseCompactNumber(input.value);
    if (!Number.isFinite(parsed)) return;
    const min = input.min === "" ? -Infinity : Number(input.min);
    const max = input.max === "" ? Infinity : Number(input.max);
    input.value = String(Math.max(min, Math.min(max, parsed)));
  }

  function addQuickIncrementControls(input) {
    if (input.dataset.quickIncrementReady === "true") return;
    input.dataset.quickIncrementReady = "true";
    const nativeNumber = input.type === "number";
    if (!nativeNumber) {
      input.type = "text";
      input.inputMode = "decimal";
      input.addEventListener("change", () => normalizeCompactInput(input));
    }

    const amounts = (input.dataset.quickIncrement || "").split(",")
      .map(value => Number(value.trim()))
      .filter(value => Number.isFinite(value) && value > 0);
    if (!amounts.length) return;

    const controls = document.createElement("div");
    controls.className = "quick-increment-chips";
    const min = input.min === "" ? -Infinity : Number(input.min);
    const max = input.max === "" ? Infinity : Number(input.max);
    const step = amounts[0];
    const update = delta => {
      const current = input.value.trim() === "" ? 0 : parseCompactNumber(input.value);
      if (!Number.isFinite(current)) return;
      input.value = String(Math.max(min, Math.min(max, current + delta)));
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      if (typeof window.savePlayerState === "function") window.savePlayerState(true);
    };
    const addControl = (label, key, action) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.dataset.i18nAriaLabel = key;
      if (key === "quickReset") button.dataset.i18n = key;
      button.setAttribute("aria-label", t(key));
      button.addEventListener("click", action);
      controls.appendChild(button);
    };
    addControl("−", "quickDecrease", () => update(-step));
    addControl("+", "quickIncrease", () => update(step));
    amounts.forEach(amount => {
      const label = amount >= 1000000 && amount % 1000000 === 0 ? `+${amount / 1000000}M` :
        amount >= 1000 && amount % 1000 === 0 ? `+${amount / 1000}K` : `+${amount}`;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.setAttribute("aria-label", `${t("quickIncrease")} ${amount.toLocaleString()}`);
      button.addEventListener("click", () => update(amount));
      controls.appendChild(button);
    });
    addControl(t("quickReset"), "quickReset", () => {
      input.value = input.defaultValue;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      if (typeof window.savePlayerState === "function") window.savePlayerState(true);
    });
    input.insertAdjacentElement("afterend", controls);
  }

  function initializeCompactInputs(root = document) {
    root.querySelectorAll("input[data-quick-increment], input[data-compact-number]")
      .forEach(addQuickIncrementControls);
  }

  const SCENARIO_STORAGE_PREFIX = "doa_calc_scenarios_v1:";
  const SCENARIO_LANGUAGES = new Set(["en", "pl", "de", "fr", "es", "pt", "it", "ru", "tr", "ar", "id", "ko", "ja", "zh"]);
  const SCENARIO_EXTERNAL_INPUTS = {
    troopOut: ["sp1m", "sp5m", "sp1h", "sp3h", "sp8h", "sp24h"],
    govOut: ["chiefGearSlot1", "chiefGearSlot2", "chiefGearSlot3", "chiefGearSlot4", "chiefGearSlot5", "chiefGearSlot6",
      "ggSatin", "ggThreads", "ggVision"]
  };
  const scenarioSectionRefresh = new WeakMap();
  const scenarioExternalChange = new WeakMap();
  let scenarioResetGeneration = 0;

  function clearCalculatorScenarios() {
    let cleared = true;
    try {
      for (let index = sessionStorage.length - 1; index >= 0; index--) {
        const key = sessionStorage.key(index);
        if (key?.startsWith(SCENARIO_STORAGE_PREFIX)) sessionStorage.removeItem(key);
      }
    } catch (error) {
      cleared = false;
    }
    scenarioResetGeneration++;
    document.querySelectorAll(".calc-scenario").forEach(section => scenarioSectionRefresh.get(section)?.());
    return cleared;
  }

  window.clearCalculatorScenarios = clearCalculatorScenarios;

  function scenarioControls(card, output) {
    const external = (SCENARIO_EXTERNAL_INPUTS[output.id] || []).map(id => document.getElementById(id)).filter(Boolean);
    return [...new Set([...card.querySelectorAll(INPUT_SELECTOR), ...external])]
      .filter(control => !output.contains(control) && control.matches(INPUT_SELECTOR) &&
        !["file", "password", "button", "submit", "reset"].includes(control.type));
  }

  function scenarioInputSignature(card, output) {
    const missing = (SCENARIO_EXTERNAL_INPUTS[output.id] || []).filter(id => !document.getElementById(id));
    return JSON.stringify([missing, scenarioControls(card, output)
      .map(control => [control.id, control.name, control.type, control.disabled, control.value,
        control.checked, control.matches("select") ? [...control.options].map(option => option.selected) : null])]);
  }

  function trackScenarioResult(card, output) {
    let inputSignature = scenarioInputSignature(card, output);
    let resultSignature = inputSignature;
    const isContext = node => {
      const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
      return !!element?.closest(".calc-next-step, .calc-demo-notice");
    };
    function process(records, signature) {
      if (records.some(record => {
        if (isContext(record.target)) return false;
        if (record.type === "characterData") return true;
        return [...record.addedNodes, ...record.removedNodes].some(node => !isContext(node));
      })) resultSignature = signature;
    }
    const observer = new MutationObserver(records => {
      inputSignature = scenarioInputSignature(card, output);
      process(records, inputSignature);
    });
    observer.observe(output, { childList: true, characterData: true, subtree: true });
    function inputChanged(event) {
      if (!(event.target instanceof Element) || !event.target.matches(INPUT_SELECTOR) || output.contains(event.target)) return;
      process(observer.takeRecords(), inputSignature);
      inputSignature = scenarioInputSignature(card, output);
    }
    card.addEventListener("input", inputChanged, true);
    card.addEventListener("change", inputChanged, true);
    return {
      inputChanged,
      isCurrent() {
        process(observer.takeRecords(), inputSignature);
        return resultSignature === scenarioInputSignature(card, output);
      }
    };
  }

  function externalScenarioInputChanged(event) {
    if (!(event.target instanceof Element) || !event.target.id) return;
    Object.entries(SCENARIO_EXTERNAL_INPUTS).forEach(([outputId, ids]) => {
      if (!ids.includes(event.target.id)) return;
      const section = document.querySelector(`[data-calc-scenario-for="${outputId}"]`);
      if (section) scenarioExternalChange.get(section)?.(event);
    });
  }
  document.addEventListener("input", externalScenarioInputChanged, true);
  document.addEventListener("change", externalScenarioInputChanged, true);

  function validScenario(snapshot) {
    return snapshot && typeof snapshot === "object" &&
      typeof snapshot.result === "string" && snapshot.result.length > 0 && snapshot.result.length <= 12000 &&
      !/\b(?:NaN|Infinity|undefined)\b|∞/i.test(snapshot.result) &&
      typeof snapshot.demo === "boolean" &&
      SCENARIO_LANGUAGES.has(snapshot.lang) && Array.isArray(snapshot.inputs) && snapshot.inputs.length <= 100 &&
      snapshot.inputs.every(input => input && typeof input.label === "string" && input.label.length <= 500 &&
        typeof input.value === "string" && input.value.length <= 500);
  }

  function readScenarios(id) {
    try {
      const raw = sessionStorage.getItem(SCENARIO_STORAGE_PREFIX + id);
      if (!raw || raw.length > 150000) return {};
      const data = JSON.parse(raw);
      if (!data || typeof data !== "object" || Array.isArray(data)) return {};
      const scenarios = {};
      ["A", "B"].forEach(slot => {
        if (validScenario(data[slot])) scenarios[slot] = data[slot];
      });
      return scenarios;
    } catch (error) {
      return {};
    }
  }
  window.readCalculatorScenarios = id => CALCULATOR_OUTPUT_IDS.has(id) ? readScenarios(id) : {};

  function scenarioNumber(snapshot) {
    const matches = [...snapshot.result.matchAll(/[+-]?\d(?:[\d.,\u00a0\u202f ]*\d)?/g)];
    if (matches.length !== 1) return null;
    const match = matches[0];
    // Grouped values and three-digit fractions are ambiguous across the app's formatters.
    if (!/^[+-]?\d+(?:[.,]\d{1,2})?$/.test(match[0])) return null;
    const value = Number(match[0].replace(",", "."));
    if (!Number.isFinite(value)) return null;
    return { value, before: snapshot.result.slice(0, match.index), after: snapshot.result.slice(match.index + match[0].length) };
  }

  function captureScenario(card, output) {
    if (output.classList.contains("hidden") || output.classList.contains("danger")) return null;
    const content = output.cloneNode(true);
    content.querySelectorAll(".calc-next-step, .calc-demo-notice").forEach(node => node.remove());
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
    const text = [];
    while (walker.nextNode()) {
      const part = walker.currentNode.textContent.trim();
      if (part) text.push(part);
    }
    const result = text.join(" ").replace(/\s+/g, " ").trim();
    const inputs = [];
    for (const control of scenarioControls(card, output)) {
      if (control.disabled && !(SCENARIO_EXTERNAL_INPUTS[output.id] || []).includes(control.id)) continue;
      const numeric = control.type === "number" || control.hasAttribute("data-compact-number") || control.hasAttribute("data-quick-increment");
      if (numeric && control.value.trim() && !Number.isFinite(parseCompactNumber(control.value))) return null;
      if (!control.checkValidity()) return null;
      const label = control.labels?.[0] || control.parentElement?.querySelector("label");
      inputs.push({
        label: (label?.textContent.trim() || control.getAttribute("aria-label") || control.id || control.name).slice(0, 500),
        value: (control.type === "checkbox" || control.type === "radio" ?
          t(control.checked ? "calcScenarioOn" : "calcScenarioOff") :
          control.matches("select") ? [...control.selectedOptions].map(option => option.textContent.trim()).join(", ") : control.value).slice(0, 500)
      });
    }
    const lang = document.documentElement.lang;
    const snapshot = { result, inputs, demo: output.dataset.calcDemo === "true", lang: SCENARIO_LANGUAGES.has(lang) ? lang : "en" };
    return validScenario(snapshot) ? snapshot : null;
  }

  function initializeScenarios(card, output, copyRow) {
    if (!CALCULATOR_OUTPUT_IDS.has(output.id) || card.querySelector("[data-calc-scenario-for='" + output.id + "']")) return;
    const section = document.createElement("section");
    section.className = "calc-scenario";
    section.dataset.calcScenarioFor = output.id;
    const actions = document.createElement("div");
    actions.className = "calc-copy-row";
    const comparison = document.createElement("div");
    comparison.dataset.calcScenarioComparison = "";
    comparison.setAttribute("aria-live", "polite");
    const scenarios = readScenarios(output.id);
    const resultTracker = trackScenarioResult(card, output);
    scenarioExternalChange.set(section, resultTracker.inputChanged);
    let generation = scenarioResetGeneration;

    function render() {
      comparison.replaceChildren();
      comparison.hidden = !scenarios.A && !scenarios.B;
      const grid = document.createElement("div");
      grid.className = "grid2";
      ["A", "B"].forEach(slot => {
        const snapshot = scenarios[slot];
        if (!snapshot) return;
        const item = document.createElement("div");
        item.dataset.calcScenarioSlot = slot;
        const title = document.createElement("strong");
        title.textContent = slot;
        if (snapshot.demo) {
          const badge = document.createElement("span");
          badge.dataset.i18n = "calcDemoBadge";
          badge.textContent = t("calcDemoBadge");
          title.append(" · ", badge);
        }
        const result = document.createElement("p");
        result.textContent = snapshot.result;
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        summary.dataset.i18n = "calcScenarioInputs";
        summary.textContent = t("calcScenarioInputs");
        const values = document.createElement("p");
        values.textContent = snapshot.inputs.map(input => `${input.label} ${input.value}`).join(" · ");
        details.append(summary, values);
        item.append(title, result, details);
        grid.appendChild(item);
      });
      comparison.appendChild(grid);
      if (!scenarios.A || !scenarios.B || scenarios.A.lang !== scenarios.B.lang) return;
      const a = scenarioNumber(scenarios.A);
      const b = scenarioNumber(scenarios.B);
      if (!a || !b || a.before !== b.before || a.after !== b.after) return;
      const difference = b.value - a.value;
      if (!Number.isFinite(difference)) return;
      const delta = document.createElement("p");
      delta.dataset.calcScenarioDelta = "";
      const label = document.createElement("span");
      label.dataset.i18n = "calcScenarioDelta";
      label.textContent = t("calcScenarioDelta");
      delta.append(label, document.createTextNode(`: ${new Intl.NumberFormat(scenarios.A.lang, { signDisplay: "always", maximumFractionDigits: 6 }).format(difference)}${a.after}`));
      comparison.appendChild(delta);
    }

    function refreshAfterReset() {
      if (generation === scenarioResetGeneration) return;
      generation = scenarioResetGeneration;
      delete scenarios.A;
      delete scenarios.B;
      render();
    }
    scenarioSectionRefresh.set(section, refreshAfterReset);

    ["A", "B"].forEach(slot => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn-sm";
      button.dataset.calcScenarioCapture = slot;
      button.dataset.i18n = slot === "A" ? "calcScenarioCaptureA" : "calcScenarioCaptureB";
      button.textContent = t(button.dataset.i18n);
      button.addEventListener("click", () => {
        refreshAfterReset();
        if (!resultTracker.isCurrent()) {
          showToast(t("calcScenarioUnavailable"), "error");
          return;
        }
        const snapshot = captureScenario(card, output);
        if (!snapshot) {
          showToast(t("calcScenarioUnavailable"), "error");
          return;
        }
        scenarios[slot] = snapshot;
        try {
          const serialized = JSON.stringify(scenarios);
          if (serialized.length > 150000) throw new Error("Scenario storage limit");
          sessionStorage.setItem(SCENARIO_STORAGE_PREFIX + output.id, serialized);
        } catch (error) {
          showToast(t("calcScenarioStorageFailed"), "error");
        }
        render();
      });
      actions.appendChild(button);
    });
    section.append(actions, comparison);
    copyRow.insertAdjacentElement("afterend", section);
    render();
  }

  function calculatorCopyText(output) {
    const copy = output.cloneNode(true);
    copy.removeAttribute("id");
    copy.querySelectorAll("[id]").forEach(element => element.removeAttribute("id"));
    copy.querySelectorAll(".tactical-icon").forEach(icon => icon.remove());
    copy.querySelectorAll(".tactical-legacy-glyph").forEach(glyph => {
      glyph.replaceWith(document.createTextNode(glyph.textContent));
    });
    const bounds = output.getBoundingClientRect();
    Object.assign(copy.style, {
      position: "fixed",
      left: "-10000px",
      top: "0",
      width: `${bounds.width}px`,
      opacity: "0",
      pointerEvents: "none"
    });
    copy.setAttribute("aria-hidden", "true");
    output.insertAdjacentElement("afterend", copy);
    try {
      return copy.innerText.trim();
    } finally {
      copy.remove();
    }
  }

  function initializeResultCopy(root = document) {
    const results = [...root.querySelectorAll(".card .res[id]")];
    if (root instanceof Element && root.matches(".card .res[id]")) results.unshift(root);
    results.forEach(out => {
      if (out.dataset.copyReady) return;
      out.dataset.copyReady = "true";
      const row = document.createElement("div");
      row.className = "calc-copy-row";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn-sm";
      button.dataset.calcAction = "copy";
      button.dataset.i18n = "calcCopyResult";
      button.textContent = t("calcCopyResult");
      button.addEventListener("click", async () => {
        try {
          showCalculatorResultContext(out);
          const demoLabel = out.dataset.calcDemo === "true" ? `${t("calcDemoBadge")}\n` : "";
          await navigator.clipboard.writeText(`${demoLabel}${calculatorCopyText(out)}`);
          showToast(t("calcCopied"), "info");
        } catch (error) {
          showToast(t("calcCopyFailed"), "error");
        }
      });
      row.appendChild(button);
      out.insertAdjacentElement("afterend", row);
      initializeScenarios(out.closest(".card"), out, row);
    });
  }

  function calculateBagDemo() {
    const config = window.CALC_CONFIGS?.bag;
    const out = document.getElementById("bagOut");
    const panel = document.querySelector("[data-calc-demo-panel]");
    if (!config || !out || !panel) return;
    const values = {};
    let invalid = false;
    panel.querySelectorAll("[data-calc-demo-field]").forEach(input => {
      const value = parseCompactNumber(input.value);
      if (!Number.isFinite(value) || value < 0) invalid = true;
      values[input.dataset.calcDemoField] = value;
    });
    out.innerHTML = "";
    const notice = document.createElement("div");
    notice.className = "calc-demo-notice";
    notice.dataset.calcDemoLabel = "";
    notice.dataset.i18n = "calcDemoBadge";
    notice.textContent = t("calcDemoBadge");
    out.appendChild(notice);
    out.dataset.calcDemo = "true";
    out.classList.remove("hidden", "danger", "warn");
    if (invalid) {
      out.classList.add("danger");
      const error = document.createElement("div");
      error.textContent = t("invalidCalcInput");
      out.appendChild(error);
      showCalculatorResultContext(out);
      return;
    }
    const result = config.compute(values, { demo: true });
    out.insertAdjacentHTML("beforeend", config.render(result, values, config));
    showCalculatorResultContext(out);
  }

  function showBagDemo() {
    const panel = document.querySelector("[data-calc-demo-panel]");
    if (!panel) return;
    const values = { m1: 10, m5: 5, h1: 2, h3: 0, h8: 0, h24: 0 };
    panel.querySelectorAll("[data-calc-demo-field]").forEach(input => {
      input.value = values[input.dataset.calcDemoField];
      input.oninput = calculateBagDemo;
    });
    panel.classList.remove("hidden");
    calculateBagDemo();
  }

  function clearBagResult() {
    const out = document.getElementById("bagOut");
    if (!out) return;
    const panel = document.querySelector("[data-calc-demo-panel]");
    if (panel) {
      panel.querySelectorAll("[data-calc-demo-field]").forEach(input => { input.value = ""; });
      panel.classList.add("hidden");
    }
    out.textContent = "";
    delete out.dataset.calcDemo;
    out.classList.add("hidden");
  }

  window.showBagDemo = showBagDemo;
  window.calculateBagDemo = calculateBagDemo;
  window.clearBagResult = clearBagResult;
  initializeCompactInputs();
  initializeCalculatorUx();
  initializeResultCopy();
  new MutationObserver(records => {
    records.forEach(record => record.addedNodes.forEach(node => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        initializeCompactInputs(node);
        initializeCalculatorUx(node);
        initializeResultCopy(node);
        if (node.matches(".calc-scenario")) scenarioSectionRefresh.get(node)?.();
        node.querySelectorAll(".calc-scenario").forEach(section => scenarioSectionRefresh.get(section)?.());
      }
    }));
    document.querySelectorAll(".calculator-card .res[id]").forEach(showCalculatorResultContext);
  }).observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener("input", event => {
    if (window.__calcDemoFilling || !(event.target instanceof Element)) return;
    const card = event.target.closest(".calculator-card[data-calc-demo-active]");
    if (!card) return;
    delete card.dataset.calcDemoActive;
    const output = card.querySelector(".res[id]");
    if (output) {
      delete output.dataset.calcDemo;
      output.querySelectorAll(":scope > .calc-demo-notice").forEach(notice => notice.remove());
    }
  }, true);

  function readNumberInput(config) {
    const raw = parseCompactNumber(document.getElementById(config.id)?.value ?? config.defaultValue ?? 0);
    const safe = Number.isFinite(raw) ? raw : Number(config.defaultValue ?? 0);
    const min = config.min ?? -Infinity;
    const max = config.max ?? Infinity;
    return Math.max(min, Math.min(max, safe));
  }

  function runConfiguredCalculator(key) {
    const configMap = window.CALC_CONFIGS || {};
    const config = configMap[key];
    if (!config || !config.outputId) return false;
    const out = document.getElementById(config.outputId);
    if (!out) return false;

    const values = {};
    Object.entries(config.inputs || {}).forEach(([name, inputConfig]) => {
      values[name] = readNumberInput(inputConfig);
    });

    const result = config.compute(values, config);
    delete out.dataset.calcDemo;
    if (key === "bag") document.querySelector("[data-calc-demo-panel]")?.classList.add("hidden");
    out.classList.remove("hidden");
    if (!result || typeof result !== "object") return false;
    if (result.error) {
      out.classList.remove("hidden", "warn");
      out.classList.add("danger");
      out.textContent = result.error;
      return true;
    }

    out.classList.remove("danger");
    out.innerHTML = config.render(result, values, config);
    return true;
  }

  window.runConfiguredCalculator = runConfiguredCalculator;
})();
