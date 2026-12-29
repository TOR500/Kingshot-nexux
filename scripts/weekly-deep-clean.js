"use strict";

const MARKER = "<!-- weekly-deep-clean -->";
const LABELS = ["weekly-deep-clean", "ready-for-copilot"];
const AUDITS = {
  i18n: "Translation parity",
  math: "Game mathematics",
  performance: "Performance and asset hygiene",
  visual: "Visual layout and contrast",
  playwright: "Playwright behavioral and visual tests",
  ux: "Rendered UX clarity"
};

async function publish({ github, context, outcomes }) {
  const entries = Object.entries(AUDITS).map(([key, title]) => [title, outcomes[key]]);
  if (entries.some(([, status]) => !["success", "failure"].includes(status))) {
    throw new Error("All audit outcomes are required.");
  }
  const failed = entries.filter(([, status]) => status === "failure");
  if (!failed.length) return "no-failures";

  const repo = context.repo;
  const issues = await github.paginate(github.rest.issues.listForRepo, {
    ...repo, state: "open", per_page: 100
  });
  const existing = issues.find(issue =>
    !issue.pull_request &&
    issue.user?.login === "github-actions[bot]" &&
    String(issue.body || "").includes(MARKER)
  );
  const runUrl = `${context.serverUrl}/${repo.owner}/${repo.repo}/actions/runs/${context.runId}`;
  const body = [
    MARKER,
    "The weekly audits reported failures. Review the workflow run before making changes.",
    "",
    ...failed.map(([title]) => `- ${title}`),
    "",
    `[View workflow run](${runUrl})`,
    "",
    "Human assignment is required; this issue must not be automatically dispatched."
  ].join("\n");
  for (const name of LABELS) {
    try {
      await github.rest.issues.getLabel({ ...repo, name });
    } catch (error) {
      if (error.status !== 404) throw error;
      try {
        await github.rest.issues.createLabel({ ...repo, name, color: "7057ff" });
      } catch (createError) {
        if (createError.status !== 422) throw createError;
        await github.rest.issues.getLabel({ ...repo, name });
      }
    }
  }
  const fields = { ...repo, title: "Weekly deep clean: audit failures", body, labels: LABELS };
  if (existing) {
    await github.rest.issues.update({ ...fields, issue_number: existing.number, labels: [
      ...new Set([...(existing.labels || []).map(label => typeof label === "string" ? label : label.name), ...LABELS])
    ] });
    return "updated";
  }
  await github.rest.issues.create(fields);
  return "created";
}

module.exports = { publish };
