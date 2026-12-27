const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fetchSource, makeIssue } = require("../scripts/kingshot-intel-issue");

const source = {
  name: "Test Reddit feed",
  url: "https://www.reddit.com/r/Kingshot/new.json",
  format: "reddit",
  group: "community",
  publisher: "reddit-kingshot",
  reliability: "społeczność"
};

function response(status, body, retryAfter) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: name => name === "retry-after" ? retryAfter : null },
    text: async () => body
  };
}

test("ponawia przejściowe 429 i zachowuje User-Agent", async () => {
  let calls = 0;
  const delays = [];
  const result = await fetchSource(source, {
    request: async (_url, options) => {
      calls += 1;
      assert.match(options.headers["User-Agent"], /DOA-Kingshot-Intel/);
      return calls === 1
        ? response(429, "rate limited", "0")
        : response(200, JSON.stringify({ data: { children: [] } }));
    },
    pause: async ms => delays.push(ms)
  });

  assert.equal(calls, 2);
  assert.deepEqual(delays, [500]);
  assert.equal(result.attempts, 2);
  assert.equal(result.error, null);
});

test("po wyczerpaniu prób zachowuje błąd źródła w treści issue", async () => {
  let calls = 0;
  const result = await fetchSource(source, {
    request: async () => {
      calls += 1;
      return response(503, "unavailable");
    },
    pause: async () => {}
  });

  assert.equal(calls, 3);
  assert.match(result.error, /HTTP 503 after 3 attempts/);
  const report = makeIssue([result], "2026-12-27T00:00:00.000Z").issueBody;
  assert.match(report, /NIEDOSTĘPNE — HTTP 503 after 3 attempts/);
  assert.match(report, /próby: 3/);
});

test("nie klasyfikuje strony blokady HTTP 200 jako pustego feedu", async () => {
  const result = await fetchSource({ ...source, format: "rss" }, {
    request: async () => response(200, "<html><title>Request blocked</title></html>"),
    pause: async () => {}
  });

  assert.equal(result.attempts, 1);
  assert.match(result.error, /unexpected HTML response.*possible block page/);
});

test("raport ma osobne, actionable kategorie kodów i zmian patch", () => {
  const records = [
    {
      title: "Kingshot gift code is working",
      text: "Kingshot gift code is working",
      url: "https://www.reddit.com/r/Kingshot/comments/code",
      createdUtc: "2026-12-26T00:00:00.000Z",
      score: 2,
      comments: 1,
      ...source
    },
    {
      title: "Kingshot patch notes update v1",
      text: "Kingshot patch notes update v1",
      url: "https://www.reddit.com/r/Kingshot/comments/patch",
      createdUtc: "2026-12-26T00:00:00.000Z",
      score: 3,
      comments: 1,
      ...source
    }
  ];
  const report = makeIssue([{ source, records, error: null, attempts: 1 }], "2026-12-27T00:00:00.000Z").issueBody;

  assert.match(report, /Kody prezentowe/);
  assert.match(report, /Zmiany aktualizacji i patch notes/);
  assert.match(report, /status aktywny\/wygasły\/niezweryfikowany/);
  assert.match(report, /link do notatek wydawcy/);
  assert.match(report, /Dowody: \[Kingshot gift code is working\]/);
});
