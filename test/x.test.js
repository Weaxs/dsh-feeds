import test from "node:test";
import assert from "node:assert/strict";
import { xFeed, XReader, weiboIcon } from "../src/x.js";
import { address } from "../src/common.js";
import { readOPML, exportOPML } from "../src/feed.js";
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
  const x = new XReader("");
  await assert.rejects(x.read("https://example.com/user"));
  x.window = { pages: () => [{}] };
  await assert.rejects(x.read("https://x.com/demo"), /关闭窗口/);
});
test("Weibo keeps a local image only for valid image signatures", async () => {
  const response = (bytes) => ({ body: async () => bytes });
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
