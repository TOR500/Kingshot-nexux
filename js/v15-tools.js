(function () {
  "use strict";

  const ROSTER_KEY = "doa_war_room_roster_v1";
  const SETTINGS_KEY = "doa_v15_tools_settings_v1";
  const ROADMAP_KEY = "doa_commander_roadmap_v23";
  const MAX_MEMBERS = 40;
  const MAX_CODE_LENGTH = 6000;
  const ROLES = new Set(["joiner", "rally", "garrison", "scout"]);
  const GOAL_METRICS = Object.freeze({
    "profile.power": { label: "auditPower", unit: "M" },
    "troopOut.bagSpeedMins": { label: "pointsSpeed", unit: "min" },
    "troopOut.troopPts": { label: "troopKvk", unit: "pts" },
    "widgetOut.needed": { label: "pointsWidget", unit: "" },
    "buildOut.remainingSec": { label: "buildRemaining", unit: "s" }
  });
  const ROADMAP_INVENTORY_KEYS = Object.freeze([
    "inventoryAlloy", "inventoryPolish", "inventoryDesignPlans", "cGuides",
    "cDesigns", "kHammer", "kMithril", "kWidget"
  ]);
  let initialized = false;

  function t(key) {
    return typeof window.t === "function" ? window.t(key) : key;
  }

  function tf(key, values) {
    return typeof window.tf === "function" ? window.tf(key, values) :
      Object.entries(values).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, value), t(key));
  }

  function readNumber(id, options = {}) {
    const control = document.getElementById(id);
    if (!control || !control.value.trim()) return null;
    const value = Number(control.value);
    const min = options.min ?? 0;
    const max = options.max ?? 1e12;
    if (!Number.isFinite(value) || value < min || value > max) return null;
    if (options.integer && !Number.isInteger(value)) return null;
    return value;
  }

  function readSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw || raw.length > 2000) return {};
      const value = JSON.parse(raw);
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch (_) {
      return {};
    }
  }

  function saveSettings() {
    const settings = {
      role: document.getElementById("warRole")?.value || "joiner",
      marchPower: document.getElementById("warMarchPower")?.value || "",
      infantry: document.getElementById("warInfantry")?.value || "",
      cavalry: document.getElementById("warCavalry")?.value || "",
      archers: document.getElementById("warArchers")?.value || "",
      goalMetric: document.getElementById("goalMetric")?.value || "profile.power",
      goalTarget: document.getElementById("goalTarget")?.value || ""
    };
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (_) {
      status("stateSaveError");
    }
  }

  function currentProfile() {
    const name = document.getElementById("audNick")?.value.trim() || "";
    const townCenter = readNumber("audFurnace", { min: 1, max: 30, integer: true });
    const accountPower = readNumber("audPower", { min: 0, max: 1e9 });
    const infantry = readNumber("warInfantry", { min: 0, max: 10000000, integer: true });
    const cavalry = readNumber("warCavalry", { min: 0, max: 10000000, integer: true });
    const archers = readNumber("warArchers", { min: 0, max: 10000000, integer: true });
    const role = document.getElementById("warRole")?.value || "";
    const marchPowerText = document.getElementById("warMarchPower")?.value.trim() || "";
    const marchPower = marchPowerText ? readNumber("warMarchPower", { min: 0, max: 1e9 }) : null;
    if (!name || name.length > 60 || /[\u0000-\u001f\u007f\u2028\u2029]/.test(name) ||
        townCenter === null || accountPower === null ||
        infantry === null || cavalry === null || archers === null ||
        infantry + cavalry + archers < 1 || !ROLES.has(role) ||
        (marchPowerText && marchPower === null)) return null;
    return {
      name, townCenter, accountPower, role,
      composition: { infantry, cavalry, archers },
      ...(marchPower === null ? {} : { marchPower }),
      demo: !document.getElementById("auditDemoNotice")?.classList.contains("hidden")
    };
  }

  function validPlayer(player) {
    const allowedFields = new Set(["v", "name", "townCenter", "accountPower", "role", "composition", "marchPower", "demo"]);
    if (!player || typeof player !== "object" || Array.isArray(player) ||
        Object.keys(player).some(key => !allowedFields.has(key)) ||
        typeof player.name !== "string" || !player.name.trim() || player.name.length > 60 ||
        /[\u0000-\u001f\u007f\u2028\u2029]/.test(player.name) ||
        !Number.isInteger(player.townCenter) || player.townCenter < 1 || player.townCenter > 30 ||
        typeof player.accountPower !== "number" || !Number.isFinite(player.accountPower) ||
        player.accountPower < 0 || player.accountPower > 1e9 || !ROLES.has(player.role) ||
        typeof player.demo !== "boolean" || !player.composition ||
        typeof player.composition !== "object" || Array.isArray(player.composition) ||
        Object.keys(player.composition).length !== 3 ||
        Object.keys(player.composition).some(key => !["infantry", "cavalry", "archers"].includes(key))) return false;
    for (const key of ["infantry", "cavalry", "archers"]) {
      if (!Number.isInteger(player.composition[key]) || player.composition[key] < 0 ||
          player.composition[key] > 10000000) return false;
    }
    if (player.composition.infantry + player.composition.cavalry + player.composition.archers < 1) return false;
    return player.marchPower === undefined ||
      (typeof player.marchPower === "number" && Number.isFinite(player.marchPower) &&
        player.marchPower >= 0 && player.marchPower <= 1e9);
  }

  function encodeToken(player) {
    if (!validPlayer(player)) throw new Error(t("warInvalidProfile"));
    const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, ...player }));
    if (bytes.length > 2048) throw new Error(t("warInvalidProfile"));
    let binary = "";
    bytes.forEach(byte => { binary += String.fromCharCode(byte); });
    return "WR1:" + btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function decodeToken(token) {
    if (typeof token !== "string" || token.length > MAX_CODE_LENGTH ||
        !/^WR1:[A-Za-z0-9_-]+$/.test(token)) return null;
    try {
      const encoded = token.slice(4).replace(/-/g, "+").replace(/_/g, "/");
      const binary = atob(encoded + "=".repeat((4 - encoded.length % 4) % 4));
      if (binary.length > 2048) return null;
      const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
      const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      if (!value || value.v !== 1 || !validPlayer(value)) return null;
      return {
        name: value.name.trim(), townCenter: value.townCenter, accountPower: value.accountPower,
        role: value.role,
        composition: {
          infantry: value.composition.infantry,
          cavalry: value.composition.cavalry,
          archers: value.composition.archers
        },
        ...(value.marchPower === undefined ? {} : { marchPower: value.marchPower }),
        demo: value.demo
      };
    } catch (_) {
      return null;
    }
  }

  function readRoster() {
    try {
      const raw = localStorage.getItem(ROSTER_KEY);
      if (!raw || raw.length > 100000) return [];
      const entries = JSON.parse(raw);
      return Array.isArray(entries) ? entries.filter(validPlayer).slice(0, MAX_MEMBERS) : [];
    } catch (_) {
      return [];
    }
  }

  function storeRoster(entries) {
    try {
      localStorage.setItem(ROSTER_KEY, JSON.stringify(entries.slice(0, MAX_MEMBERS)));
      return true;
    } catch (_) {
      status("stateSaveError");
      return false;
    }
  }

  function formatPower(value) {
    return value.toLocaleString(document.documentElement.lang || undefined, { maximumFractionDigits: 1 });
  }

  function status(key, values) {
    const output = document.getElementById("warRoomStatus");
    if (!output) return;
    output.textContent = values ? tf(key, values) : t(key);
    output.classList.remove("hidden");
  }

  function localizedRole(role) {
    const keys = {
      joiner: "rallyJoinerLabel", rally: "wargameProfileLead",
      garrison: "titanProfileGarrison", scout: "warRoleScout"
    };
    return t(keys[role] || "rallyJoinerLabel");
  }

  function renderWarRoom() {
    const body = document.getElementById("warRoomRows");
    if (!body) return;
    const sort = document.getElementById("warSort")?.value || "power";
    const entries = readRoster().sort((left, right) => {
      if (sort === "name") return left.name.localeCompare(right.name);
      if (sort === "tier") return right.townCenter - left.townCenter || right.accountPower - left.accountPower;
      if (sort === "march") return (right.marchPower ?? -1) - (left.marchPower ?? -1);
      return right.accountPower - left.accountPower || left.name.localeCompare(right.name);
    });
    body.replaceChildren();
    entries.forEach(player => {
      const row = document.createElement("tr");
      const values = [
        player.demo ? `${player.name} (${t("profileModeDemo")})` : player.name,
        String(player.townCenter),
        formatPower(player.accountPower),
        localizedRole(player.role),
        `${player.composition.infantry.toLocaleString()} / ${player.composition.cavalry.toLocaleString()} / ${player.composition.archers.toLocaleString()}`,
        player.marchPower === undefined ? "—" : formatPower(player.marchPower)
      ];
      values.forEach(value => {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
      });
      body.appendChild(row);
    });
    const realEntries = entries.filter(player => !player.demo);
    const accountTotal = realEntries.reduce((sum, player) => sum + player.accountPower, 0);
    const marchPowers = realEntries.filter(player => player.marchPower !== undefined);
    const marchTotal = marchPowers.reduce((sum, player) => sum + player.marchPower, 0);
    const accountOutput = document.getElementById("warAccountPowerTotal");
    const marchOutput = document.getElementById("warMarchPowerTotal");
    if (accountOutput) accountOutput.textContent = realEntries.length ? `${formatPower(accountTotal)} M` : "—";
    if (marchOutput) marchOutput.textContent = marchPowers.length ?
      `${formatPower(marchTotal)} M (${marchPowers.length}/${realEntries.length})` : "—";
  }

  async function copyText(text) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(text);
      window.showToast?.(t("calcCopied"));
      return true;
    } catch (_) {
      window.showToast?.(t("calcCopyFailed"), "error");
      return false;
    }
  }

  function exportSummary() {
    const entries = readRoster();
    const realEntries = entries.filter(player => !player.demo);
    const accountTotal = realEntries.reduce((sum, player) => sum + player.accountPower, 0);
    const marches = realEntries.filter(player => player.marchPower !== undefined);
    const marchTotal = marches.reduce((sum, player) => sum + player.marchPower, 0);
    const lines = [
      t("warRoomTitle"),
      `${t("warAccountPowerTotal")}: ${realEntries.length ? `${formatPower(accountTotal)} M` : "—"}`,
      `${t("warMarchPowerTotal")}: ${marches.length ? `${formatPower(marchTotal)} M (${marches.length}/${realEntries.length})` : "—"}`,
      ...entries.map(player =>
        `${player.name} · TC ${player.townCenter} · ${formatPower(player.accountPower)} M · ${localizedRole(player.role)} · ` +
        `${player.composition.infantry}/${player.composition.cavalry}/${player.composition.archers} · ` +
        `${player.marchPower === undefined ? "—" : `${formatPower(player.marchPower)} M`}` +
        (player.demo ? ` · ${t("profileModeDemo")}` : ""))
    ];
    const text = lines.join("\n");
    const output = document.getElementById("warRoomExport");
    if (output) output.value = text;
    void copyText(text);
  }

  function importTokens() {
    const field = document.getElementById("warReadinessCodes");
    const codes = (field?.value || "").split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    if (!codes.length || codes.length > MAX_MEMBERS) {
      status("warInvalidCodes");
      return;
    }
    const parsed = [];
    let invalid = 0;
    codes.forEach(code => {
      const player = decodeToken(code);
      if (player) parsed.push(player);
      else invalid++;
    });
    const entries = readRoster();
    const unique = new Map(entries.map(player => [JSON.stringify(player), player]));
    parsed.forEach(player => unique.set(JSON.stringify(player), player));
    const next = [...unique.values()].slice(-MAX_MEMBERS);
    if (!storeRoster(next)) return;
    renderWarRoom();
    status(invalid ? "warImportPartial" : "warImportDone");
  }

  function speak(targetId) {
    const synthesis = window.speechSynthesis;
    const Utterance = window.SpeechSynthesisUtterance;
    if (!synthesis || typeof synthesis.speak !== "function" || typeof Utterance !== "function") {
      window.showToast?.(t("aiSpeechUnsupported"), "error");
      return false;
    }
    const target = document.getElementById(targetId);
    const text = target?.innerText?.trim() || target?.textContent?.trim() || "";
    if (!text) {
      window.showToast?.(t("aiNoReport"), "error");
      return false;
    }
    try {
      synthesis.cancel();
      const utterance = new Utterance(text.slice(0, 12000));
      utterance.lang = document.documentElement.lang || "en";
      synthesis.speak(utterance);
      return true;
    } catch (_) {
      window.showToast?.(t("aiSpeechUnsupported"), "error");
      return false;
    }
  }

  function readHistory() {
    try {
      const raw = localStorage.getItem("doa_calc_history_v1");
      if (!raw || raw.length > 200000) return [];
      const data = JSON.parse(raw);
      if (!Array.isArray(data)) return [];
      return data.filter(item => item && item.demo === false && item.outputs &&
        typeof item.outputs === "object" && !Array.isArray(item.outputs) &&
        Object.values(item.outputs).length <= 128 &&
        Object.values(item.outputs).every(value =>
          typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e15));
    } catch (_) {
      return [];
    }
  }

  function goalCurrent(metricId) {
    if (metricId === "profile.power") {
      if (!document.getElementById("auditDemoNotice")?.classList.contains("hidden")) return null;
      return readNumber("audPower", { min: 0, max: 1e9 });
    }
    const [calculatorId, outputKey] = metricId.split(".");
    const current = readHistory().find(entry => entry.id === calculatorId && Object.hasOwn(entry.outputs, outputKey));
    return current ? current.outputs[outputKey] : null;
  }

  function refreshGoal() {
    const metric = document.getElementById("goalMetric")?.value || "";
    const target = readNumber("goalTarget", { min: Number.MIN_VALUE, max: 1e12 });
    const current = GOAL_METRICS[metric] ? goalCurrent(metric) : null;
    const output = document.getElementById("goalRoadmapResult");
    const progress = document.getElementById("goalRoadmapProgress");
    if (!output || !progress) return;
    if (current === null || !Number.isFinite(current) || current < 0) {
      output.textContent = t(metric === "profile.power" ? "profileAuditNeedsData" : "unifiedAdvisorNeedHistory");
      progress.value = 0;
      return;
    }
    if (target === null) {
      output.textContent = t("goalEnterTarget");
      progress.value = 0;
      return;
    }
    const missing = Math.max(0, target - current);
    progress.value = Math.min(100, Math.round(current / target * 10000) / 100);
    output.textContent = tf("goalProgressSummary", {
      current: current.toLocaleString(document.documentElement.lang || undefined, { maximumFractionDigits: 2 }),
      target: target.toLocaleString(document.documentElement.lang || undefined, { maximumFractionDigits: 2 }),
      missing: missing.toLocaleString(document.documentElement.lang || undefined, { maximumFractionDigits: 2 }),
      unit: GOAL_METRICS[metric].unit
    });
  }

  function readRoadmapChecks() {
    try {
      const raw = localStorage.getItem(ROADMAP_KEY);
      if (!raw || raw.length > 3000) return new Set();
      const value = JSON.parse(raw);
      if (value?.version !== 1 || !Array.isArray(value.completed)) return new Set();
      return new Set(value.completed.filter(id =>
        typeof id === "string" && /^(?:7|30):[a-z-]{1,30}$/.test(id)).slice(0, 32));
    } catch (_) {
      return new Set();
    }
  }

  function roadmapCoverageGaps(snapshot) {
    const fields = snapshot.fields;
    const gaps = [];
    if (snapshot.heroes.filter(hero => hero.name && hero.stars).length < 3) gaps.push(t("scanRadarPillarHeroes"));
    if (snapshot.heroes.filter(hero => hero.name && hero.weapon !== "").length < 3) gaps.push(t("scanRadarPillarWeapons"));
    if (Array.from({ length: 6 }, (_, index) => fields[`chiefGearSlot${index + 1}`]).filter(Boolean).length < 6) {
      gaps.push(t("scanRadarPillarChiefGear"));
    }
    if (Object.keys(fields).filter(key => /^ch_(?:inf|arc|cav)_\d+$/.test(key)).length < 18) {
      gaps.push(t("scanRadarPillarCharms"));
    }
    const statCount = ["Infantry", "Cavalry", "Archer"].reduce((total, troop) =>
      total + ["Attack", "Defense", "Health"].filter(stat => Number.isFinite(fields[`${troop}${stat}`])).length, 0);
    if (statCount < 9) gaps.push(t("scanRadarPillarStats"));
    if (!ROADMAP_INVENTORY_KEYS.some(key => Number.isFinite(fields[key]))) gaps.push(t("scanMockBackpack"));
    return gaps;
  }

  function buildRoadmapTasks(snapshot) {
    const hasInventory = ROADMAP_INVENTORY_KEYS.some(key => Number.isFinite(snapshot.fields[key]));
    const gaps = roadmapCoverageGaps(snapshot);
    const shortTerm = [];
    const longTerm = [
      { id: "30:refresh", key: "commanderRoadmapRefresh" }
    ];
    if (gaps.length) shortTerm.push({
      id: "7:coverage", key: "commanderRoadmapCoverage", values: { sections: gaps.join(", ") }
    });
    if (snapshot.goal === "bear") shortTerm.push({ id: "7:bear", key: "commanderRoadmapBear" });
    if (hasInventory) {
      shortTerm.push({ id: "7:backpack", key: "commanderRoadmapBackpack" });
      longTerm.push({ id: "30:backpack", key: "commanderRoadmapBackpack" });
    }
    shortTerm.push({ id: "7:event", key: "commanderRoadmapEvent" });
    if (snapshot.heroes.some(hero => hero.name)) {
      longTerm.push({ id: "30:heroes", key: "commanderRoadmapHeroes" });
    }
    if (gaps.includes(t("scanRadarPillarChiefGear")) ||
        Array.from({ length: 6 }, (_, index) => snapshot.fields[`chiefGearSlot${index + 1}`]).some(Boolean)) {
      longTerm.push({ id: "30:gear", key: "commanderRoadmapChiefGear" });
    }
    return { shortTerm, longTerm };
  }

  function renderRoadmapList(target, tasks, completed) {
    if (!target) return;
    target.replaceChildren();
    if (!tasks.length) {
      const empty = document.createElement("li");
      empty.className = "commander-roadmap-empty";
      empty.textContent = t("commanderRoadmapNoScan");
      target.append(empty);
      return;
    }
    tasks.forEach(task => {
      const item = document.createElement("li");
      const label = document.createElement("label");
      label.className = "commander-roadmap-task";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.dataset.roadmapId = task.id;
      checkbox.checked = completed.has(task.id);
      const text = document.createElement("span");
      text.textContent = task.values ? tf(task.key, task.values) : t(task.key);
      label.append(checkbox, text);
      item.append(label);
      target.append(item);
    });
  }

  function renderCommanderRoadmap() {
    const shortList = document.getElementById("commanderRoadmap7");
    const longList = document.getElementById("commanderRoadmap30");
    if (!shortList || !longList) return;
    const snapshot = window.readTacticalSnapshot?.();
    const checked = readRoadmapChecks();
    if (!snapshot?.verified || snapshot.demo) {
      renderRoadmapList(shortList, [], checked);
      renderRoadmapList(longList, [], checked);
      return;
    }
    const tasks = buildRoadmapTasks(snapshot);
    renderRoadmapList(shortList, tasks.shortTerm, checked);
    renderRoadmapList(longList, tasks.longTerm, checked);
  }

  function saveRoadmapCheck(event) {
    const checkbox = event.target;
    if (!(checkbox instanceof HTMLInputElement) || !checkbox.dataset.roadmapId) return;
    const completed = readRoadmapChecks();
    if (checkbox.checked) completed.add(checkbox.dataset.roadmapId);
    else completed.delete(checkbox.dataset.roadmapId);
    try {
      localStorage.setItem(ROADMAP_KEY, JSON.stringify({ version: 1, completed: [...completed].slice(0, 32) }));
    } catch (_) {
      window.showToast?.(t("stateSaveError"), "error");
    }
  }

  function refresh() {
    renderWarRoom();
    refreshGoal();
    renderCommanderRoadmap();
  }

  function init() {
    if (initialized) return;
    initialized = true;
    const settings = readSettings();
    const settingFields = {
      warRole: "role", warMarchPower: "marchPower", warInfantry: "infantry",
      warCavalry: "cavalry", warArchers: "archers",
      goalMetric: "goalMetric", goalTarget: "goalTarget"
    };
    Object.entries(settingFields).forEach(([id, settingKey]) => {
      const control = document.getElementById(id);
      if (control && Object.hasOwn(settings, settingKey)) {
        if (id === "goalMetric" && !Object.hasOwn(GOAL_METRICS, settings[settingKey])) return;
        control.value = settings[settingKey];
      }
    });
    document.getElementById("warGenerateToken")?.addEventListener("click", () => {
      const profile = currentProfile();
      if (!profile) {
        status("warInvalidProfile");
        return;
      }
      try {
        document.getElementById("warReadinessToken").value = encodeToken(profile);
        status("warTokenReady");
      } catch (_) {
        status("warInvalidProfile");
      }
    });
    document.getElementById("warCopyToken")?.addEventListener("click", () => {
      const code = document.getElementById("warReadinessToken")?.value || "";
      if (code) void copyText(code);
      else status("warInvalidProfile");
    });
    document.getElementById("warImportCodes")?.addEventListener("click", importTokens);
    document.getElementById("warSort")?.addEventListener("change", renderWarRoom);
    document.getElementById("warExportSummary")?.addEventListener("click", exportSummary);
    ["warRole", "warMarchPower", "warInfantry", "warCavalry", "warArchers", "goalMetric", "goalTarget"]
      .forEach(id => document.getElementById(id)?.addEventListener("input", () => {
        saveSettings();
        refreshGoal();
      }));
    document.getElementById("goalMetric")?.addEventListener("change", () => {
      saveSettings();
      refreshGoal();
    });
    document.getElementById("goalTarget")?.addEventListener("change", () => {
      saveSettings();
      refreshGoal();
    });
    document.addEventListener("input", event => {
      if (event.target?.id === "audPower") refreshGoal();
    });
    document.addEventListener("change", event => {
      if (event.target?.id === "audPower") refreshGoal();
    });
    document.addEventListener("click", event => {
      const button = event.target instanceof Element ? event.target.closest("#unifiedSpeak, #unifiedMiniSpeak") : null;
      if (button) speak(button.id === "unifiedSpeak" ? "unifiedBriefing" : "unifiedMiniBriefing");
    });
    document.getElementById("commanderRoadmap")?.addEventListener("change", saveRoadmapCheck);
    window.addEventListener("doa:calculator-library-change", refreshGoal);
    refresh();
  }

  function reset() {
    localStorage.removeItem(ROSTER_KEY);
    localStorage.removeItem(SETTINGS_KEY);
    localStorage.removeItem(ROADMAP_KEY);
    ["warRole", "goalMetric"].forEach(id => {
      const control = document.getElementById(id);
      if (control) control.selectedIndex = 0;
    });
    ["warMarchPower", "warInfantry", "warCavalry", "warArchers", "goalTarget", "warReadinessToken",
      "warReadinessCodes", "warRoomExport"].forEach(id => {
      const control = document.getElementById(id);
      if (control) control.value = "";
    });
    const statusOutput = document.getElementById("warRoomStatus");
    statusOutput?.classList.add("hidden");
    refresh();
  }

  window.V15Tools = Object.freeze({ init, encodeToken, decodeToken, refresh, reset });
  window.refreshV15Tools = refresh;
  window.resetV15Tools = reset;
})();
