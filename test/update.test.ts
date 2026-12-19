import test from "node:test";
import assert from "node:assert/strict";
import { updateCheck } from "../src/update.ts";

test("only newer stable Feeds versions produce a notice", async () => {
  for (const [current, version, expected] of [
    ["0.1.9", "0.1.10", "0.1.10"],
    ["0.2.0", "0.1.10", null],
    ["0.1.4", "0.1.4", null],
    ["0.1.4-rc.2", "0.1.4", "0.1.4"],
    ["0.2.0-rc.2", "0.1.4", null],
    ["0.1.4", "0.2.0-rc.1", null],
    ["0.1.4", "bad", null],
    ["0.0.0-dev.123", "0.1.4", null],
  ] as const) {
    const check = updateCheck(current, async () =>
      JSON.stringify({ name: "dsh-feeds", version }),
    );
    assert.equal(await check(), expected);
  }
});
test("concurrent checks share one request and recover after a failed check", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  let calls = 0;
  const check = updateCheck("0.1.3", async () => {
    if (++calls <= 2) throw Error("offline");
    return JSON.stringify({ name: "dsh-feeds", version: "0.1.4" });
  });
  assert.deepEqual(await Promise.all([check(), check()]), [null, null]);
  assert.equal(await check(), null);
  assert.equal(calls, 2);
  t.mock.timers.tick(3600000);
  assert.equal(await check(), "0.1.4");
  assert.equal(calls, 3);
});

test("the npm mirror is used only if the registry is unavailable", async () => {
  const urls: string[] = [];
  const check = updateCheck("0.1.3", async (url) => {
    urls.push(url);
    if (urls.length === 1) throw Error("unreachable");
    return JSON.stringify({ name: "dsh-feeds", version: "0.1.4" });
  });
  assert.equal(await check(), "0.1.4");
  assert.deepEqual(urls, [
    "https://registry.npmjs.org/dsh-feeds/latest",
    "https://registry.npmmirror.com/dsh-feeds/latest",
  ]);
});
