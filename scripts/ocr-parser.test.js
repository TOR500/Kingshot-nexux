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

test("safe crop excludes system bars only on plausible tall phone screenshots", () => {
  for (const [width, height] of [[390, 844], [1080, 2400], [1170, 2532], [1440, 3200]]) {
    context.width = width;
    context.height = height;
    const crop = vm.runInContext("getOcrSafeCrop(width, height)", context);
    assert.equal(crop.x, 0);
    assert.equal(crop.width, width);
    assert.ok(crop.y > 0);
    assert.ok(crop.height < height - crop.y);
    assert.ok(crop.height > height * 0.9);
    assert.equal(crop.y, Math.round(Math.min(height * 0.055, width * 0.12)));
  }
  for (const [width, height] of [[1280, 800], [800, 1280], [1080, 1920], [100, 2400], [390, 2000]]) {
    context.width = width;
    context.height = height;
    const crop = vm.runInContext("getOcrSafeCrop(width, height)", context);
    assert.equal(crop.y, 0);
    assert.equal(crop.height, height);
  }
  for (const value of ["0", "-1", "NaN", "Infinity"]) {
    assert.throws(() => vm.runInContext(`getOcrSafeCrop(${value}, 844)`, context),
      /INVALID_IMAGE_DIMENSIONS/);
  }
});

test("OCR preprocessing uses the safe source rectangle without changing the original image", async () => {
  const originalLoader = vm.runInContext("loadImageFromBlob", context);
  const image = { width: 390, height: 844 };
  let draw;
  const canvas = { width: 0, height: 0 };
  canvas.getContext = () => ({
    drawImage: (...args) => { draw = args; },
    getImageData: () => ({ data: new Uint8ClampedArray(canvas.width * canvas.height * 4) }),
    putImageData: () => {}
  });

  context.image = image;
  context.document.createElement = () => canvas;
  vm.runInContext("loadImageFromBlob = async () => image", context);
  try {
    await vm.runInContext("preprocessImageForOCR({})", context);
    assert.deepEqual(draw.slice(1), [0, 46, 390, 768, 0, 0, 390, 768]);
    assert.equal(image.height, 844);
    assert.equal(image.width, 390);
    await vm.runInContext("preprocessImageForOCR({}, { safeCrop: false })", context);
    assert.deepEqual(draw.slice(1), [0, 0, 390, 844, 0, 0, 390, 844]);
  } finally {
    context.originalLoader = originalLoader;
    vm.runInContext("loadImageFromBlob = originalLoader", context);
    delete context.document.createElement;
  }
});

test("thumb-zone apply action stays disabled for empty drafts and while OCR is running", () => {
  const originalLookup = context.document.getElementById;
  const apply = { disabled: false };
  context.document.getElementById = id => id === "scanApplyVerified" ? apply : null;
  try {
    for (const [fields, heroes, running, disabled] of [
      [{}, [], false, true],
      [{ audVip: 9 }, [], false, false],
      [{}, [{ name: "Jabel" }], false, false],
      [{}, [{ stars: "4" }], false, false],
      [{ audVip: 9 }, [], true, true],
      [{ unrelated: 9 }, [], false, true]
    ]) {
      context.fields = fields;
      context.heroes = heroes;
      context.running = running;
      vm.runInContext("detectedData = fields; detectedHeroes = heroes; isOcrRunning = running; updateScannerApplyState()", context);
      assert.equal(apply.disabled, disabled);
    }
  } finally {
    context.document.getElementById = originalLookup;
    vm.runInContext("detectedData = {}; detectedHeroes = []; isOcrRunning = false", context);
  }
});

test("changing crop preference preserves corrected values, cleared fields and hero edits", () => {
  const result = JSON.parse(vm.runInContext(`(() => {
    detectedData = { InfantryAttack: 123.4, audVip: 9 };
    correctedDetectedFields = new Set(["InfantryAttack", "audVip", "wTotal"]);
    detectedHeroes = [{ name: "Jabel", stars: "5", gear: "3", weapon: "" }];
    correctedHeroFields = new Set(["Jabel:stars"]);
    const saved = captureScannerCorrections();
    detectedData = { InfantryAttack: 100, audVip: 8, wTotal: 10 };
    detectedStats = { InfantryAttack: 100 };
    detectedHeroes = [{ name: "Jabel", stars: "2", gear: "3", weapon: "" }];
    correctedDetectedFields.clear();
    correctedHeroFields.clear();
    restoreScannerCorrections(saved);
    return JSON.stringify({
      fields: detectedData, stats: detectedStats, heroes: detectedHeroes,
      fieldKeys: [...correctedDetectedFields], heroKeys: [...correctedHeroFields]
    });
  })()`, context));
  assert.equal(result.fields.InfantryAttack, 123.4);
  assert.equal(result.fields.audVip, 9);
  assert.equal(Object.hasOwn(result.fields, "wTotal"), false);
  assert.equal(result.stats.InfantryAttack, 123.4);
  assert.equal(result.heroes[0].stars, "5");
  assert.deepEqual(result.fieldKeys, ["InfantryAttack", "audVip", "wTotal"]);
  assert.deepEqual(result.heroKeys, ["Jabel:stars"]);
  assert.equal(vm.runInContext(`(() => {
    const saved = captureScannerCorrections();
    detectedData.InfantryAttack = 124;
    restoreScannerCorrections(saved);
    return detectedData.InfantryAttack;
  })()`, context), 124);
  assert.deepEqual(JSON.parse(vm.runInContext(`(() => {
    detectedHeroes = [{ name: "Corrected", stars: "5", gear: "3", weapon: "" }];
    correctedHeroFields = new Set(["Corrected:name"]);
    const saved = captureScannerCorrections();
    detectedHeroes = [{ name: "OCR typo", stars: "2", gear: "3", weapon: "" }];
    correctedHeroFields.clear();
    restoreScannerCorrections(saved);
    return JSON.stringify(detectedHeroes.map(hero => hero.name));
  })()`, context)), ["Corrected"]);
});
