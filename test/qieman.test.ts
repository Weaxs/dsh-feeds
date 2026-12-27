import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { adapters } from "../src/adapters/index.ts";
import { address, browserTypes, browserIssues } from "../src/common.ts";
import { detect, due } from "../src/flow.ts";
import { exportOPML, readOPML } from "../src/feed.ts";
import { qiemanFeed } from "../src/adapters/qieman.ts";
import { loginUrl } from "../src/login.ts";
const kind = "qiemanBrowser",
  url = "https://qieman.com/content/user-space?spaceUserId=123&tabKey=content";
const row = {
  id: 1,
  brokerUserId: "123",
  userName: "Writer",
  canView: true,
  createdAt: "2026-01-01T08:00:00",
  content: {
    contents: [
      { contentType: 1, detail: "Post" },
      { contentType: 2, detail: "https://cdn-community.qieman.com/test.png" },
    ],
  },
};
const restricted = { ...row, canView: false, canViewReason: "POST_PERMISSION" };
test("browser adapters cover saved types and Qieman profile IDs round trip", () => {
  assert.deepEqual(
    Object.keys(adapters).sort(),
    Object.keys(browserTypes).sort(),
  );
  assert.equal(detect(url).kind, kind);
  assert.equal(detect("https://qieman.com/content/community").kind, "rss");
  assert.equal(address(kind, "123"), url);
  assert.equal(address(kind, url + "&ref=other"), url);
  for (const bad of [
    url + "&spaceUserId=2",
    url.replace("qieman.com", "example.com"),
    "../x",
  ])
    assert.throws(() => address(kind, bad));
  const feed = { kind, url, name: "Example", group: "Test" };
  assert.deepEqual(readOPML(exportOPML([feed])), [feed]);
  assert.ok(loginUrl(kind).startsWith("https://qieman.com/"));
  assert.equal(due({ kind, updated: 0 }, 3599999), false);
});
test("Qieman ignores restricted and unrelated posts, keeps links and deduplicates", () => {
  assert.throws(() => qiemanFeed(url, [restricted]), {
    message: browserIssues.permission,
  });
  const items = qiemanFeed(url, [
    restricted,
    { ...row, brokerUserId: "2", id: 3 },
    row,
    row,
    {
      ...row,
      id: 2,
      contentVersion: 1,
      richContent: '<p><a href="/example">Long article</a></p>',
    },
  ]).items;
  assert.equal(items.length, 2);
  assert.equal(items[0].date, Date.parse("2026-01-01T00:00:00Z"));
  assert.equal(items[0].image, "https://cdn-community.qieman.com/test.png");
  assert.equal(items[1].body[0].anchors?.[0].url, "https://qieman.com/example");
  assert.equal(items[1].social, false);
});
test(
  "Qieman reads only the requested profile and retries temporary failures",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const browser = await chromium.launch({
      channel: "chrome",
      chromiumSandbox: true,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    let status = 200;
    await page.route("**/*", (route) => {
      const request = new URL(route.request().url());
      if (request.href === url)
        return route.fulfill({
          contentType: "text/html",
          body: `
        <script>
        (async()=>{
          const path="/pmdj/v2/community/space/userCenterPost/list?pageNum=1&spaceUserId=";
          await fetch(path+"456");
          await fetch(path+"123&contentVersion=1");
          await fetch(path+"123");
        })()
        </script>`,
        });
      if (
        request.searchParams.get("spaceUserId") !== "123" ||
        request.searchParams.has("contentVersion")
      )
        return route.fulfill({ json: [] });
      return route.fulfill({ status, json: [row] });
    });
    assert.equal((await adapters[kind](page, url)).items[0].title, "Post");
    status = 503;
    await assert.rejects(adapters[kind](page, url), (e: Error) =>
      due({ kind, updated: 0, error: e.message }, 3600001),
    );
    status = 429;
    await assert.rejects(adapters[kind](page, url), (e: Error) => {
      const feed = { kind, updated: 0, attempt: 1, error: e.message };
      return !due(feed, 3600001) && due(feed, 7200001);
    });
    status = 401;
    await assert.rejects(adapters[kind](page, url), {
      message: browserIssues.login,
    });
  },
);
