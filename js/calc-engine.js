(function () {
  const CALCULATOR_OUTPUT_IDS = new Set([
    "kvkOut", "tgOut", "advancedTgOut", "academyOut", "bagOut", "shardOut", "petOut", "vipOut",
    "top3Out", "widgetOut", "govOut", "ggOut", "troopOut", "healOut", "buildOut", "stOut",
    "bearOut", "heroCompareOut", "simOut", "raidSyncOut", "marchOut"
  ]);
  const INPUT_SELECTOR = "input:not([type='hidden']), select, textarea";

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
    if (!output.textContent.trim() || output.classList.contains("hidden")) return;
    if (output.dataset.calcDemo === "true" && !output.querySelector(":scope > .calc-demo-notice")) {
      const notice = document.createElement("p");
      notice.className = "calc-demo-notice";
      notice.dataset.i18n = "calcDemoBadge";
      notice.textContent = t("calcDemoBadge");
      output.prepend(notice);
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
    input.type = "text";
    input.inputMode = "decimal";
    input.addEventListener("change", () => normalizeCompactInput(input));

    const amounts = (input.dataset.quickIncrement || "").split(",")
      .map(value => Number(value.trim()))
      .filter(value => Number.isFinite(value) && value > 0);
    if (!amounts.length) return;

    const controls = document.createElement("div");
    controls.className = "quick-increment-chips";
    amounts.forEach(amount => {
      const button = document.createElement("button");
      const label = amount >= 1000 && amount % 1000 === 0 ? `+${amount / 1000}K` : `+${amount}`;
      button.type = "button";
      button.textContent = label;
      button.setAttribute("aria-label", `+${amount.toLocaleString()}`);
      button.addEventListener("click", () => {
        const current = input.value.trim() === "" ? 0 : parseCompactNumber(input.value);
        if (!Number.isFinite(current)) return;
        const min = input.min === "" ? -Infinity : Number(input.min);
        const max = input.max === "" ? Infinity : Number(input.max);
        input.value = String(Math.max(min, Math.min(max, current + amount)));
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        if (typeof window.savePlayerState === "function") window.savePlayerState(true);
      });
      controls.appendChild(button);
    });
    input.insertAdjacentElement("afterend", controls);
  }

  function initializeCompactInputs(root = document) {
    root.querySelectorAll("input[data-quick-increment], input[data-compact-number]")
      .forEach(addQuickIncrementControls);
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
          await navigator.clipboard.writeText(`${demoLabel}${out.innerText.trim()}`);
          showToast(t("calcCopied"), "info");
        } catch (error) {
          showToast(t("calcCopyFailed"), "error");
        }
      });
      row.appendChild(button);
      out.insertAdjacentElement("afterend", row);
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
