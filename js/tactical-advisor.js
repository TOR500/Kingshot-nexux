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

  function getMode(snapshot) {
    const selected = document.getElementById("wargameCombatMode")?.value ||
      document.querySelector("[data-tactical-mode][aria-pressed='true']")?.dataset.tacticalMode ||
      snapshot?.goal;
    return Object.hasOwn(modeLabels, selected) ? selected : "";
  }

  function buildSquad(snapshot, mode) {
    const codex = root.KINGSHOT_CODEX;
    if (!snapshot?.verified || snapshot.demo || !codex) return [];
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

  function getBrief() {
    const snapshot = root.readTacticalSnapshot?.();
    const mode = getMode(snapshot);
    const heroes = buildSquad(snapshot, mode);
    const priorities = [...(document.querySelectorAll("#backpackPriorityList li") || [])]
      .map(item => item.textContent.trim()).filter(Boolean).slice(0, 3);
    const warnings = [...(document.querySelectorAll("#backpackMistakes li") || [])]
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
      demo: snapshot?.demo === true,
      verified: snapshot?.verified === true
    };
  }

  function renderSquad() {
    const target = document.getElementById("tacticalSquadRecommendation");
    if (!target) return;
    const snapshot = root.readTacticalSnapshot?.();
    const modeSelect = document.getElementById("wargameCombatMode");
    if (snapshot?.goal && modeSelect && modeSelect.value !== snapshot.goal) modeSelect.value = snapshot.goal;
    target.replaceChildren();
    const brief = getBrief();
    if (!brief.verified || brief.demo) {
      const note = document.createElement("p");
      note.textContent = translate(brief.demo ? "tacticalDemoReadiness" : "tacticalNoVerifiedSnapshot");
      target.append(note);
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

  function getFormation(mode) {
    const formations = root.KINGSHOT_CODEX?.referenceFormations;
    if (mode === "bear") return formations?.bear?.join("/");
    if (mode === "solo") return formations?.pvp?.join("/");
    if (mode === "garrison") return formations?.garrison?.join("/");
    return "";
  }

  function makeAnswer(kind, question) {
    const brief = getBrief();
    if (!brief.verified) return translate("v17AnswerNoSnapshot");
    if (brief.demo) return translate("v17AnswerDemo");
    const normalized = String(question || "").toLocaleLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    const intent = kind || (/(spend|mithril|hammer|wyda|wydac|mlot)/.test(normalized) ? "spend" :
      /(bear|trap|niedzwied)/.test(normalized) ? "bear" :
        /(solo|pvp|arena)/.test(normalized) ? "solo" : "");
    const mode = intent === "bear" ? "bear" : intent === "solo" ? "solo" : brief.mode;
    const parts = [translate("v17AnswerSupported"), `${translate("scanStepGoal")}: ${translate(modeLabels[mode] || "backpackUnknown")}`];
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
    output.textContent = makeAnswer(kind, input?.value || "");
    return true;
  }

  function submit(event) {
    event?.preventDefault();
    const input = document.getElementById("wargameQuestion");
    const output = document.getElementById("wargameAnswer");
    if (output) output.textContent = makeAnswer("", input?.value || "");
    return false;
  }

  function getDiscordLines() {
    const brief = getBrief();
    if (!brief.verified) return [];
    const lines = [
      `${translate("scanStepGoal")}: ${brief.modeLabel}${brief.formation ?
        ` · ${translate("battleFormation")}: ${brief.formation}` : ""}`,
      `${translate("v17SquadTitle")}: ${brief.heroes.length ?
        brief.heroes.map(hero => hero.name).join(", ") : translate("v17SquadNoHeroes")}`,
      `${translate("v17FirstReview")}: ${brief.firstReview}`,
      `${translate("v17TopPriorities")}: ${brief.priorities.length ?
        brief.priorities.join(" | ") : translate("backpackNoAffordableTarget")}`
    ];
    if (brief.demo) lines.unshift(translate("v17AnswerDemo"));
    else lines.push(translate("v17AnswerNoOptimum"));
    return lines;
  }

  function refresh() {
    renderSquad();
    const answer = document.getElementById("wargameAnswer");
    if (answer?.textContent) {
      const input = document.getElementById("wargameQuestion");
      answer.textContent = makeAnswer("", input?.value || "");
    }
    root.refreshCommanderCard?.();
  }

  root.TacticalAdvisor = Object.freeze({ getBrief, renderSquad, makeAnswer, getDiscordLines });
  root.refreshTacticalAdvisor = refresh;
  root.askTacticalQuestion = ask;
  root.submitTacticalQuestion = submit;
})(window);
