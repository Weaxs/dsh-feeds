import test from "node:test";
import assert from "node:assert/strict";
import { due, automatic, detect, filterPosts } from "../src/flow.ts";
import { address, browserIssues } from "../src/common.ts";
import { Store } from "../src/store.ts";
import { findFeed } from "../src/discover.ts";
test("profile and share detection", () => {
  for (const [input, kind] of [
    ["https://mobile.twitter.com/example/status/123/photo/1?s=1", "xBrowser"],
    ["https://weibo.com/123/abc", "weiboBrowser"],
    ["https://x.com/example_user", "xBrowser"],
    ["@sample_user", "xBrowser"],
    ["https://m.okjike.com/users/example", "jike"],
    ["https://www.zhihu.com/people/example/activities", "zhihuBrowser"],
    ["weibo.com/u/123", "weiboBrowser"],
    ["example.org", "rss"],
    ["rsshub://twitter/user/foo", "hub"],
  ]) {
    const d = detect(input);
    assert.equal(d.kind, kind);
    assert.ok(
      address(kind, d.value, "https://rsshub.app/").startsWith("https://"),
    );
  }
  const short = detect(
    "@示例作者 在小红书...>> https://xhslink.com/o/Example123 其他文字",
  );
  assert.equal(short.short, true);
  assert.equal(short.value, "https://xhslink.com/o/Example123");
  assert.equal(
    detect("https://xhslink.com.example.org/o/whatever").short,
    false,
  );
});
test("discover relative feeds, ignore script URLs", async () => {
  const { url, data } = await findFeed(
    "https://example.org/blog/",
    async (url) =>
      url.endsWith("atom.xml")
        ? "<feed><title>Example</title></feed>"
        : '<html><head><link rel="alternate" type="application/rss+xml" href="javascript:void(0)"><link href="../atom.xml" type="application/atom+xml" rel="alternate"></head></html>',
  );
  assert.equal(url, "https://example.org/atom.xml");
  assert.equal(data.title, "Example");
});
test("first load, flag retention, stable discovery and ordering", () => {
  const s = new Store(":memory:"),
    f = {
      name: "Feed",
      url: "https://example.org",
      kind: "rss",
      group: "Blog",
      mode: "body",
    };
  const old = {
      title: "Old",
      excerpt: "",
      id: "1",
      date: Date.now() - 90000000,
      body: [] as import("../src/types.ts").Block[],
    },
    now = {
      title: "Now",
      excerpt: "",
      id: "2",
      date: Date.now() - 9000,
      body: [] as import("../src/types.ts").Block[],
    },
    unknown = {
      title: "Unknown",
      excerpt: "",
      id: "3",
      date: 0,
      body: [] as import("../src/types.ts").Block[],
    };
  s.save(f, [old, now, unknown], true);
  const rows = s.entries();
  assert.deepEqual(
    rows.map((p) => [p.id, p.seen]),
    [
      ["3", 0],
      ["2", 0],
      ["1", 1],
    ],
  );
  assert.ok(rows[0].discovered > 0);
  s.mark(["1"], "seen", false);
  s.mark(["3"], "star", true);
  s.save(f, [old, unknown, { ...old, id: "4" }]);
  assert.equal(s.entries()[0].discovered, rows[0].discovered);
  assert.equal(s.entries()[0].star, 1);
  assert.ok(s.entries().every((p) => !p.seen));
  assert.equal(s.feeds()[0].mode, "body");
  s.db.close();
});
test("refresh cadence, login pause and translation overrides", () => {
  const f = { kind: "rss", updated: 5 },
    b = { ...f, kind: "xBrowser" };
  assert.equal(due(f, 1800004), false);
  assert.equal(due(f, 1800005), true);
  assert.equal(due(b, 1800005), false);
  assert.equal(due(b, 3600005), true);
  assert.equal(due({ ...b, error: browserIssues.login }, 7200005), false);
  assert.equal(automatic({ auto: true }, { mode: "body" }, "list"), false);
  assert.equal(automatic({ auto: false }, { mode: "both" }, "body"), false);
  assert.equal(
    automatic({ auto: true, body: false }, { mode: "body" }, "body"),
    true,
  );
});
test("optional grouping preserves original records", () => {
  const items = [
    "https://example.org/a?utm_medium=z",
    "https://example.org/a",
    "https://example.org/b",
  ].map((href, id) => ({ href, id, title: "News" }));
  assert.equal(filterPosts(items, false).length, 3);
  const result = filterPosts(items, true);
  assert.equal(result.length, 2);
  assert.equal(result[0].related?.[0].id, 1);
  assert.equal("related" in items[0], false);
});
test("RSS reader keeps section, quotation, safe link and video metadata", async () => {
  const { parseFeed } = await import("../src/feed.ts");
  const {
    items: [p],
  } = parseFeed(
    '<rss><channel><item><title>Story</title><description><![CDATA[<h2>Part one</h2><p>Visit <a href="/home">Home</a></p><blockquote>Quote</blockquote>]]></description><enclosure url="https://example.org/a.mp4" type="video/mp4"/></item></channel></rss>',
    "https://example.org/feed",
  );
  assert.ok(p.body[0].heading);
  assert.equal(p.body[1].text, "Visit Home");
  assert.equal(p.body[1].anchors?.[0].url, "https://example.org/home");
  assert.ok(p.body[2].quote);
  assert.ok(p.video);
});
test("RSS and Atom use the publisher's declared site icon, including externally hosted feeds", async () => {
  for (const xml of [
    '<feed><link rel="self" href="https://feeds.example.org/feed"/><link rel="alternate" href="https://publisher.example/blog/"/></feed>',
    "<rss><channel><link>https://publisher.example/blog/</link><image><url>https://example.org/banner.jpg</url></image></channel></rss>",
  ]) {
    const { data } = await findFeed(
      "https://feeds.example.org/feed",
      async (url) =>
        url === "https://publisher.example/blog/"
          ? '<link rel="icon" sizes="16x16" href="16.png"><link rel="apple-touch-icon" sizes="180x180" href="../apple.png"><link rel="icon" sizes="any" href="javascript:void(0)">'
          : xml,
    );
    assert.equal(data.icon, "https://publisher.example/apple.png");
  }
});
test("website lookup failures don't block RSS subscriptions", async () => {
  const { data } = await findFeed("https://example.org/feed", async (url) => {
    if (url.endsWith("/")) throw Error("offline");
    return "<rss><channel><title>Title</title></channel></rss>";
  });
  assert.equal(data.icon, "https://example.org/favicon.ico");
});
test("Instagram profiles default to Chrome and accept dotted handles in either mode", () => {
  const url = "https://www.instagram.com/photo.diary/";
  const auto = detect("instagram.com/Photo.Diary/?igsh=abc");
  assert.equal(auto.kind, "instagramBrowser");
  assert.equal(auto.group, "Instagram");
  assert.equal(address(auto.kind, auto.value), url);
  for (const value of ["@Photo.Diary", "photo.diary", url]) {
    const b = detect(value, "instagramBrowser");
    assert.equal(address(b.kind, b.value), url);
    const h = detect(value, "instagram");
    assert.equal(
      address(h.kind, h.value, "https://hub.example/base"),
      "https://hub.example/base/instagram/user/photo.diary",
    );
  }
  for (const value of [
    "https://instagram.com/p/abc/",
    "instagram.com/reels/",
    "instagram.com.evil.org/abc",
    "a..b",
    "../bad",
    "accounts",
  ]) {
    assert.throws(() => address("instagramBrowser", value));
  }
  assert.equal(detect("@example").kind, "xBrowser");
});

test("unsubscribe keeps starred and saved content with translations and allows resubscription", () => {
  const s = new Store(":memory:");
  const f = {
    name: "Blog",
    url: "https://example.org",
    kind: "rss",
    group: "Blogs",
  };
  const items = ["saved", "star", "discard"].map((id) => ({
    id,
    title: id,
    excerpt: "",
    date: 1,
    body: [{ text: id }],
  }));
  const id = s.save(f, items, true);
  s.mark(["star"], "star", true);
  s.db.exec("INSERT INTO translations VALUES('k','star','result')");
  s.unsubscribe(id, ["saved"]);
  assert.deepEqual(s.feeds(), []);
  assert.equal(s.feeds(true)[0].archived, 1);
  assert.deepEqual(
    s.entries().map((p) => p.id),
    ["saved", "star"],
  );
  assert.equal(s.detail("saved").body[0].text, "saved");
  assert.equal(
    s.db.prepare("SELECT result FROM translations").get()?.result,
    "result",
  );
  assert.throws(() => s.save(f, items));
  s.save(f, items, true);
  assert.equal(s.feeds().length, 1);
  assert.equal(s.entries().find((p) => p.id === "star")?.star, 1);
  s.db.close();
});

test("RSS gallery keeps distinct full photos rather than the thumbnail", async () => {
  const { parseFeed } = await import("../src/feed.ts");
  const [post] = parseFeed(
    '<rss><channel><item><title>Photos</title><media:thumbnail url="https://example.org/thumb"/><media:content type="image/jpeg" url="https://example.org/a"/><media:content medium="image" url="https://example.org/b"/></item></channel></rss>',
    "https://example.org/feed",
  ).items;
  assert.deepEqual(post.body.map((b) => b.image).filter(Boolean), [
    "https://example.org/a",
    "https://example.org/b",
  ]);
});

test("photo feeds default to photos and explicit layout wins", async () => {
  const { listLayout, health } = await import("../src/flow.ts");
  const feed = {
    id: "a",
    kind: "xhsBrowser",
    name: "A",
    url: "https://example.org",
    group: "A",
    attempt: 0,
    updated: 1,
    error: "",
  };
  assert.equal(listLayout(feed, {}, true), "photos");
  assert.equal(listLayout(feed, { a: "standard" }, true), "standard");
  assert.equal(listLayout({ ...feed, kind: "rss" }, {}, true), "compact");
  assert.equal(health(feed, 8 * 86400000), "stale");
  assert.equal(health({ ...feed, error: browserIssues.login }), "login");
  assert.equal(health({ ...feed, error: "404" }), "failed");
});

test("Jike profile shares work with automatic and explicit detection", () => {
  for (const mode of ["auto", "jike"]) {
    const result = detect("分享 https://okjk.co/Gy6lzK。", mode);
    assert.equal(result.kind, "jike");
    assert.equal(result.short, true);
    assert.equal(result.value, "https://okjk.co/Gy6lzK");
  }
  assert.equal(detect("okjk.co.evil.example/abc").short, false);
});

test("author discovery normalizes supported profiles and excludes unsafe or deprecated claims", async () => {
  const { findAuthors } = await import("../src/authors.ts");
  const value = (v: string) => ({ mainsnak: { datavalue: { value: v } } });
  const hits = await findAuthors("Lin", true, async (url) => {
    const q = new URL(url).searchParams;
    if (q.has("search"))
      return JSON.stringify({ search: [{ id: "Q123", label: "Lin" }] });
    assert.equal(q.get("ids"), "Q123");
    return JSON.stringify({
      entities: {
        Q123: {
          claims: {
            P2002: [value("Lin"), value("lin"), value("a/b")],
            P2003: [value("lin.dev")],
            P856: [
              value("javascript:bad"),
              value("https://user:secret@example.org"),
              value("https://example.org"),
            ],
            P3579: [{ ...value("123"), rank: "deprecated" }],
          },
        },
      },
    });
  });
  assert.deepEqual(
    hits[0].links.map((p) => p.url),
    [
      "https://x.com/lin",
      "https://www.instagram.com/lin.dev/",
      "https://example.org/",
    ],
  );
});

test("folding respects author, date, selection and expansion", async () => {
  const { foldTimeline } = await import("../src/flow.ts");
  const posts = ["a", "b", "c", "d", "e"].map((id, i) => ({
    id,
    feed: i === 4 ? "other" : "author",
    social: true,
    date: i < 3 ? 100 : 50,
    title: id,
    excerpt: id,
    seen: 0,
    star: 0,
    discovered: 100,
  }));
  const run = (expanded: string[], selected: string, groups: string[][] = []) =>
    foldTimeline(posts, groups, (id) => id, 100, expanded, selected).list.map(
      (p) => p.id,
    );
  assert.deepEqual(run([], ""), ["a", "d", "e"]);
  assert.equal(run(["a"], "").length, 5);
  assert.equal(run([], "b").length, 5);
  assert.deepEqual(run([], "", [["e", "d"]]), ["a", "d"]);
  assert.equal(posts.length, 5);
});

test("matching bodies fold across different titles but empty posts stay separate", () => {
  const items = [
    { id: "a", title: "A", bodyHash: "text", minutes: 0.3 },
    { id: "b", title: "B", bodyHash: "text", minutes: 0.3 },
    { id: "c", title: "C", bodyHash: "empty", minutes: 0 },
    { id: "d", title: "D", bodyHash: "empty", minutes: 0 },
  ];
  assert.deepEqual(
    filterPosts(items, true).map((p) => p.id),
    ["a", "c", "d"],
  );
});
test("translation waits for a choice on a new library without resetting existing preferences", async (t) => {
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "feeds-choice-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const path = join(dir, "reader.sqlite");
  const store = new Store(path);
  assert.equal(store.prefs.auto, false);
  assert.equal(store.prefs.askTranslation, true);
  store.prefs = {
    ...store.prefs,
    auto: true,
    askTranslation: false,
    target: "ja",
  };
  store.db.close();
  const restored = new Store(path);
  assert.equal(restored.prefs.auto, true);
  assert.equal(restored.prefs.target, "ja");
  assert.equal(restored.prefs.askTranslation, false);
  restored.db.close();
});

test("repeated browser transport failures back off and cap at eight hours", async () => {
  const { nextRefresh } = await import("../src/flow.ts");
  for (const [kind, error] of [
    ["xBrowser", "无法打开 X，请检查网络连接。"],
    ["qiemanBrowser", "且慢暂时无法加载动态，请稍后重试。"],
  ])
    assert.deepEqual(
      [1, 2, 3, 4, 5].map(
        (failures) =>
          nextRefresh({ kind, error, updated: 0, failures }) / 3600000,
      ),
      [1, 2, 4, 8, 8],
    );
});
