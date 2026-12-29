#!/usr/bin/env node
"use strict";

const fs = require("node:fs");

const COPILOT_BOT_LOGIN = "copilot-swe-agent[bot]";
const COPILOT_LOGINS = new Set(["copilot", COPILOT_BOT_LOGIN]);
const AUTO_INTEL_LABEL = "auto-intel";
const DEEP_CLEAN_LABEL = "weekly-deep-clean";
const DEEP_CLEAN_MARKER = "<!-- weekly-deep-clean -->";
const DISPATCH_LABELS = new Set(["ready-for-copilot", "bug-live"]);

function hasLabel(issue, name) {
  return (issue.labels || []).some(label =>
    String(typeof label === "string" ? label : label.name).toLowerCase() === name
  );
}

function isPullRequest(issue) {
  return Boolean(issue.pull_request);
}

function isCopilotAssigned(issue) {
  return (issue.assignees || []).some(assignee =>
    COPILOT_LOGINS.has(String(assignee.login || "").toLowerCase())
  );
}

function isEligibleForAutomaticAssignment(issue) {
  return issue.state === "open" &&
    !isPullRequest(issue) &&
    !hasLabel(issue, AUTO_INTEL_LABEL) &&
    !hasLabel(issue, DEEP_CLEAN_LABEL) &&
    !String(issue.body || "").includes(DEEP_CLEAN_MARKER) &&
    [...DISPATCH_LABELS].some(label => hasLabel(issue, label));
}

function isHumanAutoIntelAssignment(issue, event) {
  const sender = event.sender || {};
  const assignee = event.assignee || {};
  const login = String(sender.login || "").toLowerCase();
  return issue.state === "open" &&
    !isPullRequest(issue) &&
    hasLabel(issue, AUTO_INTEL_LABEL) &&
    event.action === "assigned" &&
    isCopilotAssigned(issue) &&
    COPILOT_LOGINS.has(String(assignee.login || "").toLowerCase()) &&
    sender.type === "User" &&
    !login.endsWith("[bot]") &&
    !COPILOT_LOGINS.has(login);
}

function createApi(token, apiUrl = "https://api.github.com", fetchImpl = fetch) {
  const baseUrl = apiUrl.replace(/\/$/, "");
  async function request(path, options = {}) {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      ...options,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + token,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers
      }
    });
    if (!response.ok) {
      throw new Error(`GitHub API ${options.method || "GET"} ${path} returned ${response.status}.`);
    }
    return response.status === 204 ? null : response.json();
  }

  return {
    getIssue: (repository, number) => request(`/repos/${repository}/issues/${number}`),
    listIssues: (repository, page) =>
      request(`/repos/${repository}/issues?state=open&per_page=100&page=${page}`),
    listComments: (repository, number) =>
      request(`/repos/${repository}/issues/${number}/comments?per_page=100`),
    assignCopilot: (repository, number) => request(`/repos/${repository}/issues/${number}/assignees`, {
      method: "POST",
      body: JSON.stringify({ assignees: [COPILOT_BOT_LOGIN] })
    }),
    createComment: (repository, number, body) => request(`/repos/${repository}/issues/${number}/comments`, {
      method: "POST",
      body: JSON.stringify({ body })
    })
  };
}

async function commentOnce(api, repository, issue, text) {
  const marker = `<!-- auto-dispatch-issues:${issue.number} -->`;
  const comments = await api.listComments(repository, issue.number);
  if (comments.some(comment => String(comment.body || "").includes(marker))) return false;
  await api.createComment(repository, issue.number, `${marker}\n${text}`);
  return true;
}

async function processIssue(api, repository, issue, event = {}) {
  if (isHumanAutoIntelAssignment(issue, event)) {
    const added = await commentOnce(
      api,
      repository,
      issue,
      "Human assignment to Copilot detected. Automated dispatch and scheduled assignment are disabled for issues labeled `auto-intel`."
    );
    return { action: added ? "acknowledged-human-auto-intel-assignment" : "already-acknowledged" };
  }

  if (!isEligibleForAutomaticAssignment(issue)) return { action: "ignored" };

  if (!isCopilotAssigned(issue)) {
    await api.assignCopilot(repository, issue.number);
    const refreshedIssue = await api.getIssue(repository, issue.number);
    if (!isCopilotAssigned(refreshedIssue)) {
      throw new Error("The GitHub API did not confirm Copilot was assigned; no dispatch confirmation was posted.");
    }
    issue = refreshedIssue;
  }
  const added = await commentOnce(
    api,
    repository,
    issue,
    "GitHub confirmed the Copilot assignment for this eligible issue. Changes remain subject to the repository's normal checks and review safeguards."
  );
  return { action: added ? "dispatched" : "already-dispatched" };
}

async function run({ api, repository, eventName, payload }) {
  if (eventName === "issues") {
    if (!payload.issue || payload.issue.pull_request) return;
    const issue = await api.getIssue(repository, payload.issue.number);
    await processIssue(api, repository, issue, {
      action: payload.action,
      assignee: payload.assignee,
      sender: payload.sender
    });
    return;
  }

  if (!["schedule", "workflow_dispatch"].includes(eventName)) return;
  for (let page = 1; ; page += 1) {
    const issues = await api.listIssues(repository, page);
    for (const issue of issues) {
      if (!issue.pull_request) await processIssue(api, repository, issue);
    }
    if (issues.length < 100) break;
  }
}

async function main() {
  const token = process.env.COPILOT_PAT || process.env.GITHUB_TOKEN;
  if (!token) throw new Error("No issue-dispatch token is available.");
  if (!process.env.GITHUB_REPOSITORY || !process.env.GITHUB_EVENT_PATH) {
    throw new Error("GitHub repository and event metadata are required.");
  }
  const payload = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  await run({
    api: createApi(token, process.env.GITHUB_API_URL),
    repository: process.env.GITHUB_REPOSITORY,
    eventName: process.env.GITHUB_EVENT_NAME,
    payload
  });
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  hasLabel,
  createApi,
  isCopilotAssigned,
  isEligibleForAutomaticAssignment,
  isHumanAutoIntelAssignment,
  processIssue,
  run
};
