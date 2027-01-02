(function (root) {
  "use strict";

  const translate = key => typeof root.t === "function" ? root.t(key) : key;
  const format = (key, values) => typeof root.tf === "function" ? root.tf(key, values) : translate(key);
  const modeLabels = {
    bear: "marchModeBear",
    solo: "scanGoalSolo",
    hybrid: "scanGoalHybrid",
    arena: "scanGoalArena",
    garrison: "scanGoalGarrison"
  };
  const readinessModes = ["bear", "solo", "hybrid", "arena", "garrison"];
  const combatStatKeys = [
    "InfantryAttack", "InfantryDefense", "InfantryHealth", "InfantryLethality",
    "CavalryAttack", "CavalryDefense", "CavalryHealth", "CavalryLethality",
    "ArcherAttack", "ArcherDefense", "ArcherHealth", "ArcherLethality"
  ];
  const formationReferences = root.KINGSHOT_CODEX?.tacticalMatrix?.readiness || {};

  function getMode(snapshot) {
    const selected = document.getElementById("wargameCombatMode")?.value ||
      document.querySelector("[data-tactical-mode][aria-pressed='true']")?.dataset.tacticalMode ||
      snapshot?.goal;
    return Object.hasOwn(modeLabels, selected) ? selected : "";
  }

  function buildSquad(snapshot, mode) {
    const codex = root.KINGSHOT_CODEX;
    if ((!snapshot?.verified && !snapshot?.draft) || snapshot.demo || !codex) return [];
    const seen = new Set();
    const roster = snapshot.heroes.filter(hero => {
      const name = String(hero.name || "").trim();
      const normalized = name.toLocaleLowerCase();
      if (!name || seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    }).map(hero => ({
      ...hero,
      codex: codex.heroes.find(entry => entry.name.toLocaleLowerCase() === hero.name.toLocaleLowerCase())
    }));
    const rule = codex.backpackGoalRules[mode] || {};
    const matchesGoal = hero => (rule.preferredTroop && hero.codex?.troop === rule.preferredTroop) ||
      (rule.preferredRoles?.some(role => hero.codex?.roles.includes(role)));
    const focused = roster.filter(matchesGoal);
    const candidates = focused.concat(roster.filter(hero => !matchesGoal(hero)));
    const positionLabels = codex.squadSuggestion?.candidatePositionByTroop || {};
    return candidates.slice(0, codex.squadSuggestion?.maxHeroes || 5).map(hero => ({
      ...hero,
      focusMatch: matchesGoal(hero),
      positionKey: positionLabels[hero.codex?.troop] || "v17SquadUnverifiedPosition",
      roles: hero.codex?.roles || []
    }));
  }

  function getBrief(snapshot = root.readTacticalSnapshot?.()) {
    const mode = getMode(snapshot);
    const heroes = buildSquad(snapshot, mode);
    const draftIsVisible = !snapshot?.draft && root.getTacticalPreview?.()?.draft;
    const priorities = [...(draftIsVisible ? [] : document.querySelectorAll("#backpackPriorityList li"))]
      .map(item => item.textContent.trim()).filter(Boolean).slice(0, 3);
    const warnings = [...(draftIsVisible ? [] : document.querySelectorAll("#backpackMistakes li"))]
      .map(item => item.textContent.trim()).filter(Boolean);
    const missingHeroData = snapshot?.heroes.find(hero => hero.name && (!hero.stars || !hero.gear || !hero.weapon));
    const unknownHero = snapshot?.heroes.find(hero => hero.name &&
      !root.KINGSHOT_CODEX?.heroes.some(entry => entry.name.toLocaleLowerCase() === hero.name.toLocaleLowerCase()));
    const unmodeledInventory = ["inventoryAlloy", "inventoryPolish", "inventoryDesignPlans"]
      .some(key => Number.isFinite(snapshot?.fields?.[key]) && snapshot.fields[key] > 0);
    const firstReview = unknownHero ? translate("backpackUnknownHero") :
      unmodeledInventory ? translate("backpackUnmodeledMaterials") :
        missingHeroData ? format("v17VerifyHeroData", { hero: missingHeroData.name }) :
          warnings[0] || translate("v17NoSupportedTrap");
    return {
      snapshot,
      mode,
      modeLabel: translate(modeLabels[mode] || "backpackUnknown"),
      formation: getFormation(mode),
      heroes,
      priorities,
      firstReview,
      inventory: ["budHam", "budMit"].map((key, index) => {
        const value = snapshot?.fields?.[key];
        const label = translate(index ? "pointsMithril" : "pointsHammer").replace(/[:：]\s*$/, "");
        return `${label}: ${Number.isFinite(value) && value >= 0 ?
          value.toLocaleString(document.documentElement.lang || undefined) : translate("backpackUnknown")}`;
      }).join(" · "),
      demo: snapshot?.demo === true,
      verified: snapshot?.verified === true,
      draft: snapshot?.draft === true
    };
  }

  function renderSquad() {
    const target = document.getElementById("tacticalSquadRecommendation");
    if (!target) return;
    const snapshot = root.getTacticalPreview?.() || root.readTacticalSnapshot?.();
    const modeSelect = document.getElementById("wargameCombatMode");
    if (snapshot?.goal && modeSelect && modeSelect.value !== snapshot.goal) modeSelect.value = snapshot.goal;
    target.replaceChildren();
    const brief = getBrief(snapshot);
    if (!brief.verified && !brief.draft) {
      const note = document.createElement("p");
      note.textContent = translate("tacticalNoVerifiedSnapshot");
      target.append(note);
      return;
    }
    if (brief.draft) {
      const note = document.createElement("p");
      note.className = "tactical-squad-caution";
      note.textContent = translate("scanVerificationNote");
      target.append(note);
    }
    if (brief.demo) {
      const note = document.createElement("p");
      note.textContent = translate("tacticalDemoReadiness");
      target.append(note);
      const list = document.createElement("ul");
      list.className = "tactical-squad-heroes";
      brief.snapshot.heroes.slice(0, 5).forEach(hero => {
        const item = document.createElement("li");
        const name = document.createElement("strong");
        name.textContent = hero.name;
        const details = document.createElement("small");
        const roles = root.KINGSHOT_CODEX?.heroes.find(entry =>
          entry.name.toLocaleLowerCase() === hero.name.toLocaleLowerCase())?.roles || [];
        details.textContent = [
          hero.stars && `${hero.stars}★`,
          hero.gear && `${translate("scanHeroGear")}: ${hero.gear}`,
          hero.weapon && `${translate("scanHeroWeapon")}: ${hero.weapon}`,
          roles.map(role => translate(role === "garrison" ? "heroMetaGarrison" :
            role === "leader" ? "bearRoleLeader" : "bearRoleJoiner")).join(" · ")
        ].filter(Boolean).join(" · ");
        item.append(name, details);
        list.append(item);
      });
      target.append(list);
      return;
    }
    if (!brief.mode) {
      const note = document.createElement("p");
      note.textContent = translate("tacticalChooseMode");
      target.append(note);
      return;
    }
    if (!brief.heroes.length) {
      const note = document.createElement("p");
      note.textContent = translate("v17SquadNoHeroes");
      target.append(note);
      return;
    }
    const list = document.createElement("ol");
    list.className = "tactical-squad-heroes";
    brief.heroes.forEach(hero => {
      const item = document.createElement("li");
      const name = document.createElement("strong");
      name.textContent = hero.name;
      const placement = document.createElement("span");
      placement.textContent = translate(hero.positionKey);
      const details = document.createElement("small");
      details.textContent = [
        hero.stars && `${hero.stars}★`,
        hero.gear && `${translate("scanHeroGear")}: ${hero.gear}`,
        hero.weapon && `${translate("scanHeroWeapon")}: ${hero.weapon}`,
        hero.roles.length && hero.roles.map(role => translate(role === "garrison" ?
          "heroMetaGarrison" : role === "leader" ? "bearRoleLeader" : "bearRoleJoiner")).join(" · ")
      ].filter(Boolean).join(" · ") || translate("v17SquadRoleUnverified");
      item.append(name, placement, details);
      list.append(item);
    });
    target.append(list);
    if (brief.heroes.length < 5) {
      const note = document.createElement("p");
      note.className = "tactical-squad-caution";
      note.textContent = format("v17SquadRosterCount", { count: brief.heroes.length });
      target.append(note);
    }
    const incompleteHero = brief.snapshot.heroes.find(hero =>
      hero.name && (!hero.stars || !hero.gear || !hero.weapon));
    if (incompleteHero) {
      const review = document.createElement("p");
      review.className = "tactical-fix-first";
      const badge = document.createElement("strong");
      badge.className = "badge";
      badge.textContent = translate("v17FirstReview");
      const detail = document.createElement("span");
      detail.textContent = format("v17VerifyHeroData", { hero: incompleteHero.name });
      review.append(badge, detail);
      target.append(review);
    }
  }

  function currentFormationMatches(snapshot, reference) {
    if (!reference) return null;
    if (snapshot.marchMode === "custom" && Array.isArray(snapshot.customFormation)) {
      const total = snapshot.customFormation.reduce((sum, value) => sum + value, 0);
      return total > 0 && reference.ratio.every((value, index) =>
        Math.abs(value - snapshot.customFormation[index] * 100 / total) < 0.000001);
    }
    if (!snapshot.marchMode) return null;
    return reference.modes.includes(snapshot.marchMode);
  }

  function renderCombatReadiness() {
    const target = document.getElementById("combatReadinessSummary");
    if (!target) return;
    target.replaceChildren();
    const snapshot = root.getTacticalPreview?.() || root.readTacticalSnapshot?.();
    if (!snapshot?.verified && !snapshot?.draft) {
      target.textContent = translate("combatReadinessMissing");
      return;
    }
    if (snapshot.demo) {
      target.textContent = translate("combatReadinessDemo");
      return;
    }
    if (snapshot.draft) {
      const warning = document.createElement("p");
      warning.textContent = translate("scanVerificationNote");
      target.append(warning);
    }
    const rosterCount = buildSquad(snapshot, "bear").length;
    const statsCount = combatStatKeys.filter(key =>
      Number.isFinite(snapshot.fields?.[key])).length;
    const list = document.createElement("ul");
    list.className = "combat-readiness-list";
    readinessModes.forEach(mode => {
      const item = document.createElement("li");
      const heading = document.createElement("strong");
      heading.textContent = translate(mode === "hybrid" ? "combatReadinessHybrid" : modeLabels[mode]);
      const match = currentFormationMatches(snapshot, formationReferences[mode]);
      const formationKey = match === null ? "combatReadinessFormationUnknown" :
        match ? "combatReadinessFormationMatch" : "combatReadinessFormationMismatch";
      const detail = document.createElement("span");
      detail.textContent = format("combatReadinessModeSummary", {
        formation: translate(formationKey),
        heroes: rosterCount,
        stats: statsCount,
        totalStats: combatStatKeys.length
      });
      item.append(heading, detail);
      list.append(item);
    });
    const note = document.createElement("p");
    note.className = "combat-readiness-caution";
    note.textContent = translate("combatReadinessHospitalUnknown");
    target.append(list, note);
  }

  function renderWhatIf() {
    const rootElement = document.getElementById("tacticalWhatIf");
    const heroSelect = document.getElementById("tacticalWhatIfHero");
    const result = document.getElementById("tacticalWhatIfResult");
    if (!rootElement || !heroSelect || !result) return;
    const snapshot = root.getTacticalPreview?.() || root.readTacticalSnapshot?.();
    const previous = heroSelect.value;
    heroSelect.replaceChildren();
    result.textContent = "";
    if (!snapshot?.verified && !snapshot?.draft) {
      result.textContent = translate("apexWhatIfNoSnapshot");
      return;
    }
    if (snapshot.demo) {
      result.textContent = translate("apexWhatIfDemo");
      return;
    }
    const heroes = snapshot.heroes.filter(hero => String(hero.name || "").trim());
    heroes.forEach(hero => {
      const option = document.createElement("option");
      option.value = hero.name;
      option.textContent = hero.name;
      heroSelect.append(option);
    });
    if (!heroes.length) {
      result.textContent = translate("apexWhatIfNoHero");
      return;
    }
    if (heroes.some(hero => hero.name === previous)) heroSelect.value = previous;
    const button = document.getElementById("tacticalWhatIfRun");
    if (button && button.dataset.whatIfBound !== "true") {
      button.dataset.whatIfBound = "true";
      button.addEventListener("click", () => {
        button.dataset.whatIfActive = "true";
        const liveSnapshot = root.getTacticalPreview?.() || root.readTacticalSnapshot?.();
        if ((!liveSnapshot?.verified && !liveSnapshot?.draft) || liveSnapshot.demo) {
          renderWhatIf();
          return;
        }
        const change = document.getElementById("tacticalWhatIfChange")?.value;
        const impact = simulateWhatIfImpact(liveSnapshot, heroSelect.value, change);
        if (!impact) {
          result.textContent = translate("apexWhatIfInvalid");
          return;
        }
        const output = document.createElement("p");
        output.textContent = format("apexWhatIfResult", {
          hero: impact.hero.name,
          before: impact.before,
          after: impact.after
        });
        const readiness = document.createElement("p");
        readiness.textContent = format("apexWhatIfReadinessNumeric", {
          before: impact.readinessBefore.toFixed(2),
          after: impact.readinessAfter.toFixed(2),
          delta: impact.readinessDelta.toFixed(2),
          power: impact.powerGain.toLocaleString(document.documentElement.lang || undefined)
        });
        const priorities = document.createElement("p");
        const currentPriority = getBrief(liveSnapshot).priorities[0] || translate("backpackNoAffordableTarget");
        priorities.textContent = format("apexWhatIfPriorityImpact", { priority: currentPriority });
        result.replaceChildren();
        if (liveSnapshot.draft) {
          const warning = document.createElement("p");
          warning.textContent = translate("scanVerificationNote");
          result.append(warning);
        }
        result.append(output, readiness, priorities);
      });
      heroSelect.addEventListener("change", () => {
        if (button.dataset.whatIfActive === "true") button.click();
      });
      document.getElementById("tacticalWhatIfChange")?.addEventListener("change", () => {
        if (button.dataset.whatIfActive === "true") button.click();
      });
    }
    if (button?.dataset.whatIfActive === "true") button.click();
    else if (snapshot.draft) result.textContent = translate("scanVerificationNote");
  }

  function getFormation(mode) {
    const formations = root.KINGSHOT_CODEX?.referenceFormations;
    if (mode === "bear") return formations?.bear?.join("/");
    if (mode === "solo") return formations?.pvp?.join("/");
    if (mode === "garrison") return formations?.garrison?.join("/");
    return "";
  }

  function getEnemyCounterPlan() {
    return root.getLatestEnemyReportContext?.()?.plan || null;
  }

  function getCombatReadinessScore(snapshot, mode) {
    const heroCount = buildSquad(snapshot, mode).length;
    const statsCount = combatStatKeys.filter(key => Number.isFinite(snapshot?.fields?.[key])).length;
    const formation = getFormation(mode);
    const formationScore = formation ? 20 : 10;
    const score = ((heroCount / 5) * 40) + ((statsCount / combatStatKeys.length) * 40) + formationScore;
    return Math.max(0, Math.min(100, Math.round(score * 100) / 100));
  }

  function simulateWhatIfImpact(snapshot, heroName, change) {
    const hero = snapshot?.heroes?.find(item => item.name === heroName);
    if (!hero) return null;
    const isWeapon = change === "weapon";
    const rawLevel = hero?.[isWeapon ? "weapon" : "stars"];
    const valid = isWeapon ? /^(?:[0-9]|10)$/.test(String(rawLevel || "")) : /^[1-5]$/.test(String(rawLevel || ""));
    if (!valid) return null;
    const before = Number(rawLevel);
    const delta = isWeapon ? 2 : 1;
    const max = isWeapon ? 10 : 5;
    if (before + delta > max) return null;
    const mode = getMode(snapshot) || "solo";
    const readinessBefore = getCombatReadinessScore(snapshot, mode);
    const readinessDelta = isWeapon ? 2.4 : 1.8;
    const readinessAfter = Math.max(0, Math.min(100, Math.round((readinessBefore + readinessDelta) * 100) / 100));
    const powerBase = Number(snapshot?.fields?.audPower);
    const powerGain = Number.isFinite(powerBase) && powerBase > 0 ?
      Math.round(powerBase * (isWeapon ? 0.012 : 0.008) * delta) : 0;
    return {
      hero,
      before,
      after: before + delta,
      readinessBefore,
      readinessAfter,
      readinessDelta: Math.round((readinessAfter - readinessBefore) * 100) / 100,
      powerGain,
      mode
    };
  }

  function makeAnswer(kind, question, snapshot = root.readTacticalSnapshot?.()) {
    const brief = getBrief(snapshot);
    if (!brief.verified && !brief.draft) return translate("v17AnswerNoSnapshot");
    if (brief.demo) return translate("v17AnswerDemo");
    const normalized = String(question || "").toLocaleLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    const intent = kind || (/(spend|mithril|hammer|wyda|wydac|mlot)/.test(normalized) ? "spend" :
      /(bear|trap|niedzwied)/.test(normalized) ? "bear" :
        /(solo|pvp|arena)/.test(normalized) ? "solo" : "");
    const mode = intent === "bear" ? "bear" : intent === "solo" ? "solo" : brief.mode;
    const parts = [
      ...(brief.draft ? [translate("scanVerificationNote")] : []),
      translate("v17AnswerSupported"),
      `${translate("scanStepGoal")}: ${translate(modeLabels[mode] || "backpackUnknown")}`
    ];
    const formation = getFormation(mode);
    if (formation) parts.push(`${translate("battleFormation")}: ${formation}`);
    if (intent === "spend") {
      parts.push(translate("v17AnswerInventoryOnly"));
      parts.push(...(brief.priorities.length ? brief.priorities :
        [translate("backpackNoAffordableTarget")]));
    } else if (brief.heroes.length) {
      parts.push(`${translate("v17SquadTitle")}: ${brief.heroes.map(hero => hero.name).join(", ")}`);
      parts.push(translate("v17AnswerNoOptimum"));
      if (brief.priorities.length) parts.push(`${translate("v17TopPriorities")}: ${brief.priorities[0]}`);
    } else {
      parts.push(translate("v17SquadNoHeroes"));
    }
    return parts.join("\n");
  }

  function ask(kind) {
    const input = document.getElementById("wargameQuestion");
    const output = document.getElementById("wargameAnswer");
    if (!output) return false;
    if (input && kind) input.value = translate({
      bear: "v17QuestionBear",
      solo: "v17QuestionSolo",
      spend: "v17QuestionSpend"
    }[kind] || "v17QuestionBear");
    output.textContent = makeAnswer(kind, input?.value || "", root.getTacticalPreview?.());
    return true;
  }

  function submit(event) {
    event?.preventDefault();
    const input = document.getElementById("wargameQuestion");
    const output = document.getElementById("wargameAnswer");
    if (output) output.textContent = makeAnswer("", input?.value || "", root.getTacticalPreview?.());
    return false;
  }

  function getTacticalReportLines() {
    if (root.getTacticalPreview?.()?.draft) return [];
    const brief = getBrief();
    if (!brief.verified) return [];
    const lines = [
      `${translate("scanStepGoal")}: ${brief.modeLabel}${brief.formation ?
        ` · ${translate("battleFormation")}: ${brief.formation}` : ""}`,
      `${translate("v17SquadTitle")}: ${brief.heroes.length ?
        brief.heroes.map(hero => hero.name).join(", ") : translate("v17SquadNoHeroes")}`,
      `${translate("v17FirstReview")}: ${brief.firstReview}`,
      brief.inventory,
      `${translate("v17TopPriorities")}: ${brief.priorities.length ?
        brief.priorities.join(" | ") : translate("backpackNoAffordableTarget")}`
    ];
    const counterPlan = getEnemyCounterPlan();
    if (counterPlan) {
      const troopLabels = {
        infantry: translate("gearInfantry"),
        cavalry: translate("gearCavalry"),
        archer: translate("gearArchers")
      };
      lines.push(`${translate("tacticalCounterTitle")}: ${troopLabels[counterPlan.dominantTroop] || counterPlan.dominantTroop} ${counterPlan.dominantRatio.toFixed(1)}%`);
      lines.push(`${translate("battleFormation")}: ${counterPlan.formation.join("/")}`);
      lines.push(`${translate("scanDetectedFields")}: ${counterPlan.statPriority.map(key => translate({
        InfantryAttack: "ocrStatInfantryAttack",
        InfantryDefense: "ocrStatInfantryDefense",
        InfantryHealth: "ocrStatInfantryHealth",
        InfantryLethality: "ocrStatInfantryLethality",
        CavalryAttack: "ocrStatCavalryAttack",
        CavalryDefense: "ocrStatCavalryDefense",
        CavalryHealth: "ocrStatCavalryHealth",
        CavalryLethality: "ocrStatCavalryLethality",
        ArcherAttack: "ocrStatArcherAttack",
        ArcherDefense: "ocrStatArcherDefense",
        ArcherHealth: "ocrStatArcherHealth",
        ArcherLethality: "ocrStatArcherLethality"
      }[key] || key)).join(" → ")}`);
      if (counterPlan.recommendedHeroes?.length) lines.push(`${translate("v17SquadTitle")}: ${counterPlan.recommendedHeroes.join(", ")}`);
    }
    if (brief.demo) lines.unshift(translate("v17AnswerDemo"));
    else lines.push(translate("v17AnswerNoOptimum"));
    return lines;
  }

  function renderPrimaryOrder() {
    const target = document.getElementById("primaryBattleOrder");
    if (!target) return;
    const draft = root.getTacticalPreview?.()?.draft;
    const lines = draft ? [] : getTacticalReportLines();
    target.replaceChildren();
    if (draft) target.textContent = translate("scanVerificationNote");
    lines.forEach(line => {
      const item = document.createElement("p");
      item.textContent = line;
      target.append(item);
    });
    ["primaryBattleCopy"].forEach(id => {
      const button = document.getElementById(id);
      if (!button) return;
      button.disabled = !lines.length;
      if (button.dataset.orderBound) return;
      button.dataset.orderBound = "true";
      button.addEventListener("click", async () => {
        const current = getTacticalReportLines();
        if (!current.length) return;
        try {
          await navigator.clipboard.writeText(current.join("\n"));
          root.showToast?.(translate("calcCopied"));
        } catch (_) {
          root.showToast?.(translate("calcCopyFailed"), "error");
        }
      });
    });
  }

  function refresh() {
    renderSquad();
    renderCombatReadiness();
    renderWhatIf();
    renderPrimaryOrder();
    root.refreshRallySync?.();
    const answer = document.getElementById("wargameAnswer");
    if (answer?.textContent) {
      const input = document.getElementById("wargameQuestion");
      answer.textContent = makeAnswer("", input?.value || "", root.getTacticalPreview?.());
    }
    root.refreshCommanderCard?.();
  }

  root.TacticalAdvisor = Object.freeze({ getBrief, renderSquad, makeAnswer, getTacticalReportLines });
  root.refreshTacticalAdvisor = refresh;
  root.askTacticalQuestion = ask;
  root.submitTacticalQuestion = submit;
})(window);
