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

test("fragment permalinks stay distinct and inline links retain their destinations", () => {
  const items = parseFeed(
    "<rss><channel>" +
      ["a", "b"]
        .map(
          (key) =>
            `<item><title>${key}</title><link>https://example.org/day#${key}</link><description><![CDATA[<a href="#note">note</a>]]></description></item>`,
        )
        .join("") +
      "</channel></rss>",
    base,
  ).items;
  assert.deepEqual(
    items.map((i) => i.href),
    ["https://example.org/day#a", "https://example.org/day#b"],
  );
  assert.equal(
    items[0].body[0].anchors?.[0].url,
    "https://example.org/day#note",
  );
  const s = new Store(":memory:");
  const f = { url: base, name: "News", kind: "rss", group: "Blog" };
  const oldId = hash(base, "https://example.org/day");
  s.save(
    f,
    [
      {
        ...items[1],
        id: oldId,
        href: "https://example.org/day",
        body: [
          {
            text: "note",
            anchors: [{ label: "note", url: "https://example.org/day" }],
          },
        ],
      },
    ],
    true,
  );
  s.mark([oldId], "star", true);
  s.save(f, items);
  s.save(f, items.slice().reverse());
  assert.equal(s.entries().length, 2);
  assert.equal(s.entries().find((p) => p.star)?.title, "b");
  s.db.close();
});

test("Atom XHTML preserves mixed paragraphs and linked text", () => {
  const feed = parseFeed(
    `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Article</title>
    <content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>One <a href="/a">two</a> three</p><p>正文</p></div></content></entry></feed>`,
    base,
  );
  assert.deepEqual(feed.items[0].body, [
    {
      text: "One two three",
      anchors: [{ label: "two", url: "https://example.org/a" }],
    },
    { text: "正文" },
  ]);
});

test("same-title fragments keep legacy history when a base link appears", () => {
  const href = "https://example.org/day";
  const f = { url: base, name: "News", kind: "rss", group: "" };
  const parse = (keys: string[]) =>
    parseFeed(
      "<rss><channel>" +
        keys
          .map(
            (k) =>
              `<item><title>Digest</title><link>${href}${k}</link><description>${k || "overview"}</description></item>`,
          )
          .join("") +
        "</channel></rss>",
      base,
    ).items;
  for (const keys of [["#a", "#b"], ["#b", "#a"], ["", "#a", "#b"], ["#b"]]) {
    const s = new Store(":memory:");
    const id = hash(base, href);
    s.save(f, [{ ...parse(["#b"])[0], id, href }], true);
    s.mark([id], "star", true);
    s.syncLater("web", [id]);
    if (keys.length === 1) {
      s.save(f, parse([""]));
      s.save(f, parse([""]));
      assert.equal(s.entries().length, 1);
    }
    for (const batch of [keys, ["#a", "#b", ""], ["", "#b", "#a"], [""]]) {
      s.save(f, parse(batch));
      assert.equal(s.entries().find((p) => p.star)?.href, href + "#b");
      if (keys.length === 1)
        assert.ok(s.entries().some((p) => p.href === href && !p.star));
    }
    assert.equal(new Set(s.entries().map((p) => p.href)).size, 3);
    assert.equal(s.entries().length, 3);
    s.mark([id], "star", false);
    s.unsubscribe(hash(base), []);
    assert.deepEqual(
      s.entries().map((p) => p.href),
      [href + "#b"],
    );
    s.db.close();
  }
});
test("prefixed Atom XHTML preserves paragraphs, anchors and media", () => {
  const [entry] = parseFeed(
    `<feed xmlns:x="http://www.w3.org/1999/xhtml"><entry><content type="xhtml"><x:div><x:p>A</x:p><x:p><x:a href="/a#b">B</x:a></x:p><x:img src="/p.png"/></x:div></content></entry></feed>`,
    base,
  ).items;
  assert.deepEqual(entry.body, [
    { text: "A" },
    { text: "B", anchors: [{ label: "B", url: "https://example.org/a#b" }] },
    { image: "https://example.org/p.png" },
  ]);
});
test("long feed summaries are distinguishable from full content", () => {
  const summary = "summary ".repeat(80);
  for (const xml of [
    `<feed><entry><link href="/a"/><summary>${summary}</summary></entry></feed>`,
    `<feed><entry><link href="/a"/><content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"/></content><summary>${summary}</summary></entry></feed>`,
    `<rss><channel><item><link>/a</link><description>${summary}</description></item></channel></rss>`,
  ]) {
    const [post] = parseFeed(xml, base).items;
    assert.equal(post.summaryOnly, true);
    assert.equal(post.body[0].text, summary.trim());
  }
  assert.equal(
    parseFeed(
      '<feed><entry><link href="/a"/><content>Full text</content></entry></feed>',
      base,
    ).items[0].summaryOnly,
    false,
  );
});
test("redirected feeds send validators only to the same final URL", async (t) => {
  const { default: http } = await import("node:http");
  const { Readable } = await import("node:stream");
  const { readRSS } = await import("../src/rss.ts");
  const sent: (string | undefined)[] = [];
  let target = "/feed";
  t.mock.method(
    http,
    "get",
    (
      u: URL,
      options: { headers: Record<string, string> },
      callback: (res: unknown) => void,
    ) => {
      const tag = options.headers["If-None-Match"];
      sent.push(tag);
      const redirect = u.pathname === "/start";
      const res = Object.assign(Readable.from([Buffer.from(xml)]), {
        statusCode: redirect ? 301 : tag ? 304 : 200,
        headers: redirect ? { location: target } : { etag: '"abc"' },
      });
      callback(res);
      return res;
    },
  );
  const url = "http://1.1.1.1/start";
  const read = (previous?: import("../src/types.ts").Validators) =>
    readRSS(url, "rss", "", url, true, previous);
  const first = await read();
  assert.equal((await read(first.validators)).unchanged, true);
  target = "/other";
  assert.equal((await read(first.validators)).items.length, 1);
  assert.deepEqual(sent, [
    undefined,
    undefined,
    undefined,
    '"abc"',
    undefined,
    undefined,
  ]);
});
test("linkless article upgrades in place when the new parser finds its body", () => {
  for (const xml of [
    '<feed><entry><title>Example</title><content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>My article</p></div></content></entry></feed>',
    '<rss><channel><item><title>Example</title><content type="text"/><description>My article</description></item></channel></rss>',
  ]) {
    const f = { url: base, name: "Blog", kind: "rss", group: "" };
    const s = new Store(":memory:");
    const id = hash(base, ["Example", 0, ""]);
    s.save(
      f,
      [
        {
          id,
          title: "Example",
          date: 0,
          excerpt: "Example",
          body: [{ text: "Example" }],
        },
      ],
      true,
    );
    s.mark([id], "star", true);
    s.save(f, parseFeed(xml, base).items);
    assert.equal(s.entries().length, 1);
    assert.equal(s.entries()[0].star, 1);
    assert.equal(s.detail(id).body[0].text, "My article");
    if (xml.includes("xhtml")) {
      s.save(
        f,
        parseFeed(
          xml.replace("My article", 'My <a href="/a">article</a>'),
          base,
        ).items,
      );
      assert.equal(s.entries().length, 1);
      assert.equal(
        s.detail(id).body[0].anchors?.[0].url,
        "https://example.org/a",
      );
    }
    s.save(
      f,
      parseFeed(xml.replace("My article", "Different article"), base).items,
    );
    assert.equal(s.entries().length, 2);
    assert.equal(s.entries().find((p) => p.star)?.excerpt, "My article");
    s.db.close();
  }
});
test("legacy fragments retain history across anchor label and XHTML parsing changes", () => {
  const href = "https://example.org/day";
  const title = "Example";
  const f = { url: base, name: "News", kind: "rss", group: "" };
  const label = href + "#note";
  for (const [xml, body] of [
    [
      `<rss><channel><item><title>Example</title><link>${href}#post</link><description><![CDATA[<a href="#note">${label}</a>]]></description></item></channel></rss>`,
      [{ text: label, anchors: [{ label, url: href }] }],
    ],
    [
      `<feed><entry><title>Example</title><link href="${href}#post"/><content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>My article</p></div></content></entry></feed>`,
      [{ text: title }],
    ],
  ] as [string, import("../src/types.ts").Block[]][]) {
    const db = new Store(":memory:");
    const id = hash(base, href);
    db.save(
      f,
      [{ id, title, href, date: 0, excerpt: body[0].text!, body }],
      true,
    );
    db.mark([id], "star", true);
    db.save(f, parseFeed(xml, base).items);
    assert.deepEqual(
      db.entries().map((p) => [p.href, p.star]),
      [[href + "#post", 1]],
    );
    db.db.close();
  }
});
test("Atom XHTML resolves relative targets against inherited XML bases", () => {
  const [post] = parseFeed(
    `<feed xml:base="https://site.example/"><entry xml:base="posts/"><link href="https://example.org/day"/><content type="xhtml" xml:base="dir/"><div xmlns="http://www.w3.org/1999/xhtml"><p><a href="foo#bar">Read</a></p><div xml:base="../"><img src="cover.png"/></div></div></content></entry></feed>`,
    base,
  ).items;
  assert.equal(
    post.body[0].anchors?.[0].url,
    "https://site.example/posts/dir/foo#bar",
  );
  assert.equal(post.body[1].image, "https://site.example/posts/cover.png");
});

test("legacy bare permalinks still update in place when both title and body change", () => {
  const s = new Store(":memory:");
  const f = { name: "Blog", url: base, kind: "rss", group: "" };
  const href = "https://example.org/post";
  const id = hash(base, href);
  s.save(
    f,
    [
      {
        id,
        href,
        title: "First",
        date: 0,
        body: [{ text: "Original" }],
        excerpt: "Original",
      },
    ],
    true,
  );
  s.mark([id], "star", true);
  for (const title of ["Update", "Correction"]) {
    s.save(
      f,
      parseFeed(
        `<rss><channel><item><link>${href}</link><title>${title}</title><description>${title} text</description></item></channel></rss>`,
        base,
      ).items,
    );
    assert.deepEqual(
      s.entries().map((p) => [p.id, p.title, p.star]),
      [[id, title, 1]],
    );
  }
  s.db.close();
});
test("an identical bare permalink keeps its old ID when a fragment appears", () => {
  for (const inline of [false, true]) {
    const s = new Store(":memory:");
    const f = { name: "Blog", url: base, kind: "rss", group: "" };
    const href = "https://example.org/day";
    const id = hash(base, href);
    s.save(
      f,
      [
        {
          id,
          href,
          title: "Digest",
          date: 0,
          body: inline
            ? [{ text: "Digest", anchors: [{ label: "Digest", url: href }] }]
            : [{ text: "Digest" }],
          excerpt: "Digest",
        },
      ],
      true,
    );
    s.mark([id], "star", true);
    for (const batch of [["#a", ""], ["", "#a"], ["#a"]]) {
      const xml =
        "<rss><channel>" +
        batch
          .map(
            (key) =>
              `<item><title>Digest</title><link>${href}${key}</link>${inline ? '<description><![CDATA[<a href="#note">Digest</a>]]></description>' : ""}</item>`,
          )
          .join("") +
        "</channel></rss>";
      s.save(f, parseFeed(xml, base).items);
      assert.equal(s.entries().find((p) => p.star)?.href, href);
      assert.equal(s.entries().length, 2);
    }
    s.db.close();
  }
});
test("an explicit GUID reserves its ID ahead of legacy fragment matches", () => {
  const s = new Store(":memory:");
  const f = { name: "Blog", url: base, kind: "rss", group: "" };
  const href = "https://example.org/day";
  const id = hash(base, href);
  const parse = (keys: string[]) =>
    parseFeed(
      "<rss><channel>" +
        keys
          .map(
            (k) =>
              `<item>${k ? "" : "<guid>" + href + "</guid>"}<title>Digest</title><link>${href}${k}</link><description>Same</description></item>`,
          )
          .join("") +
        "</channel></rss>",
      base,
    ).items;
  s.save(f, parse([""]), true);
  s.mark([id], "star", true);
  for (const keys of [["", "#a"], ["#a", ""], ["#a"]]) {
    s.save(f, parse(keys));
    assert.equal(s.entries().length, 2);
    assert.equal(s.entries().find((p) => p.star)?.href, href);
  }
  s.db.close();
});
