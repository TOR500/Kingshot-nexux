const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const context = vm.createContext({
  window: {},
  document: { getElementById: () => null, addEventListener: () => {} }
});
vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/ocr.js"), "utf8"), context);

test("OCR parses multilingual labels and bounded numeric suffixes", () => {
  const cases = [
    ["infanterie angriff 362,2%", "InfantryAttack", 362.2],
    ["attaque infanterie 363.3%", "InfantryAttack", 363.3],
    ["caballeria ataque 364,4%", "CavalryAttack", 364.4],
    ["serangan kavaleri 368,8%", "CavalryAttack", 368.8],
    ["maximum training capacity 1,200 March Speed 26.7%", "TrainingCapacity", 1200]
  ];
  for (const [text, key, expected] of cases) {
    context.text = text;
    context.key = key;
    assert.equal(vm.runInContext("extractLabeledStats(text, LATIN_STAT_ALIASES)[key]", context), expected);
  }
  for (const [raw, suffix, expected] of [
    ["1.25", "K", 1250], ["2,5", "M", 2500000], ["３,５", "B", 3500000000],
    ["1.234,56", "", 1234.56], ["1,234.56", "", 1234.56]
  ]) {
    context.raw = raw;
    context.suffix = suffix;
    assert.equal(vm.runInContext("parseOcrNumericValue(raw, suffix)", context), expected);
  }
  assert.equal(vm.runInContext('extractOcrNumericTokens("전투력 ٣٦٢,٢%")[0].value', context), 362.2);
});

test("OCR normalizes both translated labels and recognized text", () => {
  for (const [text, label, expected] of [
    ["SÜVARİ SALDIRI 123,4%", "süvari saldırı", 123.4],
    ["ZABOJCZOSC PİECHOTY 45,6%", "zabójczość piechoty", 45.6],
    ["هجوم المشاة ٣٦٢,٢%", "هُجُوم المشاة", 362.2],
    ["歩兵攻撃 １２３,４%", "歩兵攻撃", 123.4],
    ["보병 공격 88.5%", "보병 공격", 88.5]
  ]) {
    context.text = text;
    context.label = label;
    assert.equal(vm.runInContext("extractLabeledStats(text, { stat: [label] }).stat", context), expected);
  }
});
