#!/usr/bin/env node
"use strict";

const fs = require("node:fs");

const CHECK_WORKFLOW_NAME = "Check site";
const CHECK_WORKFLOW_PATH = ".github/workflows/check-site.yml";
const PR_EVENT_ACTIONS = new Set(["opened", "synchronize", "ready_for_review"]);
const VALIDATION_FILES = new Set([
  "package.json", "package-lock.json", "npm-shrinkwrap.json", ".npmrc", "playwright.config.js"
]);

function isValidationInput(name) {
  return VALIDATION_FILES.has(name) ||
    [".github/workflows/", "scripts/", "tests/"].some(prefix => name.startsWith(prefix));
}

function isCopilotPullRequest(pullRequest, repository) {
  const [repositoryOwner] = String(repository || "").split("/");
  const headRepository = pullRequest.head?.repo?.full_name?.toLowerCase();
  const baseRepository = pullRequest.base?.repo?.full_name?.toLowerCase();
  const trustedRepository = String(repository || "").toLowerCase();
  const author = String(pullRequest.user?.login || "").toLowerCase();
  const copilotBot = author === "copilot" && pullRequest.user?.type === "Bot";
  const ownerAuthoredCopilotBranch = author === repositoryOwner.toLowerCase() &&
    String(pullRequest.head?.ref || "").toLowerCase().startsWith("copilot/");
  return Boolean(trustedRepository &&
    headRepository === trustedRepository &&
    baseRepository === trustedRepository &&
    (copilotBot || ownerAuthoredCopilotBranch));
}

function linkedPullRequest(run, number) {
  return (run.pull_requests || []).find(pullRequest => Number(pullRequest.number) === Number(number));
}

function hasExactHeadAndBase(run, pullRequest) {
  const link = linkedPullRequest(run, pullRequest.number);
  return Boolean(link &&
    link.head?.sha &&
    link.base?.sha &&
    link.head.sha === pullRequest.head?.sha &&
    link.base.sha === pullRequest.base?.sha);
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
    getWorkflow: (repository, id) => request(`/repos/${repository}/actions/workflows/${id}`),
    getWorkflowRun: (repository, id) => request(`/repos/${repository}/actions/runs/${id}`),
    listWorkflows: (repository, page) =>
      request(`/repos/${repository}/actions/workflows?per_page=100&page=${page}`),
    listWorkflowRuns: (repository, workflowId, branch, page) =>
      request(`/repos/${repository}/actions/workflows/${workflowId}/runs?branch=${encodeURIComponent(branch)}&event=pull_request&per_page=100&page=${page}`),
    getPullRequest: (repository, number) => request(`/repos/${repository}/pulls/${number}`),
    listPullRequestFiles: (repository, number, page) =>
      request(`/repos/${repository}/pulls/${number}/files?per_page=100&page=${page}`),
    updatePullRequest: (repository, number, body) => request(`/repos/${repository}/pulls/${number}`, {
      method: "PATCH",
      body: JSON.stringify(body)
    }),
    markPullRequestReady: async nodeId => {
      const result = await request("/graphql", {
        method: "POST",
        body: JSON.stringify({
          query: "mutation($pullRequestId: ID!) { markPullRequestReadyForReview(input: {pullRequestId: $pullRequestId}) { pullRequest { isDraft } } }",
          variables: { pullRequestId: nodeId }
        })
      });
      if (result.errors?.length || result.data?.markPullRequestReadyForReview?.pullRequest?.isDraft !== false) {
        throw new Error("GitHub did not confirm the pull request was marked ready.");
      }
      return result;
    },
    listComments: (repository, number, page = 1) =>
      request(`/repos/${repository}/issues/${number}/comments?per_page=100&page=${page}`),
    createComment: (repository, number, body) => request(`/repos/${repository}/issues/${number}/comments`, {
      method: "POST",
      body: JSON.stringify({ body })
    }),
    mergePullRequest: (repository, number, body) => request(`/repos/${repository}/pulls/${number}/merge`, {
      method: "PUT",
      body: JSON.stringify(body)
    }),
    deleteBranch: (repository, branch) => request(`/repos/${repository}/git/refs/heads/${encodeURIComponent(branch)}`, {
      method: "DELETE"
    })
  };
}

function parseRepository(value) {
  const [owner, repo, extra] = String(value || "").split("/");
  if (!owner || !repo || extra) throw new Error("GITHUB_REPOSITORY must use owner/repository format.");
  return { owner, repo };
}

async function listAssociatedRuns(api, repository, workflowId, pullRequest) {
  const runs = [];
  for (let page = 1; page <= 10; page += 1) {
    const response = await api.listWorkflowRuns(repository, workflowId, pullRequest.head.ref, page);
    const pageRuns = response.workflow_runs || [];
    runs.push(...pageRuns);
    if (pageRuns.length < 100) break;
  }
  return runs
    .filter(run => run.event === "pull_request" && hasExactHeadAndBase(run, pullRequest))
    .sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at));
}

function runUrl(run, serverUrl, repository) {
  const id = Number(run.id);
  if (!Number.isSafeInteger(id) || id <= 0) return "";
  return `${String(serverUrl || "https://github.com").replace(/\/$/, "")}/${repository}/actions/runs/${id}`;
}

async function addFailureComment(api, repository, pullRequest, run, serverUrl) {
  const marker = `<!-- check-site-failure:${run.id}:${pullRequest.head.sha} -->`;
  const comments = await api.listComments(repository, pullRequest.number);
  if (comments.some(comment => String(comment.body || "").includes(marker))) return;
  const url = runUrl(run, serverUrl, repository);
  const body = [
    `@copilot Check site failed for the current pull request head \`${pullRequest.head.sha}\`.`,
    "",
    "Review the workflow run and fix the failing checks:",
    url ? `[Open the sanitized workflow-run reference](${url})` : "Open the matching Check site run from Actions.",
    "",
    marker
  ].join("\n");
  await api.createComment(repository, pullRequest.number, body);
}

async function addWorkflowBlockedComment(api, repository, pullRequest) {
  const marker = `<!-- workflow-auto-merge-blocked:${pullRequest.head.sha} -->`;
  for (let page = 1; page <= 30; page++) {
    const comments = await api.listComments(repository, pullRequest.number, page);
    if (!Array.isArray(comments) || comments.some(comment => String(comment.body || "").includes(marker))) return;
    if (comments.length < 100) {
      await api.createComment(repository, pullRequest.number, [
        "Repository owner: auto-merge is blocked because this pull request changes a workflow file. Please review and merge it manually.",
        "",
        marker
      ].join("\n"));
      return;
    }
  }
}

async function mergeCurrentPullRequest(api, repository, pullRequest, run) {
  let current = await api.getPullRequest(repository, pullRequest.number);
  if (current.state !== "open" ||
      !isCopilotPullRequest(current, repository) ||
      current.head.sha !== pullRequest.head.sha ||
      current.base.sha !== pullRequest.base.sha ||
      !hasExactHeadAndBase(run, current) ||
      current.mergeable !== true ||
      current.mergeable_state !== "clean") return false;

  if (!Number.isInteger(current.changed_files) || current.changed_files < 1 ||
      current.changed_files > 3000) return false;
  let count = 0;
  let validationChanged = false;
  let workflowChanged = false;
  for (let page = 1; count < current.changed_files; page++) {
    const files = await api.listPullRequestFiles(repository, current.number, page);
    if (!Array.isArray(files) || files.length === 0 || files.length > 100) return false;
    for (const file of files) {
      if (!file || typeof file.filename !== "string" || !file.filename ||
          typeof file.status !== "string" || !file.status ||
          (file.status === "renamed" &&
            (typeof file.previous_filename !== "string" || !file.previous_filename))) return false;
      const names = [file.filename, file.previous_filename].filter(name => typeof name === "string");
      validationChanged ||= names.some(isValidationInput);
      workflowChanged ||= names.some(name => name.startsWith(".github/workflows/"));
    }
    count += files.length;
    if (count > current.changed_files) return false;
  }
  current = await api.getPullRequest(repository, pullRequest.number);
  if (current.state !== "open" ||
      !isCopilotPullRequest(current, repository) ||
      current.head.sha !== pullRequest.head.sha ||
      current.base.sha !== pullRequest.base.sha ||
      current.changed_files !== count ||
      !hasExactHeadAndBase(run, current) ||
      current.mergeable !== true ||
      current.mergeable_state !== "clean") return false;

  if (workflowChanged) await addWorkflowBlockedComment(api, repository, current);
  if (validationChanged) return false;

  // The merge endpoint enforces required checks and branch protection; never request admin bypass.
  const merged = await api.mergePullRequest(repository, current.number, {
    sha: current.head.sha,
    merge_method: "squash"
  });
  if (merged.merged && current.head.repo?.full_name === repository) {
    await api.deleteBranch(repository, current.head.ref);
  }
  return Boolean(merged.merged);
}

async function handlePullRequestEvent(api, repository, event) {
  const pullRequest = event.pull_request;
  if (!pullRequest || !PR_EVENT_ACTIONS.has(event.action) ||
      !isCopilotPullRequest(pullRequest, repository)) return;
  if (pullRequest.draft && pullRequest.state === "open" && pullRequest.node_id) {
    await api.markPullRequestReady(pullRequest.node_id);
  }
}

async function handleWorkflowRun(api, repository, event, environment = {}) {
  const incomingRun = event.workflow_run;
  if (!incomingRun || incomingRun.name !== CHECK_WORKFLOW_NAME || incomingRun.event !== "pull_request") return;
  if (!["success", "failure"].includes(incomingRun.conclusion) || incomingRun.status !== "completed") return;

  const workflowId = Number(incomingRun.workflow_id);
  const runId = Number(incomingRun.id);
  if (!Number.isSafeInteger(workflowId) || workflowId <= 0 || !Number.isSafeInteger(runId) || runId <= 0) return;

  const workflow = await api.getWorkflow(repository, workflowId);
  if (workflow.name !== CHECK_WORKFLOW_NAME || workflow.path !== CHECK_WORKFLOW_PATH) return;
  const run = await api.getWorkflowRun(repository, runId);
  if (run.id !== runId || run.workflow_id !== workflowId ||
      run.name !== CHECK_WORKFLOW_NAME || run.event !== "pull_request" ||
      run.status !== "completed" || run.conclusion !== incomingRun.conclusion) return;

  const linkedPulls = run.pull_requests || [];
  for (const linked of linkedPulls) {
    const number = Number(linked.number);
    if (!Number.isSafeInteger(number) || number <= 0) continue;
    const pullRequest = await api.getPullRequest(repository, number);
    if (pullRequest.state !== "open" ||
        !isCopilotPullRequest(pullRequest, repository) ||
        !hasExactHeadAndBase(run, pullRequest)) continue;

    const latestRuns = await listAssociatedRuns(api, repository, workflowId, pullRequest);
    const latestRun = latestRuns[0];
    if (!latestRun || latestRun.id !== runId || latestRun.status !== "completed") continue;

    if (run.conclusion === "failure") {
      await addFailureComment(api, repository, pullRequest, run, environment.serverUrl);
      continue;
    }

    if (run.conclusion !== "success") continue;
    await mergeCurrentPullRequest(api, repository, pullRequest, run);
  }
}

async function handleCheckSuite(api, repository, event) {
  const suite = event.check_suite;
  if (!suite || suite.status !== "completed" || suite.conclusion !== "success") return;

  const workflows = [];
  for (let page = 1; page <= 10; page += 1) {
    const response = await api.listWorkflows(repository, page);
    const pageWorkflows = response.workflows || [];
    workflows.push(...pageWorkflows);
    if (pageWorkflows.length < 100) break;
  }
  const workflow = workflows.find(item =>
    item.name === CHECK_WORKFLOW_NAME &&
    item.path === CHECK_WORKFLOW_PATH &&
    item.state === "active"
  );
  if (!workflow) return;

  for (const linked of suite.pull_requests || []) {
    const number = Number(linked.number);
    if (!Number.isSafeInteger(number) || number <= 0) continue;
    const pullRequest = await api.getPullRequest(repository, number);
    if (pullRequest.state !== "open" ||
        !isCopilotPullRequest(pullRequest, repository) ||
        !hasExactHeadAndBase(suite, pullRequest)) continue;
    const latestRuns = await listAssociatedRuns(api, repository, workflow.id, pullRequest);
    const latestRun = latestRuns[0];
    if (!latestRun ||
        latestRun.status !== "completed" ||
        latestRun.conclusion !== "success" ||
        latestRun.head_sha !== suite.head_sha) continue;
    await mergeCurrentPullRequest(api, repository, pullRequest, latestRun);
  }
}

async function run({ api, repository, eventName, payload, serverUrl }) {
  if (eventName === "pull_request") {
    await handlePullRequestEvent(api, repository, payload);
    return;
  }
  if (eventName === "check_suite" && payload.action === "completed") {
    await handleCheckSuite(api, repository, payload);
    return;
  }
  if (eventName !== "workflow_run" || payload.action !== "completed") return;
  await handleWorkflowRun(api, repository, payload, { serverUrl });
}

async function main() {
  if (!process.env.GITHUB_TOKEN) throw new Error("GITHUB_TOKEN is required.");
  const { owner, repo } = parseRepository(process.env.GITHUB_REPOSITORY);
  const payload = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  await run({
    api: createApi(process.env.GITHUB_TOKEN, process.env.GITHUB_API_URL),
    repository: `${owner}/${repo}`,
    eventName: process.env.GITHUB_EVENT_NAME,
    payload,
    serverUrl: process.env.GITHUB_SERVER_URL
  });
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  addFailureComment,
  createApi,
  handlePullRequestEvent,
  handleCheckSuite,
  handleWorkflowRun,
  hasExactHeadAndBase,
  isCopilotPullRequest,
  listAssociatedRuns,
  mergeCurrentPullRequest,
  run,
  runUrl
};
