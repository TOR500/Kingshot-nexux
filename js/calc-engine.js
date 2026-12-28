(function () {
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
          await navigator.clipboard.writeText(out.innerText.trim());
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
    notice.textContent = t("calcDemoNotice");
    out.appendChild(notice);
    out.dataset.calcDemo = "true";
    out.classList.remove("hidden", "danger", "warn");
    if (invalid) {
      out.classList.add("danger");
      const error = document.createElement("div");
      error.textContent = t("invalidCalcInput");
      out.appendChild(error);
      return;
    }
    const result = config.compute(values, { demo: true });
    out.insertAdjacentHTML("beforeend", config.render(result, values, config));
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
  initializeResultCopy();
  new MutationObserver(records => {
    records.forEach(record => record.addedNodes.forEach(node => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        initializeCompactInputs(node);
        initializeResultCopy(node);
      }
    }));
  }).observe(document.documentElement, { childList: true, subtree: true });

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
