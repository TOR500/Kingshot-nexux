"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  handlePullRequestEvent,
  handleWorkflowRun,
  hasExactHeadAndBase,
  run,
  isCopilotPullRequest,
  runUrl,
  createApi
} = require("./auto-merge-copilot");

function pullRequest(overrides = {}) {
  return {
    number: 47,
    state: "open",
    draft: false,
    user: { login: "copilot", type: "Bot" },
    node_id: "PR_node_id",
    head: { ref: "copilot/fix", sha: "head-1", repo: { full_name: "owner/repo" } },
    base: { ref: "main", sha: "base-1", repo: { full_name: "owner/repo" } },
    mergeable: true,
    mergeable_state: "clean",
    changed_files: 1,
    ...overrides
  };
}

function workflowRun(overrides = {}) {
  return {
    id: 100,
    workflow_id: 5,
    name: "Check site",
    path: ".github/workflows/check-site.yml",
    event: "pull_request",
    head_sha: "check-suite-sha",
    status: "completed",
    conclusion: "success",
    created_at: "2026-12-28T12:00:00Z",
    pull_requests: [{
      number: 47,
      head: { sha: "head-1" },
      base: { sha: "base-1" }
    }],
    ...overrides
  };
}

function fakeApi({ pull = pullRequest(), run = workflowRun(), latest = run, files = [
  { filename: "js/app.js", status: "modified" }
] } = {}) {
  const calls = [];
  return {
    calls,
    api: {
      getWorkflow: async (...args) => {
        calls.push(["getWorkflow", ...args]);
        return { name: "Check site", path: ".github/workflows/check-site.yml" };
      },
      getWorkflowRun: async (...args) => {
        calls.push(["getWorkflowRun", ...args]);
        return run;
      },
      listWorkflows: async () => ({
        workflows: [{
          id: 5,
          name: "Check site",
          path: ".github/workflows/check-site.yml",
          state: "active"
        }]
      }),
      getPullRequest: async () => {
        calls.push(["getPullRequest"]);
        return pull;
      },
      listPullRequestFiles: async (_repository, _number, page) => files.slice((page - 1) * 100, page * 100),
      listWorkflowRuns: async () => {
        calls.push(["listWorkflowRuns"]);
        return { workflow_runs: [latest] };
      },
      listComments: async () => [],
      createComment: async (...args) => calls.push(["createComment", ...args]),
      markPullRequestReady: async (...args) => calls.push(["markPullRequestReady", ...args]),
      mergePullRequest: async (...args) => {
        calls.push(["mergePullRequest", ...args]);
        return { merged: true };
      },
      deleteBranch: async (...args) => calls.push(["deleteBranch", ...args])
    }
  };
}

test("only the verified Copilot author on a same-repository PR qualifies", () => {
  assert.equal(isCopilotPullRequest(pullRequest(), "owner/repo"), true);
  assert.equal(isCopilotPullRequest(pullRequest({ user: { login: "other", type: "Bot" } }), "owner/repo"), false);
  assert.equal(isCopilotPullRequest(pullRequest({
    user: { login: "other", type: "Bot" },
    head: { ref: "copilot/cleanup", sha: "head-1", repo: { full_name: "owner/repo" } }
  }), "owner/repo"), false);
  assert.equal(isCopilotPullRequest(pullRequest({
    head: { ref: "copilot/fix", sha: "head-1", repo: { full_name: "attacker/fork" } }
  }), "owner/repo"), false);
  assert.equal(isCopilotPullRequest(pullRequest({
    base: { ref: "main", sha: "base-1", repo: { full_name: "another/repo" } }
  }), "owner/repo"), false);
  assert.equal(isCopilotPullRequest(pullRequest({
    user: { login: "copilot", type: "User" }
  }), "owner/repo"), false);
});

test("owner-authored copilot/* PRs are trusted only from the same repository", () => {
  const ownerPr = pullRequest({
    user: { login: "owner", type: "User" },
    head: { ref: "copilot/andrzej-vmax", sha: "head-1", repo: { full_name: "owner/repo" } }
  });
  assert.equal(isCopilotPullRequest(ownerPr, "owner/repo"), true);
  assert.equal(isCopilotPullRequest({
    ...ownerPr,
    head: { ...ownerPr.head, repo: { full_name: "attacker/fork" } }
  }, "owner/repo"), false);
  assert.equal(isCopilotPullRequest({
    ...ownerPr,
    user: { login: "attacker", type: "User" }
  }, "owner/repo"), false);
});

test("check-run association must match the exact current head and base SHAs", () => {
  assert.equal(hasExactHeadAndBase(workflowRun(), pullRequest()), true);
  assert.equal(hasExactHeadAndBase(workflowRun({
    pull_requests: [{ number: 47, head: { sha: "old-head" }, base: { sha: "base-1" } }]
  }), pullRequest()), false);
  assert.equal(hasExactHeadAndBase(workflowRun({
    pull_requests: [{ number: 47, head: { sha: "head-1" }, base: { sha: "old-base" } }]
  }), pullRequest()), false);
});

test("draft Copilot PRs use GraphQL mark-ready mutation without checking out PR code", async () => {
  const { api, calls } = fakeApi();
  await handlePullRequestEvent(api, "owner/repo", {
    action: "opened",
    pull_request: pullRequest({ draft: true })
  });
  assert.deepEqual(calls, [["markPullRequestReady", "PR_node_id"]]);
});

test("mark-ready uses GitHub GraphQL and requires the API to confirm ready state", async () => {
  const requests = [];
  const api = createApi("test-token", "https://api.example", async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: { markPullRequestReadyForReview: { pullRequest: { isDraft: false } } }
      })
    };
  });
  await api.markPullRequestReady("PR_node_id");
  assert.equal(requests[0].url, "https://api.example/graphql");
  assert.equal(requests[0].options.method, "POST");
  const body = JSON.parse(requests[0].options.body);
  assert.match(body.query, /markPullRequestReadyForReview/);
  assert.deepEqual(body.variables, { pullRequestId: "PR_node_id" });

  const refused = createApi("test-token", "https://api.example", async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      data: { markPullRequestReadyForReview: { pullRequest: { isDraft: true } } }
    })
  }));
  await assert.rejects(refused.markPullRequestReady("PR_node_id"), /did not confirm/);
});

test("same-repository owner-authored Copilot branches can be marked ready", async () => {
  const { api, calls } = fakeApi();
  await handlePullRequestEvent(api, "owner/repo", {
    action: "opened",
    pull_request: pullRequest({
      draft: true,
      user: { login: "owner", type: "User" }
    })
  });
  assert.deepEqual(calls, [["markPullRequestReady", "PR_node_id"]]);
});

test("a fork or non-Copilot author cannot get draft status changed", async () => {
  for (const candidate of [
    pullRequest({ head: { ref: "copilot/fix", sha: "head-1", repo: { full_name: "attacker/fork" } }, draft: true }),
    pullRequest({ user: { login: "attacker", type: "User" }, draft: true })
  ]) {
    const { api, calls } = fakeApi();
    await handlePullRequestEvent(api, "owner/repo", {
      action: "opened",
      pull_request: candidate
    });
    assert.deepEqual(calls, []);
  }
});

test("successful current Check site run merges only clean PR at its exact head", async () => {
  const { api, calls } = fakeApi();
  await handleWorkflowRun(api, "owner/repo", {
    workflow_run: workflowRun()
  }, { serverUrl: "https://github.com" });

  assert.deepEqual(calls.find(([name]) => name === "mergePullRequest"), [
    "mergePullRequest",
    "owner/repo",
    47,
    { sha: "head-1", merge_method: "squash" }
  ]);
  assert.deepEqual(calls.find(([name]) => name === "deleteBranch"), [
    "deleteBranch",
    "owner/repo",
    "copilot/fix"
  ]);
});

test("same-repository owner-authored Copilot PR merges only after the exact successful check", async () => {
  const ownerPr = pullRequest({
    user: { login: "owner", type: "User" },
    head: { ref: "copilot/andrzej-vmax", sha: "head-1", repo: { full_name: "owner/repo" } }
  });
  const currentRun = workflowRun();
  const { api, calls } = fakeApi({ pull: ownerPr, run: currentRun, latest: currentRun });
  await handleWorkflowRun(api, "owner/repo", {
    workflow_run: currentRun
  }, { serverUrl: "https://github.com" });
  assert.equal(calls.some(([name]) => name === "mergePullRequest"), true);
});

test("check_suite completion merges only after current Check site run/head verification", async () => {
  const currentRun = workflowRun();
  const suite = {
    status: "completed",
    conclusion: "success",
    head_sha: currentRun.head_sha,
    pull_requests: currentRun.pull_requests
  };
  const { api, calls } = fakeApi({ run: currentRun, latest: currentRun });
  await run({
    api,
    repository: "owner/repo",
    eventName: "check_suite",
    payload: { action: "completed", check_suite: suite }
  });
  assert.equal(calls.some(([name]) => name === "mergePullRequest"), true);
});

test("validation changes, including renames and later pages, block both merge triggers", async () => {
  const normalFiles = Array.from({ length: 100 }, (_, i) => ({
    filename: `js/file${i}.js`, status: "modified"
  }));
  for (const files of [
    [{ filename: ".github/workflows/check-site.yml", status: "modified" }],
    [{ filename: "other.yml", previous_filename: ".github/workflows/check-site.yml", status: "renamed" }],
    [{ filename: ".github/workflows/new.yml", previous_filename: "other.yml", status: "renamed" }],
    [...normalFiles, { filename: ".github/workflows/new.yml", status: "added" }],
    [{ filename: "scripts/validate-game-math.js", status: "modified" },
      ...normalFiles, { filename: ".github/workflows/new.yml", status: "added" }],
    ...["tests/smoke.spec.js", "scripts/validate-game-math.js", "package.json",
      "package-lock.json", "npm-shrinkwrap.json", ".npmrc", "playwright.config.js"]
      .map(filename => [{ filename, status: "modified" }])
  ]) {
    for (const eventName of ["workflow_run", "check_suite"]) {
      const currentRun = workflowRun();
      const { api, calls } = fakeApi({
        pull: pullRequest({ changed_files: files.length }), files
      });
      const checkSuite = {
        status: "completed", conclusion: "success",
        head_sha: currentRun.head_sha, pull_requests: currentRun.pull_requests
      };
      await run({
        api, repository: "owner/repo", eventName,
        payload: { action: "completed", workflow_run: currentRun, check_suite: checkSuite }
      });
      assert.equal(calls.some(([name]) => name === "mergePullRequest"), false);
      assert.equal(calls.some(([name]) => name === "deleteBranch"), false);
      const workflowChange = files.some(file => [file.filename, file.previous_filename]
        .some(name => typeof name === "string" && name.startsWith(".github/workflows/")));
      const comment = calls.find(([name]) => name === "createComment");
      assert.equal(Boolean(comment), workflowChange);
      if (comment) assert.match(comment[3], /Repository owner: auto-merge is blocked.*review and merge it manually/i);
    }
  }
});

test("workflow block comments are deduplicated across comment pages", async () => {
  const { api, calls } = fakeApi({
    files: [{ filename: ".github/workflows/check-site.yml", status: "modified" }]
  });
  api.listComments = async (_repository, _number, page) => page === 1
    ? Array.from({ length: 100 }, () => ({ body: "unrelated" }))
    : [{ body: "<!-- workflow-auto-merge-blocked:head-1 -->" }];
  await handleWorkflowRun(api, "owner/repo", { workflow_run: workflowRun() });
  assert.equal(calls.some(([name]) => name === "createComment" || name === "mergePullRequest"), false);
});

test("incomplete or unverifiable changed-file lists fail closed", async () => {
  for (const fixture of [
    { pull: pullRequest({ changed_files: 3001 }) },
    { pull: pullRequest({ changed_files: 2 }) },
    { pull: pullRequest({ changed_files: undefined }) },
    { files: [{ filename: "other.yml", status: "renamed" }] },
    { files: [{ filename: "other.yml", previous_filename: "", status: "renamed" }] }
  ]) {
    const { api, calls } = fakeApi(fixture);
    await handleWorkflowRun(api, "owner/repo", { workflow_run: workflowRun() });
    assert.equal(calls.some(([name]) => name === "mergePullRequest"), false);
  }
});

test("a PR changed while listing files cannot merge", async () => {
  const { api, calls } = fakeApi();
  let reads = 0;
  api.getPullRequest = async () => {
    reads++;
    return reads < 3 ? pullRequest() : pullRequest({
      head: { ...pullRequest().head, sha: "new-head" }
    });
  };
  await handleWorkflowRun(api, "owner/repo", { workflow_run: workflowRun() });
  assert.equal(calls.some(([name]) => name === "mergePullRequest"), false);
});

test("check_suite with stale head or failed latest Check site run cannot merge", async () => {
  const currentRun = workflowRun();
  for (const { suiteSha, latest } of [
    { suiteSha: "stale-check-sha", latest: currentRun },
    { suiteSha: currentRun.head_sha, latest: workflowRun({ conclusion: "failure" }) }
  ]) {
    const { api, calls } = fakeApi({ run: currentRun, latest });
    await run({
      api,
      repository: "owner/repo",
      eventName: "check_suite",
      payload: {
        action: "completed",
        check_suite: {
          status: "completed",
          conclusion: "success",
          head_sha: suiteSha,
          pull_requests: currentRun.pull_requests
        }
      }
    });
    assert.equal(calls.some(([name]) => name === "mergePullRequest"), false);
  }
});

test("stale, non-latest, or conflicting check runs cannot merge", async () => {
  for (const fixture of [
    { run: workflowRun({ pull_requests: [{ number: 47, head: { sha: "old" }, base: { sha: "base-1" } }] }) },
    { latest: workflowRun({ id: 99 }) },
    { pull: pullRequest({ mergeable: false }) },
    { pull: pullRequest({ mergeable_state: "blocked" }) }
  ]) {
    const { api, calls } = fakeApi(fixture);
    await handleWorkflowRun(api, "owner/repo", {
      workflow_run: workflowRun()
    }, { serverUrl: "https://github.com" });
    assert.equal(calls.some(([name]) => name === "mergePullRequest"), false);
  }
});

test("failure comments contain only a sanitized run reference, never raw log text", async () => {
  const failedRun = workflowRun({ conclusion: "failure" });
  const { api, calls } = fakeApi({ run: failedRun, latest: failedRun });
  await handleWorkflowRun(api, "owner/repo", {
    workflow_run: failedRun
  }, { serverUrl: "https://github.com" });

  const comment = calls.find(([name]) => name === "createComment")[3];
  assert.match(comment, /^@copilot/);
  assert.match(comment, /actions\/runs\/100/);
  assert.doesNotMatch(comment, /stack|password|token|Error:/i);
  assert.equal(runUrl({ id: 0 }, "https://github.com", "owner/repo"), "");
});
