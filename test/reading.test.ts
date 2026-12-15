import test from "node:test";
import assert from "node:assert/strict";
import { prose, readingBlocks, translationParts } from "../src/reading.ts";
import { parseFeed } from "../src/feed.ts";

test("keep post links once, separate from translation", () => {
  const body = [
    {
      text: "let's make a real GOTY\n\nx.com/i/broadcasts/2…\ntwitch.tv/example_channel\nkick.com/example_channel",
    },
  ];
  const blocks = readingBlocks(body);
  assert.equal(blocks.length, 2);
  assert.equal(blocks.map((b) => b.text).join("\n\n"), body[0].text);
  assert.deepEqual(translationParts({ social: true, body })[0].lines, [
    "",
    "let's make a real GOTY",
    "",
  ]);
});
test("preserve code, links and image positions outside translated prose", () => {
  const {
    items: [post],
  } = parseFeed(
    '<rss><channel><title>T</title><item><title>Hello</title><description><![CDATA[<p>See https://example.org</p><pre><code>let x = 1;\n  foo()</code></pre><img src="https://example.org/i.png"><p>End</p>]]></description></item></channel></rss>',
    "https://example.org/feed",
  );
  assert.equal(post.body[1].code, true);
  assert.equal(post.body[1].text, "let x = 1;\n  foo()");
  assert.equal(post.body[2].image, "https://example.org/i.png");
  assert.deepEqual(translationParts(post)[0].lines, [
    "Hello",
    "See",
    "",
    "",
    "End",
  ]);
});
test("progressive translation keeps offsets across batches", () => {
  const body = Array.from({ length: 70 }, (_, i) => ({
    text: i === 33 ? "A".repeat(3000) : String(i),
  }));
  const parts = translationParts({ title: "Title", body });
  assert.ok(parts.length > 3);
  const result = [];
  for (const { lines, start } of parts) {
    assert.equal(start, result.length);
    assert.ok(lines.length <= 32);
    result.push(...lines);
  }
  assert.deepEqual(result, ["Title", ...body.map((b) => b.text)]);
});

test("remove repeated link lines from old full-post translations", () => {
  const cached =
    "让我们做出一款真正的年度最佳游戏\n\nx.com/i/broadcasts/2… \ntwitch.tv/example_channel\nkick.com/example_channel";
  assert.equal(prose(cached), "让我们做出一款真正的年度最佳游戏");
});
