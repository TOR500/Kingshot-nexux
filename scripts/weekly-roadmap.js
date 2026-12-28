#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");

// Codzienny architekt UX: tylko mierzalne uproszczenia istniejących ekranów.
const ARCHITECT_LABEL = "auto-ux-architect";
const READY_LABEL = "ready-for-copilot";
const MAX_FIELDS = 4;
const MAX_TEXT = 160;
const MAX_OPEN = 3;
const COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

function parseAttributes(source) {
  const attributes = {};
  for (const [, name, double, single, bare] of source.matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    attributes[name.toLowerCase()] = double ?? single ?? bare ?? "";
  }
  return attributes;
}

const hasClass = (attributes, ...names) => (attributes.class || "").split(/\s+/).some(name => names.includes(name));

function analyzePartial(html, file, translations) {
  const cards = [];
  const stack = [];
  const source = html.replace(/<!--[\s\S]*?-->/g, match => match.replace(/[^\n]/g, ""));
  const tagPattern = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;

  for (const match of source.matchAll(tagPattern)) {
    const [, closing, rawName, rawAttributes] = match;
    const name = rawName.toLowerCase();
    if (closing) {
      const index = stack.map(node => node.name).lastIndexOf(name);
      if (index >= 0) stack.length = index;
      continue;
    }
    const attributes = parseAttributes(rawAttributes);
    let cardIndex = stack.length - 1;
    while (cardIndex >= 0 && !stack[cardIndex].card) cardIndex--;
    let card = cardIndex >= 0 ? stack[cardIndex].card : null;
    let ownCard = null;

    if (hasClass(attributes, "card")) {
      card = ownCard = {
        line: source.slice(0, match.index).split("\n").length,
        id: attributes.id || "", heading: "", fields: [], descriptions: []
      };
      cards.push(card);
    } else if (card) {
      const key = attributes["data-i18n"];
      if (/^h[1-4]$/.test(name) && key && !card.heading) card.heading = key;
      if (key && (name === "p" || hasClass(attributes, "info-box", "description", "calc-description"))) {
        card.descriptions.push(key);
      }
      const collapsed = [...stack.slice(cardIndex + 1), { name, attributes }].some(node =>
        node.name === "details" || "hidden" in node.attributes || hasClass(node.attributes, "hidden"));
      const isField = name === "select" || name === "textarea" ||
        (name === "input" && !["hidden", "button", "submit", "file"].includes(attributes.type));
      if (isField && !collapsed && !("readonly" in attributes)) card.fields.push(attributes.id || name);
    }
    if (!VOID_TAGS.has(name) && !rawAttributes.trim().endsWith("/")) stack.push({ name, attributes, card: ownCard });
  }

  return cards.flatMap(card => {
    const problems = [];
    if (card.fields.length > MAX_FIELDS) {
      problems.push({
        evidence: `${card.fields.length} fields are visible by default (target: ${MAX_FIELDS} or fewer): ${card.fields.map(id => `\`${id}\``).join(", ")}.`,
        action: `Keep 2–${MAX_FIELDS} essential fields visible and move the rest into \`<details class="ux-advanced">\`.`
      });
    }
    if (card.fields.length && !card.descriptions.length) {
      problems.push({
        evidence: "The card has input fields but no localized helper sentence.",
        action: "Add one short plain-language sentence saying what to enter and what the player gets."
      });
    }
    const long = card.descriptions.filter(key => (translations[key] || "").length > MAX_TEXT);
    if (long.length) {
      problems.push({
        evidence: `Helper text exceeds ${MAX_TEXT} characters in English: ${long.map(key => `\`${key}\` (${translations[key].length})`).join(", ")}.`,
        action: "Shorten the helper text to at most two lines on a phone."
      });
    }
    if (!problems.length) return [];
    const anchor = card.id || card.heading || card.fields[0] || card.descriptions[0];
    return [{
      fingerprint: `${file}#${anchor}`,
      file,
      line: card.line,
      name: translations[card.heading] || anchor,
      problems,
      excess: Math.max(0, card.fields.length - MAX_FIELDS)
    }];
  });
}

function collectFindings(root = path.resolve(__dirname, "..")) {
  const translations = JSON.parse(fs.readFileSync(path.join(root, "locales/en.json"), "utf8"));
  return fs.readdirSync(path.join(root, "partials"))
    .filter(name => /^tab-.+\.html$/.test(name))
    .sort()
    .flatMap(name => analyzePartial(fs.readFileSync(path.join(root, "partials", name), "utf8"), `partials/${name}`, translations))
    .sort((a, b) => b.excess - a.excess || b.problems.length - a.problems.length);
}

const marker = finding => `<!-- ux-architect:${finding.fingerprint} -->`;

function buildIssue(finding) {
  return {
    title: `[UX] Simplify "${finding.name}" (${finding.file.replace("partials/", "")})`,
    body: [
      marker(finding),
      "## Evidence",
      `\`${finding.file}\`, line ${finding.line} (static analysis of the default view):`,
      ...finding.problems.map(problem => `- ${problem.evidence}`),
      "",
      "## Simplification",
      ...finding.problems.map(problem => `- [ ] ${problem.action}`),
      "",
      "## Constraints",
      "- Do not add a new calculator, tab or game data; only simplify this existing card.",
      "- Keep calculation results unchanged and all 14 locales in sync.",
      "- Verify at 390×844 and 1280×800 with the existing checks."
    ].join("\n"),
    labels: [ARCHITECT_LABEL, READY_LABEL]
  };
}

function selectFindings(findings, issues, now = Date.now()) {
  const own = issues.filter(issue => !issue.pull_request && issue.user?.login === "github-actions[bot]");
  const slots = Math.max(0, MAX_OPEN - own.filter(issue => issue.state === "open").length);
  return findings.filter(finding => !own.some(issue =>
    issue.body?.includes(marker(finding)) &&
    (issue.state === "open" || issue.state_reason === "not_planned" || now - Date.parse(issue.closed_at) < COOLDOWN_MS)
  )).slice(0, slots);
}

async function publish({ github, context, core, findings }) {
  const { owner, repo } = context.repo;
  for (const [name, color, description] of [
    [ARCHITECT_LABEL, "1d76db", "Evidence-based UX simplification"],
    [READY_LABEL, "0e8a16", "Ready for Copilot remediation"]
  ]) {
    try {
      await github.rest.issues.getLabel({ owner, repo, name });
    } catch (error) {
      if (error.status !== 404) throw error;
      await github.rest.issues.createLabel({ owner, repo, name, color, description });
    }
  }
  const issues = await github.paginate(github.rest.issues.listForRepo, {
    owner, repo, state: "all", labels: ARCHITECT_LABEL, per_page: 100
  });
  const selected = selectFindings(findings, issues);
  for (const finding of selected) {
    const { data } = await github.rest.issues.create({ owner, repo, ...buildIssue(finding) });
    core.info(`Created UX issue #${data.number}.`);
  }
  if (!selected.length) core.info("No new UX simplification issue is needed.");
  return selected.length;
}

if (require.main === module) {
  process.stdout.write(`${JSON.stringify(collectFindings().map(buildIssue), null, 2)}\n`);
}

module.exports = { analyzePartial, buildIssue, collectFindings, publish, selectFindings };
