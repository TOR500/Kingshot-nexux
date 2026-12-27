#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const intel = fs.readFileSync(path.join(root, "docs/live-intel.md"), "utf8");
const audit = fs.readFileSync(path.join(root, "docs/competitive-audit.md"), "utf8");
const configSource = fs.readFileSync(path.join(root, "js/calc-configs.js"), "utf8");
const sandbox = { window: {}, document: {} };
vm.runInNewContext(configSource, sandbox, { timeout: 1000 });
const calculatorNames = Object.keys(sandbox.window.CALC_CONFIGS || {});
if (calculatorNames.length === 0) throw new Error("No calculator configs found for roadmap evidence.");

const latestScan = intel.match(/^## Scan .+$/m)?.[0] || "No dated scan is recorded.";
const latestScanIndex = intel.indexOf(latestScan);
const latestSection = latestScanIndex >= 0 ?
  intel.slice(latestScanIndex + latestScan.length).split(/^## Scan /m)[0] : intel;
const signals = [...latestSection.matchAll(/^\s*-\s+\*\*(.+?)\*\*\s+\[P(\d+)\]\s+—\s+sygnałów:\s*(\d+)/gm)]
  .map(([, topic, priority, count]) => `${topic} (P${priority}: ${count})`);
const opportunitySection = audit.split(/^## Roadmap opportunities\s*$/m)[1] || "";
const opportunities = [...opportunitySection.matchAll(/^- \*\*(.+?):\*\* (.+)$/gm)]
  .map(([, title, detail]) => ({ title, detail }));
if (opportunities.length < 3) throw new Error("The competitive audit must provide three roadmap opportunities.");

const evidence = [
  `- Latest intel entry: ${latestScan.replace(/^## Scan /, "")}`,
  `- Intel signals detected: ${signals.length ? signals.join("; ") : "none parsed; verify source coverage before changing game data"}`,
  `- Configured calculators: ${calculatorNames.join(", ")}`
].join("\n");

const acceptanceCriteria = [
  [
    "Keep the OCR runtime lazy and never cache uploaded images.",
    "When offline or a CDN is unavailable, show a localized retryable state instead of an uncaught error.",
    "Add Playwright coverage for both successful loading and the unavailable-network path."
  ],
  [
    "Use only player-entered or documented in-game values; do not surface defaults as real account data.",
    "Clearly identify estimates and show missing inputs instead of producing misleading totals.",
    "Add deterministic boundary tests for empty, invalid, and zero values."
  ],
  [
    "Display scan timestamp, checked sources, and observed signal count.",
    "Represent zero signals as “not found in this scan,” not proof that a game change does not exist.",
    "Require a cited source before changing mechanics or calculator rates."
  ]
];

const body = [
  "# Weekly player feature roadmap",
  "",
  "Generated from the current repository evidence. These are proposals for human review; this workflow does not implement features or trigger other workflows.",
  "",
  "## Evidence snapshot",
  evidence,
  "",
  ...opportunities.flatMap((opportunity, index) => [
    `## ${index + 1}. ${opportunity.title}`,
    "",
    opportunity.detail,
    "",
    `**Acceptance criteria**`,
    ...acceptanceCriteria[index].map(item => `- [ ] ${item}`),
    "",
    `**Source files:** \`docs/live-intel.md\`, \`docs/competitive-audit.md\`, \`js/calc-configs.js\``,
    ""
  ])
].join("\n");

process.stdout.write(body);
