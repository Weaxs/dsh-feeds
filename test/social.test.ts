import test from "node:test";
import assert from "node:assert/strict";
import { loginUrl } from "../src/login.ts";
import { address } from "../src/common.ts";
import { profiles } from "../src/adapters/index.ts";
import { socialFeed } from "../src/social.ts";
import { readOPML, exportOPML } from "../src/feed.ts";
const cases = [
  [
    "instagramBrowser",
    "@Photo.Diary",
    "https://www.instagram.com/photo.diary/",
    "https://www.instagram.com/p/ABC-12_/",
  ],
  [
    "zhihuBrowser",
    "example-author",
    "https://www.zhihu.com/people/example-author",
    "https://www.zhihu.com/question/123/answer/456",
  ],
  [
    "weiboBrowser",
    "1234567890",
    "https://weibo.com/u/1234567890",
    "https://weibo.com/1234567890/aB2c",
  ],
  [
    "xhsBrowser",
    "6065978600000000010076c6",
    "https://www.xiaohongshu.com/user/profile/6065978600000000010076c6",
    "https://www.xiaohongshu.com/explore/abcdef1234567890abcdef12",
  ],
];
for (const [kind, id, url, href] of cases)
  test(
    kind +
      " validates hosts, deduplicates, strips query strings and round-trips OPML",
    () => {
      assert.equal(address(kind, id), url);
      assert.equal(address(kind, url + "?ref=share"), url);
      assert.throws(() => address(kind, "https://example.com/" + id));
      assert.throws(() => address(kind, id + "/../x"));
      const entry = { kind, name: "Example", url, group: "Test" };
      assert.deepEqual(readOPML(exportOPML([entry])), [entry]);
      const row = { href: href + "?tracking=test", text: "Example post" };
      const feed = socialFeed(profiles[kind], url, "Example", [
        row,
        row,
        { ...row, href: "https://example.com/post" },
      ]);
      assert.equal(feed.items.length, 1);
      assert.equal(feed.items[0].href, href);
      assert.ok(loginUrl(kind).startsWith("https://"));
    },
  );
test("login only opens supported platforms", () => {
  assert.throws(() => loginUrl("https://example.com/"));
  assert.throws(() => loginUrl("__proto__"));
});
test("XHS uses matched publication timestamps; Zhihu strips button text", () => {
  const profile =
    "https://www.xiaohongshu.com/user/profile/6065978600000000010076c6";
  const x = socialFeed(profiles.xhsBrowser, profile, "Profile", [
    {
      href: "https://www.xiaohongshu.com/explore/6065978600000000010076c6",
      title: "Title",
      date: 1700000000123,
    },
  ]);
  assert.equal(x.items[0].date, 1700000000123);
  const z = socialFeed(
    profiles.zhihuBrowser,
    "https://www.zhihu.com/people/test",
    "Profile",
    [
      {
        href: "https://www.zhihu.com/question/123/answer/456",
        text: "Answer…阅读全文\u200b",
        author: "Writer",
      },
    ],
  );
  assert.equal(z.items[0].body[0].text, "Answer…");
  assert.equal(z.items[0].author, "Writer");
  assert.ok(z.items[0].folded);
});
test("upgrade a Zhihu question to its answer without losing flags or creating duplicates", async () => {
  const { Store } = await import("../src/store.ts");
  const db = new Store(":memory:");
  const f = {
    url: "https://www.zhihu.com/people/user",
    kind: "zhihuBrowser",
    name: "Profile",
    group: "Zhihu",
  };
  const make = (href: string) =>
    socialFeed(profiles[f.kind], f.url, f.name, [
      { href, text: "The same text and original author" },
    ]).items;
  const href = "https://www.zhihu.com/question/123";
  const before = make(href);
  db.save(f, before, true);
  db.mark([before[0].id], "star", true);
  for (let i = 0; i < 2; i++) db.save(f, make(href + "/answer/456"));
  assert.equal(db.entries().length, 1);
  assert.equal(db.entries()[0].star, 1);
  assert.equal(db.entries()[0].href, href + "/answer/456");
  db.db.close();
});

test("Weibo keeps distinct article photos on the media CDN only", () => {
  const first = "https://wx1.sinaimg.cn/large/one.jpg",
    second = "https://wx2.sinaimg.cn/large/two.jpg";
  const [post] = socialFeed(
    profiles.weiboBrowser,
    "https://weibo.com/u/123",
    "Test",
    [
      {
        href: "https://weibo.com/123/abc",
        images: [first, first, "https://example.org/third", second],
      },
    ],
  ).items;
  assert.deepEqual(post.body, [{ image: first }, { image: second }]);
});

test("profile navigation recognizes login, access denial and rate limits before reading cards", async () => {
  const { browserIssues } = await import("../src/common.ts");
  const { readProfile } = await import("../src/social.ts");
  const url = "https://www.instagram.com/sample/";
  for (const [status, message] of [
    [401, browserIssues.login],
    [403, browserIssues.blocked],
    [429, browserIssues.limited],
  ] as const) {
    const page = {
      goto: async () => ({ status: () => status }),
      url: () => url,
    } as unknown as import("playwright-core").Page;
    await assert.rejects(readProfile(page, url, profiles.instagramBrowser), {
      message,
    });
  }
});

test("a folded refresh preserves the expanded Weibo post and its flags", async () => {
  const { Store } = await import("../src/store.ts");
  const db = new Store(":memory:");
  const feed = {
    kind: "weiboBrowser",
    url: "https://weibo.com/u/123",
    name: "Test",
    group: "Test",
  };
  const href = "https://weibo.com/123/a";
  const items = (text: string, folded: boolean) =>
    socialFeed(profiles.weiboBrowser, feed.url, feed.name, [
      { href, text, folded },
    ]).items;
  const posts = items("Full post", false);
  const legacy = items("Full…展开", false)[0];
  delete legacy.summaryOnly;
  db.save(feed, [legacy], true);
  db.save(feed, items("Full…", true));
  assert.equal(db.detail(legacy.id).folded, true);
  db.save(feed, posts);
  db.mark([posts[0].id], "star", true);
  db.save(feed, items("Full", true));
  assert.deepEqual(db.detail(posts[0].id).body, [{ text: "Full post" }]);
  assert.equal(db.entries()[0].star, 1);
  db.db.close();
});
