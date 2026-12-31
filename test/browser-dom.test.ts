import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { collectPosts, extractPosts, xFeed } from "../src/adapters/x.ts";
import { profiles } from "../src/adapters/index.ts";
test(
  "Chrome reads both X article layouts and extracts profile cards",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async () => {
    const b = await chromium.launch({
      channel: "chrome",
      chromiumSandbox: true,
    });
    try {
      const page = await b.newPage();
      await page.setContent(`<base href="https://x.com/"><article data-testid="tweet"><a href="/test/status/123"><time datetime="2026-01-01">Jan</time></a><div data-testid="tweetText">Old layout</div></article>
 <article><a href="/test/status/2132579380165849579">Today</a><div><span class="text-[length:inherit]">New </span><a>layout</a></div></article>`);
      const f = xFeed("https://x.com/test", await page.evaluate(extractPosts));
      assert.deepEqual(
        f.items.map((i) => i.body[0].text),
        ["Old layout", "New layout"],
      );
      assert.equal(
        new Date(f.items[1].date).toISOString().slice(0, 10),
        "2026-12-14",
      );
      await page.setContent(`<main style="height:4400px"><article><a href="/test/status/1">one</a></article></main><script>
        addEventListener("scroll",()=>{if(scrollY>3300)document.querySelector("article").innerHTML='<a href="/test/status/2">two</a>'})
      </script>`);
      const collected = await collectPosts(page);
      assert.deepEqual(
        [...new Set(collected.map((p) => p.path))],
        ["/test/status/1", "/test/status/2"],
      );
      await page.setContent(`<div class="Profile-main"><div class="List-item"><h2 class="ContentItem-title"><a href="https://www.zhihu.com/question/123">question</a></h2></div></div>
 <article><a title="12:00" href="https://weibo.com/1234/example">time</a><div class="detail_wbtext">post</div></article>
 <section class="note-item"><a class="cover" href="https://www.xiaohongshu.com/explore/6065978600000000010076c6"></a><span class="title">note</span></section>`);
      for (const [kind, expected] of Object.entries({
        zhihuBrowser: "question",
        weiboBrowser: "post",
        xhsBrowser: "note",
      })) {
        const [item] = await page
          .locator(profiles[kind].selector)
          .evaluateAll(profiles[kind].extract);
        assert.equal(item.title || item.text, expected);
      }
    } finally {
      await b.close();
    }
  },
);
test(
  "profile metadata matches by note ID and answer links win over question metadata",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async () => {
    const browser = await chromium.launch({
      channel: "chrome",
      chromiumSandbox: true,
    });
    try {
      const page = await browser.newPage();
      await page.setContent(
        '<base href="https://www.zhihu.com/"><div class="Profile-main"><div class="List-item"><div class="ContentItem"><meta itemprop="url" content="https://www.zhihu.com/question/123"><h2 class="ContentItem-title"><a href="/question/123/answer/456">Title</a></h2><meta itemprop="dateCreated" content="2026-01-03"><meta itemprop="dateModified" content="2026-04-01"><div class="RichContent-inner">Body</div></div></div></div><section class="note-item"><a class="cover" href="https://www.xiaohongshu.com/explore/abc?ref=test"></a></section>',
      );
      await page.evaluate(() => {
        window.__INITIAL_STATE__ = {
          user: {
            notes: {
              value: [
                [
                  { noteCard: { noteId: "other", time: 1 } },
                  {
                    noteCard: {
                      noteId: "abc",
                      time: 1700000000123,
                      lastUpdateTime: 1700000000124,
                    },
                  },
                ],
              ],
            },
          },
        };
      });
      const [answer] = await page
        .locator(profiles.zhihuBrowser.selector)
        .evaluateAll(profiles.zhihuBrowser.extract);
      assert.equal(
        answer.href,
        "https://www.zhihu.com/question/123/answer/456",
      );
      assert.equal(answer.date, "2026-01-03");
      const [note] = await page
        .locator(profiles.xhsBrowser.selector)
        .evaluateAll(profiles.xhsBrowser.extract);
      assert.equal(note.date, 1700000000123);
    } finally {
      await browser.close();
    }
  },
);

test(
  "Instagram profile grid preserves images and links while excluding foreign accounts",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const { readProfile } = await import("../src/social.ts");
    const browser = await chromium.launch({
      channel: "chrome",
      chromiumSandbox: true,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    const url = "https://www.instagram.com/photo.diary/";
    await page.route("**/*", (r) =>
      r.request().url() === url
        ? r.fulfill({
            contentType: "text/html",
            body: `<main>
  <header><img src="https://s.cdninstagram.com/avatar.jpg"></header>
  <a href="/photo.diary/p/ABC/?ref=x"><img alt="Morning light" src="https://s.cdninstagram.com/1.jpg"></a>
  <a href="/reel/XYZ/"><img src="https://s.cdninstagram.com/2.jpg"><time datetime="2026-01-01"></time></a>
  <a href="/other/p/wrong/"><img alt="Other"></a>
  <a href="https://example.org/p/wrong/"><img alt="Wrong"></a></main>`,
          })
        : r.abort(),
    );
    await page.goto(url);
    const feed = await readProfile(page, url, profiles.instagramBrowser);
    assert.equal(feed.title, "@photo.diary");
    assert.equal(feed.items.length, 2);
    assert.equal(feed.items[0].image, "https://s.cdninstagram.com/1.jpg");
    assert.equal(feed.items[0].excerpt, "Morning light");
    assert.equal(feed.items[0].date, 0);
    assert.equal(feed.items[1].href, "https://www.instagram.com/reel/XYZ/");
    assert.equal(feed.items[1].date, Date.parse("2026-01-01"));
  },
);
test(
  "X keeps the outer post and the quoted status and article",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const browser = await chromium.launch({
      channel: "chrome",
      chromiumSandbox: true,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.setContent(`<base href="https://x.com/"><article><a href="/demo/status/42"><time></time></a>
<div data-testid="tweetText">recommended reading.</div>
<div role="link"><a href="/source/status/13"><time></time></a>
<div data-testid="tweetText">Read <a href="https://example.org/article">example.org/a…</a></div></div></article>`);
    const post = xFeed("https://x.com/demo", await page.evaluate(extractPosts))
      .items[0];
    assert.equal(post.href, "https://x.com/demo/status/42");
    assert.deepEqual(
      post.body[1].anchors.map((a: { url: string }) => a.url),
      ["https://x.com/source/status/13", "https://example.org/article"],
    );
  },
);

test(
  "queued X refreshes try headless first and share one minimized fallback and release the profile before other jobs",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const { BrowserProvider } = await import("../src/browser.ts");
    const { mkdtempSync, rmSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "feeds-batch-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const reader = new BrowserProvider(dir);
    const launch = reader.launch.bind(reader);
    const calls = t.mock.method(chromium, "launchPersistentContext");
    let status = 200;
    reader.launch = async (...args) => {
      const ctx = await launch(...args);
      await ctx.route("**/*", (route) =>
        route.fulfill({
          status: args[0] ? status : 200,
          contentType: "text/html",
          body: args[0]
            ? '<article><a href="/other/status/123">Other</a></article>'
            : '<article data-testid="tweet"><a href="/test/status/123"><time datetime="2026-01-01">Jan</time></a><div data-testid="tweetText">Updated silently</div></article>',
        }),
      );
      return ctx;
    };
    const refresh = () =>
      reader.enqueue(
        () => reader.read("https://x.com/test", "xBrowser", true),
        true,
      );
    const results = await Promise.all([
      refresh(),
      refresh(),
      reader.enqueue(async () => {}, true),
    ]);
    assert.equal(calls.mock.callCount(), 2);
    assert.equal(calls.mock.calls[0].arguments[1]?.headless, true);
    assert.equal(calls.mock.calls[1].arguments[1]?.headless, false);
    assert.deepEqual(calls.mock.calls[1].arguments[1]?.args, [
      "--start-minimized",
    ]);
    assert.equal(results[0].items[0].excerpt, "Updated silently");
    assert.equal(results[1].items[0].excerpt, "Updated silently");
    status = 403;
    assert.equal((await refresh()).items.length, 1);
    assert.equal(calls.mock.callCount(), 4);
    assert.equal(
      await reader.postText(
        "xBrowser",
        "https://x.com/test",
        "https://x.com/test/status/123",
      ),
      "Updated silently",
    );
    assert.equal(calls.mock.callCount(), 6);
    status = 429;
    await assert.rejects(refresh(), /限制/);
    assert.equal(calls.mock.callCount(), 7);
    assert.equal(reader.loginOpen(), false);
  },
);

test(
  "Weibo keeps the profile avatar when its response arrives after the posts",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const { BrowserProvider } = await import("../src/browser.ts");
    const { mkdtempSync, rmSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(tmpdir() + "/feeds-avatar-");
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const url = "https://weibo.com/u/1234";
    const icon = "https://tva4.sinaimg.cn/avatar.png";
    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const reader = new BrowserProvider(dir);
    const launch = reader.launch.bind(reader);
    reader.launch = async (...args) => {
      assert.equal(args[0], true);
      const context = await launch(...args);
      await context.route(url, (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `<div class="avatar_profile"><img class="woo-avatar-img" src="${icon}"></div>
          <article><a title="12:00" href="https://weibo.com/1234/example">time</a><div class="detail_wbtext">post</div></article>`,
        }),
      );
      await context.route(icon, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1900));
        await route.fulfill({
          contentType: "image/png",
          body: Buffer.from(png, "base64"),
        });
      });
      return context;
    };
    const feed = await reader.read(url, "weiboBrowser", false);
    assert.equal(feed.icon, "data:image/png;base64," + png);
  },
);

test(
  "Chrome expands Chinese and English X posts before collecting the timeline",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async () => {
    const browser = await chromium.launch({
      channel: "chrome",
      chromiumSandbox: true,
    });
    try {
      const page = await browser.newPage();
      await page.setContent(`<base href="https://x.com/">
        ${["显示更多", "Show more"]
          .map(
            (label, i) => `
          <article><a href="/test/status/${i}">Today</a>
          <div><span id="post${i}-text"><span class="text-[length:inherit]">Start</span></span>
          <button type="button" onclick="setTimeout(() => {this.previousElementSibling.firstChild.append(' to end');this.remove()}, 25)">${label}</button></div>
          <button onclick="document.title='unrelated'">Show more</button></article>`,
          )
          .join("")}`);
      const feed = xFeed("https://x.com/test", await collectPosts(page));
      assert.deepEqual(
        feed.items.map((item) => item.body[0].text),
        ["Start to end", "Start to end"],
      );
      assert.equal(await page.title(), "");
    } finally {
      await browser.close();
    }
  },
);

test(
  "profile text excludes controls and keeps literal ellipses and short posts",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const browser = await chromium.launch({
      channel: "chrome",
      chromiumSandbox: true,
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    const { readProfile } = await import("../src/social.ts");
    const url = "https://weibo.com/u/123";
    await page.route("**/*", (r) =>
      r.fulfill({
        contentType: "text/html; charset=utf-8",
        body: `
 <article><a href="/123/a" title="12:00"></a><div class="wbpro-feed-content"><div class="_wbtext_1">短<span class="expand" onclick="this.parentElement.innerHTML='短文。<span class=collapse>收起</span>'">显示更多...</span></div><div>进入专栏</div></div></article>
 <article><a href="/123/b" title="12:00"></a><div class="_wbtext_2">还有更多...</div></article>`,
      }),
    );
    const feed = await readProfile(page, url, profiles.weiboBrowser);
    assert.deepEqual(
      feed.items.map((i) => i.body[0].text),
      ["短文。", "还有更多..."],
    );
    assert.ok(feed.items.every((i) => !i.folded));
  },
);

test(
  "post details use the matching note or caption, including short text",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const { readPostText } = await import("../src/adapters/detail.ts");
    const browser = await chromium.launch({
      channel: "chrome",
      chromiumSandbox: true,
    });
    t.after(() => browser.close());
    const id = "6065978600000000010076c6";
    const profile = "https://www.xiaohongshu.com/user/profile/" + id;
    const note = "https://www.xiaohongshu.com/explore/" + id;
    const ig = "https://www.instagram.com/";
    const cases = [
      [
        "instagramBrowser",
        ig + "demo/",
        ig + "reel/ABC/",
        '<script type="application/json">[{"code":"XYZ","caption":{"text":"Other"}},{"code":"ABC","caption":{"text":"Caption"}}]</script>',
        "Caption",
      ],
      [
        "xhsBrowser",
        profile,
        note,
        '<div id="detail-title">Title</div><div id="detail-desc">Full note</div>',
        "Title\n\nFull note",
      ],
      [
        "instagramBrowser",
        ig + "demo/",
        ig + "p/ABC/",
        '<main><article><a href="/p/other/"><time></time></a><h1>Wrong</h1></article><article><a href="/p/ABC/"><time></time></a><h1>Hi!</h1></article></main>',
        "Hi!",
      ],
      [
        "zhihuBrowser",
        "https://www.zhihu.com/people/demo",
        "https://www.zhihu.com/question/1/answer/2",
        '<div class="QuestionAnswer-content"><div class="RichContent-inner"><div class="RichText">Answer</div></div></div>',
        "Answer",
      ],
      [
        "xBrowser",
        "https://x.com/demo",
        "https://x.com/demo/status/1",
        '<article><a href="/demo/status/1">now</a><div data-testid="tweetText">Po<button data-testid="tweet-text-show-more-link" onclick="this.replaceWith(&quot;st&quot;)">Show more...</button></div></article>',
        "Post",
      ],
      [
        "weiboBrowser",
        "https://weibo.com/u/123",
        "https://weibo.com/123/a",
        '<article><a href="/123/a" class="_time_example"></a><div class="_wbtext_1">Short</div></article>',
        "Short",
      ],
    ];
    for (const [kind, account, href, body, expected] of cases) {
      const page = await browser.newPage();
      await page.context().route("**/*", (route) => {
        const u = route.request().url();
        if (u === profile)
          return route.fulfill({
            contentType: "text/html",
            body: `<section class="note-item"><a href="${note}?xsec_token=sample&track=no">note</a></section>`,
          });
        return u === (href === note ? note + "?xsec_token=sample" : href)
          ? route.fulfill({ contentType: "text/html", body })
          : route.abort();
      });
      await assert.rejects(
        readPostText(page, kind, account, "https://example.org/post"),
      );
      assert.equal(await readPostText(page, kind, account, href), expected);
      await page.close();
    }
  },
);
