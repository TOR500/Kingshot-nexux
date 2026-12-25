const test = require("node:test");
const assert = require("node:assert/strict");
const { mergeCodes, parseKingshotPage, parseRedditPosts } = require("./update-codes");

test("Kingshot page parser reads codes only from active sections", () => {
  const html = `
    <h2>Working Codes</h2>
    <p>Use <code>SPRING2026</code> now.</p>
    <h2>Expired Codes</h2>
    <p><code>OLDGIFT2025</code></p>
  `;

  assert.deepEqual(parseKingshotPage(html), ["SPRING2026"]);
});

test("Reddit parser filters old and expired posts", () => {
  const now = Date.now();
  const payload = {
    data: {
      children: [
        {
          data: {
            created_utc: now / 1000 - 60,
            title: "New redeem code: `GIFT2026`",
            selftext: "",
          },
        },
        {
          data: {
            created_utc: now / 1000 - 60,
            title: "Expired code: `OLDCODE2025`",
            selftext: "",
          },
        },
        {
          data: {
            created_utc: now / 1000 - 31 * 24 * 60 * 60,
            title: "New code: `TOOOLD2025`",
            selftext: "",
          },
        },
      ],
    },
  };

  assert.deepEqual(parseRedditPosts(payload, now), ["GIFT2026"]);
});

test("merging preserves existing data and adds each normalized code once", () => {
  const data = { codes: ["VIP777"], banner: "Keep this value" };

  assert.deepEqual(mergeCodes(data, ["vip777", "KS27TGS", "KS27TGS"]), ["KS27TGS"]);
  assert.deepEqual(data, { codes: ["VIP777", "KS27TGS"], banner: "Keep this value" });
});
