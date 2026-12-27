import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { feedService } from "../src/service.ts";
import { downloadPublicImage } from "../src/net.ts";

test("Roam image loading accepts only public web destinations", async () => {
  for (const url of [
    "file:///tmp/a.png",
    "https://user:pass@example.org/x",
    "data:image/png;base64,eA==",
  ])
    await assert.rejects(downloadPublicImage(url), /无效/);
  for (const url of [
    "http://127.0.0.1/",
    "http://[::1]/",
    "http://192.168.1.1/",
  ])
    await assert.rejects(downloadPublicImage(url), /公开地址/);
  await assert.rejects(downloadPublicImage("https://example.org/", 6), /无效/);
});

test(
  "Roam uses the configured Pi CLI without tools, passes content on stdin and reopens the same library",
  { skip: process.platform === "win32" },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "pi-roam-feeds-"));
    const original = process.env.PI_CODING_AGENT_DIR;
    process.env.PI_CODING_AGENT_DIR = dir;
    t.after(() => {
      if (original === undefined) delete process.env.PI_CODING_AGENT_DIR;
      else process.env.PI_CODING_AGENT_DIR = original;
      rmSync(dir, { force: true, recursive: true });
    });
    const { PiRuntime } = await import("../roam/models.ts");
    const Service = feedService(PiRuntime);
    mkdirSync(join(dir, "bin"));
    writeFileSync(
      join(dir, "settings.json"),
      JSON.stringify({
        defaultProvider: "fixture",
        defaultModel: "model/test",
      }),
    );
    writeFileSync(
      join(dir, "bin", "pi"),
      `#!/usr/bin/env node
const args = process.argv.slice(2);
const check = require("node:assert/strict");
for (const flag of ["--no-tools","--no-mcp","--no-extensions","--no-context-files","--no-session","--no-prompt-templates","--no-skills"]) check(args.includes(flag));
if (args.includes("--list-models")) {
  console.log("provider  model  context");
  console.log("fixture   model/test   4K");
} else {
  check.equal(args[args.indexOf("--model")+1],"model/test");
  check.equal(args[args.indexOf("--provider")+1],"fixture");
  check.deepEqual(JSON.parse(require("node:fs").readFileSync(0,"utf8")),["Sample text"]);
  console.log('["示例文本"]');
}
`,
      { mode: 0o700 },
    );
    const svc = new Service(join(dir, "reader"));
    const close = svc.startRefresh();
    try {
      const models = await svc.models();
      assert.deepEqual(models.current, {
        provider: "fixture",
        model: "model/test",
      });
      assert.equal(models.options[0]?.model, "model/test");
      svc.store.save(
        {
          name: "Fixture",
          kind: "rss",
          group: "",
          url: "https://example.org/feed",
        },
        [
          {
            id: "item",
            date: 0,
            title: "Example",
            excerpt: "Sample text",
            body: [{ text: "Sample text" }],
          },
        ],
        true,
      );
      const lines = await svc.translatePost({
        id: "item",
        selection: "Sample text",
      });
      assert.deepEqual(lines, ["示例文本"]);
      await svc.mark({ ids: ["item"], key: "star", value: true });
    } finally {
      close();
    }
    const reopened = new Service(join(dir, "reader"));
    try {
      assert.equal(
        JSON.parse(reopened.search({ state: "starred" }))[0].id,
        "item",
      );
      assert.equal(
        JSON.parse(reopened.read("item")).body[0].text,
        "Sample text",
      );
    } finally {
      reopened.store.db.close();
    }
  },
);

test("Roam grants follow one session and a late heartbeat cannot undo revocation", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { SessionAccess } = await import("../roam/access.ts");
  const access = new SessionAccess();
  const changes: (string | undefined)[] = [];
  const stop = access.watch("chat", (pane) => changes.push(pane));
  assert.equal(access.active("chat"), false);
  access.set("chat", "first", true);
  assert.equal(access.active("chat"), true);
  assert.equal(access.active("other"), false);
  access.set("chat", "second", false);
  access.renew("chat", "first");
  assert.equal(access.active("chat"), false);
  access.set("chat", "second", true);
  access.leave("chat", "first");
  t.mock.timers.tick(29_999);
  assert.equal(access.active("chat"), true);
  access.renew("chat", "second");
  t.mock.timers.tick(29_999);
  assert.equal(access.active("chat"), true);
  t.mock.timers.tick(1);
  assert.equal(access.active("chat"), false);
  assert.deepEqual(changes, [
    undefined,
    "first",
    undefined,
    "second",
    undefined,
  ]);
  stop();
  access.set("chat", "first", true);
  access.leave("chat", "first");
  assert.equal(access.active("chat"), false);
  assert.equal(changes.length, 5);
});

test("Roam can display a site favicon with an ICO directory and PNG image", async () => {
  const { imageData } = await import("../src/net.ts");
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const header = Buffer.from(
    "00000100010001010000010020000000000016000000",
    "hex",
  );
  header.writeUInt32LE(png.length, 14);
  assert.match(
    imageData(Buffer.concat([header, png])) ?? "",
    /^data:image\/x-icon;base64,/,
  );
  assert.equal(imageData(header), undefined);
});
