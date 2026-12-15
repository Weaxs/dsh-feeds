import test from "node:test";
import assert from "node:assert/strict";
import { authorIndex, days } from "../src/flow.ts";
test("local dates cross a year boundary without using arrival time", () => {
  const { today, yesterday } = days(new Date(2026, 0, 1, 20));
  assert.equal(today, +new Date(2026, 0, 1));
  assert.equal(yesterday, +new Date(2025, 11, 31));
});
test("author grouping never duplicates or deletes a source, and degrades after unsubscribe", () => {
  const feeds = ["x", "blog", "other"].map((id) => ({ id }));
  const authors = [
    { name: "a", ids: ["blog", "x"] },
    { name: "b", ids: ["x", "other"] },
  ];
  const grouped = authorIndex(feeds, authors);
  assert.equal(grouped.primary("x"), "blog");
  assert.deepEqual(grouped.shown, feeds.slice(1));
  assert.deepEqual(authorIndex(feeds.slice(1), authors).shown, feeds.slice(1));
  assert.deepEqual(authorIndex(feeds, []).shown, feeds);
});
