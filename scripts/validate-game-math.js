#!/usr/bin/env node
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const math = require("../js/game-math.js");

const mechanics = fs.readFileSync(path.join(__dirname, "../docs/kingshot-mechanics.md"), "utf8");

assert.match(mechanics, /Kills\s*=\s*sqrt\(Troops\)\s*\*\s*\(\(Attack\s*\*\s*Lethality\)\s*\/\s*\(EnemyDefense\s*\*\s*EnemyHealth\)\)\s*\*\s*SkillMod/);
assert.equal(math.battleDamage(400, 10, 2), 400);
assert.equal(math.battleKills(400, 10, 2, 5, 4, 3), 60);
assert.equal(math.battleKills(-1, 10, 2, 5, 4), 0);
assert.deepEqual(math.FORMATIONS.bear, [10, 10, 80]);
assert.deepEqual(math.FORMATIONS.pvp, [50, 20, 30]);
assert.deepEqual(math.FORMATIONS.garrison, [60, 20, 20]);
assert.match(mechanics, /Scenariusze A\/B pochodzą z wyników tego samego/);
assert.match(mechanics, /nie gwarantowaną kontrą ani prognozą strat/);
for (const formation of [math.FORMATIONS.pvp, math.FORMATIONS.garrison]) {
  assert.equal(formation.reduce((sum, value) => sum + value, 0), 100);
  assert.ok(formation.every(value => Number.isFinite(value) && value >= 0));
}
assert.match(mechanics, /maks\.\s*4 joinerów/);
assert.equal(math.rallyBonusMultiplier([
  { type: "lethality", bonus: 0.25 },
  { type: "lethality", bonus: 0.25 },
  { type: "attack", bonus: 0.25 },
  { type: "attack", bonus: 0.25 },
  { type: "ignored", bonus: 9 }
]), 2.25);
assert.equal(math.rallyBonusMultiplier(Array.from({ length: 4 }, () =>
  ({ type: "lethality", bonus: 0.25 }))), 2);
assert.deepEqual(math.healingBatches(10000, 3000), { count: 4, lastBatch: 1000 });
assert.deepEqual(math.healingBatches(0, 0), { count: 0, lastBatch: 0 });
assert.equal(math.speedupMinutes({ m1: 1, m5: 1, h1: 1, h3: 1, h8: 1, h24: 1 }), 2166);
assert.equal(math.speedupMinutes({ h24: Number.MAX_VALUE }), Number.MAX_SAFE_INTEGER);
assert.deepEqual(math.resourceShortage(500, 900, 250), {
  needed: 400,
  missing: 150,
  remaining: 250
});
assert.deepEqual(math.resourceShortage("invalid", -10, NaN), {
  needed: 0,
  missing: 0,
  remaining: 0
});

console.log("Game math validation passed.");
