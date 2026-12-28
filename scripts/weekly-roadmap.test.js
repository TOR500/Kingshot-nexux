"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { analyzePartial, buildIssue, selectFindings } = require("./weekly-roadmap");

const inputs = count => Array.from({ length: count }, (_, i) => `<input id="f${i}">`).join("");
const card = body => `<div class="card"><h2 data-i18n="title">T</h2>${body}</div>`;
const analyze = html => analyzePartial(html, "partials/tab-x.html", { title: "Card", hint: "Short." });

test("flags only crowded or unexplained default views", () => {
  const [finding] = analyze(card(inputs(5)));
  assert.equal(finding.problems.length, 2);
  assert.deepEqual(analyze(card(`<p data-i18n="hint">x</p>${inputs(4)}<details>${inputs(6)}</details><div class="hidden">${inputs(2)}</div>`)), []);
});

test("issues are ready for Copilot and never auto-intel", () => {
  assert.deepEqual(buildIssue(analyze(card(inputs(5)))[0]).labels, ["auto-ux-architect", "ready-for-copilot"]);
});

test("does not repeat open, rejected or recently closed findings", () => {
  const findings = analyze(card(inputs(5)));
  const issue = extra => ({ user: { login: "github-actions[bot]" }, body: buildIssue(findings[0]).body, state: "closed", closed_at: "2026-01-01T00:00:00Z", ...extra });
  const now = Date.parse("2026-02-01T00:00:00Z");
  assert.equal(selectFindings(findings, [issue({ state: "open" })], now).length, 0);
  assert.equal(selectFindings(findings, [issue({ state_reason: "not_planned" })], now).length, 0);
  assert.equal(selectFindings(findings, [issue({ closed_at: "2026-01-30T00:00:00Z" })], now).length, 0);
  assert.equal(selectFindings(findings, [issue()], now).length, 1);
});
