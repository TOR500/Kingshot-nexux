(function (root) {
  "use strict";

  const heroes = [
    ["Jabel", 1, "cavalry", "mythic", ["garrison"]],
    ["Chenko", 1, "cavalry", "epic", ["joiner"]],
    ["Amane", 1, "archer", "epic", ["joiner"]],
    ["Yeonwoo", 1, "archer", "epic", ["joiner"]],
    ["Zoe", 2, "infantry", "mythic", ["garrison"]],
    ["Hilde", 2, "cavalry", "mythic", ["garrison", "joiner"]],
    ["Marlin", 2, "archer", "mythic", ["leader"]],
    ["Petra", 3, null, null, []],
    ["Eric", 3, null, null, []],
    ["Jaeger", 3, null, null, []],
    ["Alcar", 4, null, null, []],
    ["Rosa", 4, null, null, []],
    ["Margot", 4, null, null, []],
    ["Vivian", 5, null, null, []],
    ["Thrud", 5, null, null, []],
    ["Long Fei", 5, null, null, []],
    ["Saul", null, null, null, []],
    ["Helga", null, null, null, []],
    ["Amadeus", null, null, null, []]
  ].map(([name, generation, troop, rarity, roles]) =>
    Object.freeze({ name, generation, troop, rarity, roles: Object.freeze(roles) }));

  const referenceFormations = Object.freeze({
    bear: Object.freeze([10, 10, 80]),
    bearHigh: Object.freeze([5, 5, 90]),
    pvp: Object.freeze([50, 20, 30]),
    garrison: Object.freeze([60, 20, 20])
  });

  root.KINGSHOT_CODEX = Object.freeze({
    heroes: Object.freeze(heroes),
    troopTypes: Object.freeze(["infantry", "cavalry", "archer"]),
    heroStarTiers: Object.freeze([1, 2, 3, 4, 5]),
    heroGearSlots: Object.freeze(["chest", "gloves", "helmet", "boots"]),
    exclusiveWeaponLevels: Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
    chiefGearRanks: Object.freeze([
      "green", "blue", "purple", "purple1", "purple2", "purple3",
      "gold", "gold1", "gold2", "gold3", "red", "red3"
    ]),
    charmModel: Object.freeze({
      slotsPerTroop: 6,
      levels: Object.freeze(Array.from({ length: 22 }, (_, index) => index + 1)),
      toolWeights: Object.freeze({ infantry: 1, archer: 0.98, cavalry: 1.22 }),
      note: "tacticalCodexCharmModelNote"
    }),
    referenceFormations,
    tacticalMatrix: Object.freeze({
      modes: Object.freeze({
        bear: Object.freeze(["bear", "bearHigh"]),
        solo: Object.freeze(["pvp"]),
        hybrid: Object.freeze([]),
        arena: Object.freeze([]),
        garrison: Object.freeze(["garrison", "pvp"])
      }),
      readiness: Object.freeze({
        bear: Object.freeze({ modes: Object.freeze(["bear", "bear_pure"]), ratio: referenceFormations.bear }),
        solo: Object.freeze({ modes: Object.freeze(["pvp"]), ratio: referenceFormations.pvp }),
        garrison: Object.freeze({ modes: Object.freeze(["def"]), ratio: referenceFormations.garrison })
      }),
      rallyJoinerRule: Object.freeze({ maxJoiners: 4, captainSlot: 1, expeditionSkill: 1 })
    }),
    enemyReport: Object.freeze({
      statKeys: Object.freeze([
        "InfantryAttack", "InfantryDefense", "InfantryHealth", "InfantryLethality",
        "CavalryAttack", "CavalryDefense", "CavalryHealth", "CavalryLethality",
        "ArcherAttack", "ArcherDefense", "ArcherHealth", "ArcherLethality"
      ]),
      troopRatioOrder: Object.freeze(["infantry", "cavalry", "archer"]),
      counterMatchups: Object.freeze([
        Object.freeze({
          id: "counter-infantry-heavy",
          dominantTroop: "infantry",
          ratioThreshold: 40,
          counterTroop: "cavalry",
          formation: Object.freeze([35, 45, 20]),
          statPriority: Object.freeze(["CavalryAttack", "CavalryLethality", "CavalryHealth"]),
          heroRoles: Object.freeze(["joiner", "leader"])
        }),
        Object.freeze({
          id: "counter-cavalry-heavy",
          dominantTroop: "cavalry",
          ratioThreshold: 40,
          counterTroop: "archer",
          formation: Object.freeze([20, 35, 45]),
          statPriority: Object.freeze(["ArcherAttack", "ArcherLethality", "ArcherHealth"]),
          heroRoles: Object.freeze(["joiner", "leader"])
        }),
        Object.freeze({
          id: "counter-archer-heavy",
          dominantTroop: "archer",
          ratioThreshold: 40,
          counterTroop: "infantry",
          formation: Object.freeze([45, 20, 35]),
          statPriority: Object.freeze(["InfantryDefense", "InfantryHealth", "InfantryAttack"]),
          heroRoles: Object.freeze(["garrison", "leader"])
        })
      ])
    }),
    eventPhaseReserveCandidates: Object.freeze({
      day2: Object.freeze([Object.freeze({ label: "pointsMythic", field: "shOwned" })]),
      day5: Object.freeze([
        Object.freeze({ label: "pointsHammer", field: "budHam" }),
        Object.freeze({ label: "pointsMithril", field: "budMit" }),
        Object.freeze({ label: "scanInventoryAlloy", field: "inventoryAlloy" }),
        Object.freeze({ label: "scanInventoryPolish", field: "inventoryPolish" }),
        Object.freeze({ label: "scanInventoryDesignPlans", field: "inventoryDesignPlans" }),
        Object.freeze({ label: "optCharmGuides", field: "cGuides" }),
        Object.freeze({ label: "optCharmDesigns", field: "cDesigns" }),
        Object.freeze({ label: "pointsWidget", field: "widOwned" })
      ])
    }),
    backpackGoalRules: Object.freeze({
      bear: Object.freeze({ formation: "bear", preferredTroop: "archer", gearFocus: "bear" }),
      solo: Object.freeze({ formation: "pvp", gearFocus: "pvp" }),
      hybrid: Object.freeze({ formation: null, gearFocus: null }),
      arena: Object.freeze({ formation: null, gearFocus: null }),
      garrison: Object.freeze({
        formation: "garrison", preferredRoles: Object.freeze(["garrison", "leader"]), gearFocus: null
      })
    }),
    squadSuggestion: Object.freeze({
      maxHeroes: 5,
      candidatePositionByTroop: Object.freeze({
        infantry: "v17SquadFrontline",
        archer: "v17SquadBackline"
      })
    })
  });
})(window);
