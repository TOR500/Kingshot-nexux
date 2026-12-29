"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { publish } = require("./weekly-deep-clean");

const context = { repo: { owner: "owner", repo: "repo" }, serverUrl: "https://github.com", runId: 123 };
const success = { i18n: "success", math: "success", performance: "success", visual: "success", playwright: "success", ux: "success" };

function fixture(issues = []) {
  const calls = [];
  const api = {
    rest: { issues: {
      listForRepo: () => {},
      getLabel: async args => calls.push(["label", args]),
      create: async args => calls.push(["create", args]),
      update: async args => calls.push(["update", args])
    } },
    paginate: async () => issues
  };
  return { github: api, calls };
}

test("publishes nothing on success or incomplete audit results", async () => {
  const { github, calls } = fixture();
  assert.equal(await publish({ github, context, outcomes: success }), "no-failures");
  await assert.rejects(publish({ github, context, outcomes: { ...success, ux: "" } }), /audit outcomes/);
  assert.deepEqual(calls, []);
});

test("creates one unassigned issue with safe failure names and run link", async () => {
  const { github, calls } = fixture();
  const result = await publish({ github, context, outcomes: { ...success, math: "failure", performance: "failure", ux: "failure" } });
  assert.equal(result, "created");
  const created = calls.find(([name]) => name === "create")[1];
  assert.deepEqual(created.labels, ["weekly-deep-clean", "ready-for-copilot"]);
  assert.equal("assignees" in created, false);
  assert.match(created.body, /Game mathematics/);
  assert.match(created.body, /Performance and asset hygiene/);
  assert.match(created.body, /Rendered UX clarity/);
  assert.doesNotMatch(created.body, /Translation parity/);
  assert.match(created.body, /https:\/\/github.com\/owner\/repo\/actions\/runs\/123/);
});

test("a performance-only failure is reported", async () => {
  const { github, calls } = fixture();
  assert.equal(await publish({ github, context, outcomes: { ...success, performance: "failure" } }), "created");
  assert.match(calls.find(([name]) => name === "create")[1].body, /Performance and asset hygiene/);
});

test("updates only the matching bot issue and retains other labels", async () => {
  const { github, calls } = fixture([
    { number: 1, body: "<!-- weekly-deep-clean -->", user: { login: "human" } },
    { number: 2, body: "<!-- weekly-deep-clean -->", user: { login: "github-actions[bot]" }, labels: [{ name: "triage" }] }
  ]);
  assert.equal(await publish({ github, context, outcomes: { ...success, visual: "failure" } }), "updated");
  const updated = calls.find(([name]) => name === "update")[1];
  assert.equal(updated.issue_number, 2);
  assert.deepEqual(updated.labels, ["triage", "weekly-deep-clean", "ready-for-copilot"]);
  assert.equal("assignees" in updated, false);
  assert.equal(calls.some(([name]) => name === "create"), false);
});
