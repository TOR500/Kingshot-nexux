(function (root, factory) {
  const math = factory();
  if (typeof module === "object" && module.exports) module.exports = math;
  if (root) root.DoaGameMath = math;
})(typeof globalThis === "undefined" ? this : globalThis, function () {
  "use strict";

  const FORMATIONS = Object.freeze({
    bear: Object.freeze([10, 10, 80]),
    pvp: Object.freeze([50, 20, 30]),
    garrison: Object.freeze([60, 20, 20])
  });
  const SPEEDUP_MINUTES = Object.freeze({ m1: 1, m5: 5, h1: 60, h3: 180, h8: 480, h24: 1440 });

  function safeNonNegative(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.min(Number.MAX_SAFE_INTEGER, number) : 0;
  }

  function battleDamage(troops, attack, lethality) {
    return Math.sqrt(safeNonNegative(troops)) *
      safeNonNegative(attack) * safeNonNegative(lethality);
  }

  function battleKills(troops, attack, lethality, enemyDefense, enemyHealth, skillMod = 1) {
    const defense = safeNonNegative(enemyDefense);
    const health = safeNonNegative(enemyHealth);
    if (defense === 0 || health === 0) return 0;
    return battleDamage(troops, attack, lethality) /
      (defense * health) * safeNonNegative(skillMod);
  }

  function rallyBonusMultiplier(joiners) {
    const grouped = new Map();
    (Array.isArray(joiners) ? joiners.slice(0, 4) : []).forEach(joiner => {
      if (!joiner || typeof joiner.type !== "string" || !joiner.type) return;
      const bonus = safeNonNegative(joiner.bonus);
      if (bonus > 0) grouped.set(joiner.type, (grouped.get(joiner.type) || 0) + bonus);
    });
    return [...grouped.values()].reduce((multiplier, bonus) => multiplier * (1 + bonus), 1);
  }

  function healingBatches(total, batchSize) {
    const troops = Math.floor(safeNonNegative(total));
    const size = Math.floor(safeNonNegative(batchSize));
    if (troops === 0 || size === 0) return { count: 0, lastBatch: 0 };
    return {
      count: Math.ceil(troops / size),
      lastBatch: troops % size || size
    };
  }

  function speedupMinutes(counts) {
    return Object.entries(SPEEDUP_MINUTES).reduce((total, [key, minutes]) =>
      Math.min(Number.MAX_SAFE_INTEGER,
        total + Math.floor(safeNonNegative(counts && counts[key])) * minutes), 0);
  }

  function resourceShortage(current, target, inventory) {
    const needed = Math.max(0, safeNonNegative(target) - safeNonNegative(current));
    const missing = Math.max(0, needed - safeNonNegative(inventory));
    return { needed, missing, remaining: Math.max(0, needed - missing) };
  }

  return Object.freeze({
    FORMATIONS,
    SPEEDUP_MINUTES,
    battleDamage,
    battleKills,
    rallyBonusMultiplier,
    healingBatches,
    speedupMinutes,
    resourceShortage
  });
});
