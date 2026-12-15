import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { extractPosts, xFeed } from "../src/x.js";
import { visibleCards, cards } from "../src/social.js";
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
      await page.setContent(`<div class="Profile-main"><div class="List-item"><h2 class="ContentItem-title"><a href="https://www.zhihu.com/question/123">question</a></h2></div></div>
 <article><a title="12:00" href="https://weibo.com/1234/example">time</a><div class="detail_wbtext">post</div></article>
 <section class="note-item"><a class="cover" href="https://www.xiaohongshu.com/explore/6065978600000000010076c6"></a><span class="title">note</span></section>`);
      for (const [kind, expected] of Object.entries({
        zhihuBrowser: "question",
        weiboBrowser: "post",
        xhsBrowser: "note",
      })) {
        const [item] = await page
          .locator(cards[kind])
          .evaluateAll(visibleCards, kind);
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
        .locator(cards.zhihuBrowser)
        .evaluateAll(visibleCards, "zhihuBrowser");
      assert.equal(
        answer.href,
        "https://www.zhihu.com/question/123/answer/456",
      );
      assert.equal(answer.date, "2026-01-03");
      const [note] = await page
        .locator(cards.xhsBrowser)
        .evaluateAll(visibleCards, "xhsBrowser");
      assert.equal(note.date, 1700000000123);
    } finally {
      await browser.close();
    }
  },
);
