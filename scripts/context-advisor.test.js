const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const window = {};
const document = { readyState: "loading", addEventListener() {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../js/unified-advisor.js"), "utf8"),
  { window, document });
const advisor = window.UnifiedAdvisor;
const snapshot = fields => ({ version: 1, verified: true, demo: false, fields, heroes: [] });

test("calculator context chooses a documented mode without new calculators", () => {
  assert.equal(advisor.calculatorIds.length, 21);
  assert.equal(advisor.resolveMode("bearOut"), "bear");
  assert.equal(advisor.resolveMode("raidSyncOut"), "rally");
  assert.equal(advisor.resolveMode("marchOut", "def"), "garrison");
  assert.equal(advisor.resolveMode("marchOut", "bear_pure"), "bear");
  assert.equal(advisor.resolveMode("simOut"), "field");
  assert.equal(advisor.resolveMode("unknown"), "field");
});

test("observation compares only finite values of the same combat stat", () => {
  const result = advisor.compareCombatStats({
    InfantryAttack: 40, CavalryAttack: 70, ArcherDefense: 9999,
    ArcherAttack: Infinity, InfantryDefense: -1
  });
  assert.equal(result.lower.key, "InfantryAttack");
  assert.equal(result.higher.key, "CavalryAttack");
  assert.equal(advisor.compareCombatStats({ InfantryAttack: 50, ArcherDefense: 100 }), null);
  assert.equal(advisor.compareCombatStats({ InfantryAttack: 0, CavalryAttack: 0 }), null);
  assert.equal(advisor.compareCombatStats({ InfantryAttack: "1", CavalryAttack: 3 }), null);
});

test("observation chooses the largest same-stat spread and uses mode preference only for ties", () => {
  const fields = {
    InfantryAttack: 50, CavalryAttack: 60,
    InfantryDefense: 20, ArcherDefense: 90,
    InfantryHealth: 80, ArcherHealth: 150,
    InfantryLethality: 30, ArcherLethality: 100
  };
  assert.equal(advisor.compareCombatStats(fields, "field").lower.key, "InfantryDefense");
  assert.equal(advisor.compareCombatStats(fields, "garrison").lower.key, "InfantryDefense");
  assert.equal(advisor.compareCombatStats(fields, "bear").lower.key, "InfantryLethality");
  assert.equal(advisor.compareCombatStats(fields, "rally").lower.key, "InfantryLethality");
  assert.equal(advisor.compareCombatStats({ ...fields, CavalryAttack: 130 }, "garrison").lower.key, "InfantryAttack");
});

test("small finite changes remain distinguishable in formatted observations", () => {
  const [before, after] = advisor.formatCombatPair(1e-30, 2e-30, "en");
  assert.notEqual(before, after);
});

test("snapshot deltas require verified non-demo snapshots and comparable numeric values", () => {
  const before = snapshot({ InfantryAttack: 100, ArcherAttack: 60, CavalryHealth: 50 });
  const after = snapshot({ InfantryAttack: 120, ArcherAttack: NaN, CavalryHealth: 50, InfantryDefense: 10 });
  const changes = advisor.snapshotDelta(before, after);
  assert.equal(changes.changes.length, 1);
  assert.equal(changes.changes[0].key, "InfantryAttack");
  assert.equal(changes.changes[0].from, 100);
  assert.equal(changes.changes[0].to, 120);
  assert.equal(changes.compared, 2);
  assert.equal(advisor.snapshotDelta({ ...before, demo: true }, after), null);
  assert.equal(advisor.snapshotDelta({ ...before, verified: false }, after), null);
  assert.equal(advisor.snapshotDelta({ ...before, draft: true }, after), null);
  assert.equal(advisor.snapshotDelta(before, { ...after, demo: undefined }), null);
  assert.equal(advisor.snapshotDelta(before, null), null);
});

test("snapshot deltas include matching verified hero levels without guessing missing data", () => {
  const before = { ...snapshot({}), heroes: [{ name: "Jabel", stars: "3", gear: "", weapon: "1" }] };
  const after = { ...snapshot({}), heroes: [{ name: "jabel", stars: "4", gear: "20", weapon: "99" }] };
  const result = advisor.snapshotDelta(before, after);
  assert.equal(result.compared, 1);
  assert.equal(result.heroChanges.length, 1);
  assert.equal(result.heroChanges[0].field, "stars");
  assert.equal(result.heroChanges[0].from, "3");
  assert.equal(result.heroChanges[0].to, "4");
});

test("delta summary picks one change and reports count, unchanged, and missing evidence", () => {
  const before = { ...snapshot({ InfantryAttack: 10, ArcherAttack: 20 }),
    heroes: [{ name: "Jabel", stars: "3" }] };
  const after = { ...snapshot({ InfantryAttack: 11, ArcherAttack: 25 }),
    heroes: [{ name: "Jabel", stars: "4" }] };
  const changed = advisor.describeDelta(advisor.snapshotDelta(before, after));
  assert.equal(changed.state, "changed");
  assert.equal(changed.count, 3);
  assert.equal(changed.change.key, "InfantryAttack");
  assert.equal(changed.hero, false);
  const heroOnly = advisor.describeDelta(advisor.snapshotDelta(
    { ...snapshot({}), heroes: before.heroes }, { ...snapshot({}), heroes: after.heroes }));
  assert.equal(heroOnly.count, 1);
  assert.equal(heroOnly.hero, true);
  assert.equal(heroOnly.change.field, "stars");
  assert.equal(advisor.describeDelta(advisor.snapshotDelta(before, before)).state, "unchanged");
  assert.equal(advisor.describeDelta(advisor.snapshotDelta(snapshot({}), snapshot({}))).state, "missing");
});
