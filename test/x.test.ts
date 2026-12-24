import test from "node:test";
import assert from "node:assert/strict";
import { xFeed } from "../src/adapters/x.ts";
import { BrowserProvider } from "../src/browser.ts";
import { weiboIcon, isWeiboAvatar } from "../src/adapters/weibo.ts";
import { address } from "../src/common.ts";
import { readOPML, exportOPML } from "../src/feed.ts";
test("Browser X subscriptions stay on x.com and survive OPML", () => {
  const url = "https://x.com/demo";
  for (const v of ["@Demo", "https://twitter.com/Demo/?s=1", "x.com/demo"])
    assert.equal(address("xBrowser", v), url);
  for (const v of [
    "https://example.com/demo",
    "https://x.com.evil/demo",
    "home",
    "@bad-name",
    "i/flow/login",
    "rsshub://twitter/user/demo",
  ])
    assert.throws(() => address("xBrowser", v));
  const f = { url, kind: "xBrowser", name: "@demo", group: "Social" };
  assert.deepEqual(readOPML(exportOPML([f])), [f]);
});
test("X browser deduplicates and filters unrelated and promoted users", () => {
  const p = {
    path: "/Demo/status/42",
    text: "Hi",
    date: "2026-01-04",
    images: [
      "https://pbs.twimg.com/media/sample.jpg",
      "https://example.org/no",
    ],
  };
  const feed = xFeed("https://x.com/demo", [
    p,
    p,
    { ...p, path: "/other/status/1" },
  ]);
  assert.equal(feed.items.length, 1);
  assert.deepEqual(feed.items[0].body, [
    { text: "Hi" },
    { image: p.images[0] },
  ]);
});
test("browser route rejects arbitrary URLs before launching", async () => {
  const x = new BrowserProvider("");
  await assert.rejects(x.read("https://example.com/user"));
  await assert.rejects(x.read("https://x.com/demo"), /关闭窗口/);
});
test("Weibo accepts both avatar hosts and excludes unrelated images", () => {
  for (const host of ["tva1.sinaimg.cn", "tvax3.sinaimg.cn"])
    assert.ok(isWeiboAvatar(new URL(`https://${host}/avatar.jpg`)));
  for (const url of [
    "http://tva1.sinaimg.cn/",
    "https://wx1.sinaimg.cn/",
    "https://tva1.sinaimg.cn.example.org/",
  ])
    assert.ok(!isWeiboAvatar(new URL(url)));
});
test("Weibo keeps a local image only for valid image signatures", async () => {
  const response = (bytes: Buffer) => ({ body: async () => bytes });
  const jpeg = Buffer.from("ffd8ffe0", "hex");
  assert.equal(
    await weiboIcon(response(jpeg)),
    "data:image/jpeg;base64," + jpeg.toString("base64"),
  );
  for (const bad of [
    undefined,
    response(Buffer.from("<html>")),
    response(Buffer.concat([jpeg, Buffer.alloc(300000)])),
    {
      body: async () => {
        throw Error("expired");
      },
    },
  ])
    assert.equal(await weiboIcon(bad), undefined);
});
test("a linkless X card uses the loaded timeline's quote permalink and expanded URL", async () => {
  const { timelineQuotes } = await import("../src/adapters/x.ts");
  const quotes = new Map();
  timelineQuotes(
    JSON.stringify({
      rest_id: "42",
      legacy: {
        quoted_status_id_str: "13",
        quoted_status_permalink: {
          expanded: "https://twitter.com/source/status/13",
        },
      },
      quoted_status_result: {
        result: {
          legacy: {
            full_text: "Article https://t.co/test",
            entities: {
              urls: [
                {
                  url: "https://t.co/test",
                  expanded_url: "https://example.org/story",
                  display_url: "example.org/st…",
                },
              ],
            },
          },
        },
      },
    }),
    quotes,
  );
  const item = xFeed(
    "https://x.com/demo",
    [{ path: "/demo/status/42", images: [], text: "Read this" }],
    quotes,
  ).items[0];
  assert.deepEqual(item.body[1], {
    quote: true,
    text: "@source ↗\nArticle example.org/st…",
    anchors: [
      { label: "@source ↗", url: "https://x.com/source/status/13" },
      { label: "example.org/st…", url: "https://example.org/story" },
    ],
  });
});
