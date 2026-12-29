"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  MAX_ASSET_BYTES,
  MAX_SOURCE_BYTES,
  auditSources
} = require("./audit-performance-hygiene");

const js = (source, file = "js/sample.js") => ({ path: file, source });
const css = (source, file = "css/sample.css") => ({ path: file, source });
const html = (source, file = "partials/sample.html") => ({ path: file, source });

test("passes clean assets and ignores commented CSS imports and XHR", () => {
  const result = auditSources({
    javascriptFiles: [js("/* new XMLHttpRequest(); xhr.open('GET', '/data', false); */")],
    stylesheetFiles: [css("/* @import 'legacy.css'; */\n.card { color: white; }")],
    serviceWorkerSource: 'const CACHE_NAME = "doa-nexus-static-v25";',
    applicationSource: 'const ASSET_VERSION = "25";'
  });

  assert.deepEqual(result.findings, []);
});

test("reports CSS imports with the source line and a remediation", () => {
  const { findings } = auditSources({
    stylesheetFiles: [css("body { color: white; }\n@import url('theme.css');")]
  });

  assert.equal(findings.length, 1);
  assert.equal(findings[0].line, 2);
  assert.match(findings[0].message, /link element|combine the stylesheet/);
});

test("reports synchronous XHR but allows asynchronous XHR and commented examples", () => {
  const result = auditSources({
    javascriptFiles: [js([
      "const xhr = new XMLHttpRequest();",
      "// 👁️ xhr.open('GET', '/comment', false);",
      "xhr.open('GET', '/data', false);",
      "xhr.open('GET', '/async', true);"
    ].join("\n"))]
  });

  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].line, 3);
  assert.match(result.findings[0].message, /blocks the main thread/);
});

test("enforces source and non-code asset budgets strictly above their limits", () => {
  const atLimit = auditSources({
    javascriptFiles: [js("x".repeat(MAX_SOURCE_BYTES))],
    assetFiles: [{ path: "assets/logo.png", extension: ".png", sizeBytes: MAX_ASSET_BYTES[".png"] }]
  });
  const overLimit = auditSources({
    javascriptFiles: [js("x".repeat(MAX_SOURCE_BYTES + 1))],
    assetFiles: [{ path: "assets/logo.png", extension: ".png", sizeBytes: MAX_ASSET_BYTES[".png"] + 1 }]
  });

  assert.deepEqual(atLimit.findings, []);
  assert.equal(overLimit.findings.length, 2);
  assert.ok(overLimit.findings.some(finding => finding.file === "assets/logo.png"));
});

test("reports likely icon-only buttons and console.error calls as non-blocking review notes", () => {
  const result = auditSources({
    javascriptFiles: [
      js("console.error('Recoverable error');"),
      js('document.getElementById("dynamicLabel").textContent = "Help";', "js/app.js")
    ],
    htmlFiles: [html('<button class="eye-btn">👁️</button><button aria-label="Close">✕</button><button id="dynamicLabel">?</button>')]
  });

  assert.deepEqual(result.findings, []);
  assert.ok(result.advisories.some(item => /console\.error/.test(item.message)));
  assert.ok(result.advisories.some(item => /icon-only/.test(item.message)));
  assert.equal(result.advisories.filter(item => /icon-only/.test(item.message)).length, 1);
});

test("reports candidate unused CSS and functions without failing on static heuristics", () => {
  const result = auditSources({
    javascriptFiles: [js("function unusedHelper() { return true; }")],
    stylesheetFiles: [css(".used { color: white; }\n.orphan { display: block; }")],
    htmlFiles: [html('<div class="used"></div>')]
  });

  assert.deepEqual(result.findings, []);
  assert.ok(result.advisories.some(item => /possible unused CSS classes.*orphan/.test(item.message)));
  assert.ok(result.advisories.some(item => /possible unused function declarations.*unusedHelper/.test(item.message)));
});

test("reports service-worker and app asset version differences for review", () => {
  const aligned = auditSources({
    serviceWorkerSource: 'const CACHE_NAME = "doa-nexus-static-v25";',
    applicationSource: 'const ASSET_VERSION = "25";'
  });
  const mismatched = auditSources({
    serviceWorkerSource: 'const CACHE_NAME = "doa-nexus-static-v25";',
    applicationSource: 'const ASSET_VERSION = "23";'
  });

  assert.deepEqual(aligned.findings, []);
  assert.deepEqual(aligned.advisories, []);
  assert.deepEqual(mismatched.findings, []);
  assert.equal(mismatched.advisories.length, 1);
  assert.match(mismatched.advisories[0].message, /differs from app ASSET_VERSION/);
});
