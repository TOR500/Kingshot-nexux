"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  isEligibleForAutomaticAssignment,
  isHumanAutoIntelAssignment,
  processIssue,
  run,
  createApi
} = require("./auto-dispatch-issues");

function issue(overrides = {}) {
  return {
    number: 47,
    state: "open",
    labels: [{ name: "ready-for-copilot" }],
    assignees: [],
    ...overrides
  };
}

test("automatic assignment only accepts open non-PR issues outside auto-intel", () => {
  assert.equal(isEligibleForAutomaticAssignment(issue()), true);
  assert.equal(isEligibleForAutomaticAssignment(issue({
    labels: [{ name: "bug-live" }, { name: "auto-intel" }]
  })), false);
  assert.equal(isEligibleForAutomaticAssignment(issue({ state: "closed" })), false);
  assert.equal(isEligibleForAutomaticAssignment(issue({ pull_request: {} })), false);
});

test("auto-intel requires an explicit human assignment to Copilot", () => {
  const target = issue({
    labels: [{ name: "auto-intel" }, { name: "ready-for-copilot" }],
    assignees: [{ login: "Copilot" }]
  });
  assert.equal(isHumanAutoIntelAssignment(target, {
    action: "assigned",
    assignee: { login: "Copilot" },
    sender: { login: "human", type: "User" }
  }), true);
  assert.equal(isHumanAutoIntelAssignment(target, {
    action: "assigned",
    assignee: { login: "Copilot" },
    sender: { login: "github-actions[bot]", type: "Bot" }
  }), false);
  assert.equal(isHumanAutoIntelAssignment(target, {
    assignee: { login: "Copilot" },
    sender: { login: "human", type: "User" }
  }), false);
});

test("scheduled dispatch never assigns or comments on auto-intel issues", async () => {
  const calls = [];
  const api = {
    listIssues: async () => [issue({
      labels: [{ name: "auto-intel" }, { name: "bug-live" }]
    })],
    assignCopilot: async (...args) => calls.push(["assign", ...args]),
    listComments: async (...args) => {
      calls.push(["comments", ...args]);
      return [];
    },
    createComment: async (...args) => calls.push(["comment", ...args])
  };

  await run({ api, repository: "owner/repo", eventName: "schedule", payload: {} });
  assert.deepEqual(calls, []);
});

test("deep-clean issues are never automatically assigned, by label or marker", async () => {
  const calls = [];
  const api = {
    listIssues: async () => [
      issue({ labels: [{ name: "ready-for-copilot" }, { name: "weekly-deep-clean" }] }),
      issue({ body: "<!-- weekly-deep-clean -->" })
    ],
    assignCopilot: async () => calls.push("assign"),
    listComments: async () => { calls.push("comments"); return []; },
    createComment: async () => calls.push("comment")
  };
  await run({ api, repository: "owner/repo", eventName: "schedule", payload: {} });
  assert.deepEqual(calls, []);
  await processIssue(api, "owner/repo", issue({ body: "<!-- weekly-deep-clean -->" }));
  assert.deepEqual(calls, []);
});

test("human assignment acknowledges auto-intel without assigning it again", async () => {
  const calls = [];
  const api = {
    listComments: async () => [],
    assignCopilot: async (...args) => calls.push(["assign", ...args]),
    createComment: async (...args) => calls.push(["comment", ...args])
  };

  const result = await processIssue(api, "owner/repo", issue({
    labels: [{ name: "auto-intel" }, { name: "ready-for-copilot" }],
    assignees: [{ login: "Copilot" }]
  }), {
    action: "assigned",
    assignee: { login: "Copilot" },
    sender: { login: "human", type: "User" }
  });

  assert.equal(result.action, "acknowledged-human-auto-intel-assignment");
  assert.equal(calls.some(([name]) => name === "assign"), false);
  assert.equal(calls.some(([name]) => name === "comment"), true);
});

test("eligible issues are assigned once and receive an idempotent comment", async () => {
  const calls = [];
  const api = {
    assignCopilot: async (...args) => calls.push(["assign", ...args]),
    getIssue: async (...args) => {
      calls.push(["getIssue", ...args]);
      return issue({ assignees: [{ login: "Copilot" }] });
    },
    listComments: async () => [],
    createComment: async (...args) => calls.push(["comment", ...args])
  };
  const result = await processIssue(api, "owner/repo", issue());

  assert.equal(result.action, "dispatched");
  assert.equal(calls.filter(([name]) => name === "assign").length, 1);
  assert.equal(calls.filter(([name]) => name === "comment").length, 1);
});

test("does not claim dispatch succeeded when GitHub silently ignores assignment", async () => {
  const calls = [];
  const api = {
    assignCopilot: async (...args) => calls.push(["assign", ...args]),
    getIssue: async () => issue(),
    listComments: async () => [],
    createComment: async (...args) => calls.push(["comment", ...args])
  };
  await assert.rejects(
    processIssue(api, "owner/repo", issue()),
    /did not confirm Copilot was assigned/
  );
  assert.equal(calls.some(([name]) => name === "comment"), false);
});

test("assignment uses the documented issue-assignees REST endpoint and returns its confirmation", async () => {
  const requests = [];
  const api = createApi("test-token", "https://api.example", async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      status: 201,
      json: async () => issue({ assignees: [{ login: "Copilot" }] })
    };
  });
  const result = await api.assignCopilot("owner/repo", 47);

  assert.equal(requests[0].url, "https://api.example/repos/owner/repo/issues/47/assignees");
  assert.equal(requests[0].options.method, "POST");
  assert.deepEqual(JSON.parse(requests[0].options.body), {
    assignees: ["copilot-swe-agent[bot]"]
  });
  assert.equal(result.assignees[0].login, "Copilot");
});
