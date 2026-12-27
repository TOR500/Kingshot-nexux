(function () {
  function readNumberInput(config) {
    const raw = Number.parseFloat(String(document.getElementById(config.id)?.value ?? config.defaultValue ?? 0));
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
