import test from "node:test";
import assert from "node:assert/strict";
import { hash, parseFeed, readOPML, exportOPML } from "../src/feed.ts";
import { Store } from "../src/store.ts";
import { needs, address } from "../src/common.ts";
import { download } from "../src/net.ts";
const base = "https://example.org/rss";
const xml =
  '<rss version="2.0"><channel><title>A &amp; B</title><item><title>News</title><guid>1</guid><link>https://example.org/1</link><description><![CDATA[<p>Hello</p><img src="/a.png"><script>alert(1)</script>]]></description></item></channel></rss>';
test("RSS preserves title and safe text with media", () => {
  const f = parseFeed(xml, base);
  assert.equal(f.title, "A & B");
  assert.deepEqual(f.items[0].body, [
    { text: "Hello" },
    { image: "https://example.org/a.png" },
  ]);
});
test("Atom supports published dates, encoded HTML and relative links", () => {
  const f = parseFeed(
    '<feed><title>Notes</title><entry><id>2</id><link href="/post"/><published>2026-12-09T00:00:00Z</published><content type="html">&lt;p&gt;One&lt;/p&gt;&lt;p&gt;Two&lt;/p&gt;</content></entry></feed>',
    base,
  );
  assert.equal(f.items[0].body.length, 2);
  assert.equal(f.items[0].href, "https://example.org/post");
  assert.ok(f.items[0].date);
});
test("refuse HTML error pages and DTDs", () => {
  assert.throws(() => parseFeed("<html/>", base));
  assert.throws(() => parseFeed("<!DOCTYPE rss><rss/>", base));
});
test("RSSHub IDs, profiles and route prefixes", () => {
  for (const [kind, input, path] of [
    ["x", "@test", "twitter/user/test"],
    ["x", "https://x.com/test", "twitter/user/test"],
    ["jike", "https://m.okjike.com/users/abc-1", "jike/user/abc-1"],
    [
      "zhihu",
      "https://www.zhihu.com/people/user",
      "zhihu/people/activities/user",
    ],
    ["answers", "user", "zhihu/people/answers/user"],
    ["posts", "user", "zhihu/posts/people/user"],
    ["hub", "rsshub://github/test", "github/test"],
  ])
    assert.equal(address(kind, input, base), base + "/" + path);
  assert.throws(() => address("x", "https://other.org/user", base));
  assert.throws(() => address("rss", "file:///etc/passwd"));
});
test("no unexpected local fetch or private DNS destination", async () => {
  for (const url of [
    "http://localhost:8123/",
    "http://[::1]/",
    "http://192.168.1.1/",
  ])
    await assert.rejects(download(url), /公开地址/);
});
test("OPML grouping, escaping and deduplication", () => {
  const row = {
    name: "A & B",
    url: base + "?a=1&b=2",
    group: '组 "A"',
    kind: "rss",
  };
  assert.deepEqual(readOPML(exportOPML([row, row])), [row]);
});
test("SQLite retains flags on refresh and cascades unsubscribe", () => {
  const db = new Store(":memory:"),
    items = parseFeed(xml, base).items;
  const id = db.save(
    { url: base, name: "Example", kind: "rss", group: "test" },
    items,
    true,
  );
  for (let field of ["star", "seen"] as const)
    db.mark([items[0].id], field, true);
  db.save(db.feeds()[0], items);
  assert.equal(db.entries().length, 1);
  assert.equal(db.entries()[0].star, 1);
  assert.equal(db.entries()[0].seen, 1);
  assert.equal(db.detail(items[0].id).body[0].text, "Hello");
  db.db.prepare("DELETE FROM feeds WHERE id=?").run(id);
  assert.deepEqual(db.entries(), []);
  db.db.close();
});
test("skip same-language text for the main reading paths", () => {
  assert.equal(needs("今天读完了 RSS 指南", "zh-CN"), false);
  assert.equal(needs("Hello!", "zh-CN"), true);
  assert.equal(needs("Hello!", "en"), false);
  assert.equal(needs("新しい記事", "zh-CN"), true);
});
test("RSSHub OPML scheme resolves with chosen instance", () => {
  assert.equal(
    readOPML(
      '<opml><body><outline xmlUrl="rsshub://jike/user/example"/></body></opml>',
      base,
    )[0].url,
    base + "/jike/user/example",
  );
});
test("X feed errors distinguish missing configuration from unavailable public posts", async (t) => {
  const { createServer } = await import("node:http");
  const server = createServer((req, res) => {
    res.writeHead(503);
    res.end(
      req.url?.endsWith("one")
        ? "Twitter API is not configured"
        : "x.com shows logged-out visitors no posts of demo",
    );
  });
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  t.after(() => server.close());
  const hub =
    "http://127.0.0.1:" +
    (server.address() as import("node:net").AddressInfo).port;
  await assert.rejects(
    download(address("x", "@one", hub), hub),
    /未配置 X 接口/,
  );
  await assert.rejects(download(address("x", "@demo", hub), hub), /未登录 X/);
  await assert.rejects(download(hub + "/other", hub), /HTTP 503/);
});
test("OPML keeps RSSHub routes separate from plain feeds", () => {
  const rows = [
    "instagram",
    "jike",
    "x",
    "answers",
    "posts",
    "zhihu",
    "hub",
  ].map((kind) => ({
    kind,
    name: kind,
    url: "https://hub.example/" + kind,
    group: "Hub",
  }));
  assert.deepEqual(readOPML(exportOPML(rows)), rows);
});

test("an edit timestamp is not a publication date", () => {
  const [unknown, dated] = parseFeed(
    "<feed><entry><title>A</title><updated>2026-12-15T10:00:00Z</updated></entry><entry><title>B</title><published>2020-01-01T00:00:00Z</published><updated>2026-12-15T10:00:00Z</updated></entry></feed>",
    base,
  ).items;
  assert.equal(unknown.date, 0);
  assert.equal(unknown.id, hash(base, ["A", Date.UTC(2026, 11, 15, 10), ""]));
  assert.equal(dated.date, Date.UTC(2020, 0, 1));
});
test("ASCII alone does not mean English", () => {
  assert.ok(needs("Bonjour tout le monde", "en"));
  assert.ok(needs("Hola mundo", "en"));
  for (const word of ["Hola!", "Danke", "Adios"]) assert.ok(needs(word, "en"));
  assert.equal(needs("This is an English sentence.", "en"), false);
});

test("reader extracts the article, resolves links and omits page chrome", async () => {
  const { extractArticle } = await import("../src/feed.ts");
  const body = extractArticle(
    '<nav>Menu</nav><article><h2>Title</h2><p>Text <a href="/more">More</a></p><img src="cover.jpg"><aside>Ads</aside><script>bad()</script></article><footer>Footer</footer>',
    "https://example.org/post",
  );
  assert.deepEqual(
    body.map((b) => b.text || b.image),
    ["Title", "Text More", "https://example.org/cover.jpg"],
  );
  assert.equal(body[1].anchors?.[0].url, "https://example.org/more");
  assert.deepEqual(
    extractArticle("<form>Sign in</form>", "https://example.org"),
    [],
  );
});

test("Jike fallback keeps only this profile's posts and safe images", async () => {
  const { parseJike } = await import("../src/feed.ts");
  const user = { username: "author", screenName: "Author" };
  const post = {
    user,
    id: "abc",
    type: "ORIGINAL_POST",
    content: "Text",
    createdAt: "2026-01-20T10:00:00Z",
    pictures: [
      { picUrl: "javascript:bad" },
      { picUrl: "https://example.org/a.jpg" },
    ],
  };
  const html =
    '<script id="__NEXT_DATA__">' +
    JSON.stringify({
      props: {
        pageProps: {
          user,
          posts: [post, { ...post, user: { username: "wrong" } }],
        },
      },
    }) +
    "</script>";
  const url = "https://rsshub.app/jike/user/author";
  const data = parseJike(html, url, "author");
  assert.equal(data.items.length, 1);
  assert.equal(data.items[0].href, "https://m.okjike.com/originalPosts/abc");
  assert.equal(data.items[0].date, Date.parse(post.createdAt));
  assert.deepEqual(data.items[0].body, [
    { text: "Text" },
    { image: "https://example.org/a.jpg" },
  ]);
  assert.throws(() => parseJike(html, url, "other"));
});
test("TUN addresses are accepted only as DNS results, never literal URLs", async () => {
  const { publicDestination } = await import("../src/net.ts");
  for (const ip of ["198.18.0.63", "198.19.255.255"]) {
    assert.ok(publicDestination("example.org", ip));
    await assert.rejects(download("http://" + ip), /公开地址/);
  }
  for (const ip of [
    "127.0.0.1",
    "192.168.0.2",
    "::1",
    "::ffff:127.0.0.1",
    "169.254.1.1",
    "198.51.100.1",
  ])
    assert.ok(!publicDestination("example.org", ip));
});
