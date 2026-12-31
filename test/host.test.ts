import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { rmSync } from "node:fs";
import { translateVisible } from "../src/translation.ts";
import { home } from "./fixtures/dsh.ts";
const fake = new URL("./fixtures/dsh.ts", import.meta.url).href;
const hook = registerHooks({
  resolve(name, ctx, next) {
    return name.startsWith("@deepseek-ai/dsh-")
      ? { shortCircuit: true, url: fake }
      : next(name, ctx);
  },
});
const { default: Feeds } = await import("../src/host.ts");
hook.deregister();
const tools: Record<string, (args: Record<string, string>) => Promise<string>> =
  {};
type Tool = {
  name: string;
  execute: (typeof tools)[string];
  output: {
    render: (ctx: unknown, value: string) => { type: string; text: string }[];
  };
};
const renders: Record<string, Tool["output"]["render"]> = {};
const llm = {
  stream(): AsyncGenerator<unknown> {
    throw Error("Unexpected model request");
  },
};
function testService(ctx: {
  effect: (start: () => () => void) => void;
  tools: { register: (tool: Tool) => void };
}) {
  return new Feeds({
    get: () => undefined,
    llm,
    ...ctx,
  } as unknown as import("@deepseek-ai/cordis").Context);
}
const host = testService({
  effect() {},
  tools: {
    register(t) {
      tools[t.name] = t.execute;
      renders[t.name] = t.output.render;
    },
  },
});
test.after(() => {
  host.store.db.close();
  rmSync(home, { force: true, recursive: true });
});
const first = {
  id: "id1",
  title: "Headline",
  excerpt: "Snippet",
  date: Date.now(),
  body: [{ text: "A detail not in the teaser." }],
};
const f = {
  name: "Test",
  url: "https://example.org/feed",
  kind: "rss",
  group: "Tech",
};
const defaults = host.store.prefs;
let id: string;
test.beforeEach(() => {
  host.store.db.exec("DELETE FROM feeds");
  host.store.prefs = {
    ...defaults,
    model: { provider: "test", model: "test" },
  };
  id = host.store.save(f, [first, { ...first, id: "id2", body: [] }], true);
});
test("agent full text search and batch reading", async () => {
  for (const name of ["feeds_search", "feeds_read"])
    assert.deepEqual(renders[name](null, "sample"), [
      { type: "text", text: "sample" },
    ]);
  const hits = JSON.parse(
    await tools.feeds_search({
      query: "detail",
      group: "Tech",
      source: "test",
      state: "unread",
      since: "2020-01-01",
    }),
  );
  assert.deepEqual(
    hits.map((h: { id: string }) => h.id),
    ["id1"],
  );
  assert.equal(hits[0].group, "Tech");
  assert.equal(hits[0].source, "Test");
  assert.deepEqual(
    JSON.parse(
      await tools.feeds_search({ query: " Headline ", until: "2020-01-01" }),
    ),
    [],
  );
  assert.equal(
    JSON.parse(await tools.feeds_search({ query: " Headline " })).length,
    2,
  );
  assert.equal(JSON.parse(await tools.feeds_read({ id: "id1,id2" })).length, 2);
  assert.equal(
    JSON.parse(await tools.feeds_read({ id: "id1" })).title,
    "Headline",
  );
});
test("filter opt-in, cache, rule change and invalid output", async (t) => {
  const original = host.generate;
  t.after(() => {
    host.generate = original;
  });
  const req = { ids: ["id1", "id2"] };
  assert.deepEqual(await host.classify(req), {});
  host.store.prefs = {
    ...host.store.prefs,
    rules: "hide giveaways",
  };
  let calls = 0;
  host.generate = async () => {
    calls++;
    return ["hide", "highlight"];
  };
  for (let i = 0; i < 2; i++)
    assert.deepEqual(await host.classify(req), {
      id1: "hide",
      id2: "highlight",
    });
  assert.equal(calls, 1);
  host.store.prefs = { ...host.store.prefs, rules: "keep all" };
  host.generate = async () => ["other"];
  await assert.rejects(host.classify(req), /格式/);
});
test("refresh preserves cached content on failure, tracks additions and avoids repeated polling", async (t) => {
  const original = host.loadFeed;
  t.after(() => {
    host.loadFeed = original;
  });
  host.loadFeed = async () => {
    throw Error("offline");
  };
  const req = { ids: [id], report: true as const };
  assert.deepEqual(await host.refresh(req), {
    updated: 0,
    added: 0,
    errors: ["Test · offline"],
  });
  assert.equal(host.store.entries().length, 2);
  host.loadFeed = async () => ({
    title: "Test",
    items: [{ ...first, id: "id3" }],
  });
  assert.deepEqual(await host.refresh(req), {
    updated: 1,
    added: 1,
    errors: [],
  });
  assert.equal(host.store.feeds()[0].error, "");
  assert.equal((await host.refresh({ auto: true, report: true })).updated, 0);
});
test("selection translation only sends the selected passage and caches by text", async () => {
  const old = host.runTranslation;
  try {
    const calls: string[][] = [];
    host.runTranslation = async (lines) => {
      calls.push(lines);
      return ["细节"];
    };
    for (let i = 0; i < 2; i++)
      assert.deepEqual(
        await host.translatePost({ id: "id1", selection: "detail" }),
        ["细节"],
      );
    await assert.rejects(
      host.translatePost({ id: "id1", selection: "unrelated content" }),
    );
    assert.deepEqual(calls, [["detail"]]);
  } finally {
    host.runTranslation = old;
  }
});
test("host scheduler works without reader, honors preferences and stops on disposal", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  let dispose!: () => void;
  const service = testService({
    effect(fn) {
      dispose = fn();
    },
    tools: { register() {} },
  });
  const original = service.store.prefs;
  const calls: [string, boolean][] = [];
  try {
    service.store.prefs = { ...original, background: false };
    service.store.db.exec(
      "update feeds set updated=0,error='';update meta set attempt=0",
    );
    service.browser.loginOpen = () => false;
    service.loadFeed = async (url, _kind, refreshMode) => {
      calls.push([url, !!refreshMode]);
      return { title: "Test", items: [first] };
    };
    const flush = () => new Promise((resolve) => setImmediate(resolve));
    t.mock.timers.tick(3000);
    await flush();
    assert.equal(calls.length, 0);
    service.store.prefs = { ...original, background: true, backgroundX: false };
    const xid = service.store.save(
      { ...f, kind: "xBrowser", url: "https://x.com/example" },
      [],
      true,
    );
    service.store.db.prepare("update feeds set updated=0 where id=?").run(xid);
    const { revision } = await service.snapshot();
    t.mock.timers.tick(57000);
    await flush();
    assert.deepEqual(calls, [[f.url, true]]);
    assert.notEqual((await service.snapshot({ revision })).revision, revision);
    service.store.prefs = { ...original, background: true, backgroundX: true };
    t.mock.timers.tick(60000);
    await flush();
    assert.deepEqual(calls[1], ["https://x.com/example", true]);
    t.mock.timers.tick(60000);
    await flush();
    assert.equal(calls.length, 2);
  } finally {
    service.store.prefs = original;
    dispose();
  }
  assert.equal(service.store.db.isOpen, false);
  t.mock.timers.tick(60000);
});
test("snapshot invalidation includes flags, renamed groups and changes past the excerpt", async () => {
  const old = await host.snapshot();
  const post = old.posts?.find((p) => p.id === "id1");
  assert.ok(post);
  const { revision } = old;
  assert.deepEqual(await host.snapshot({ revision }), { unchanged: true });
  await host.mark({ ids: ["id1"], key: "star", value: true });
  const flagged = await host.snapshot({ revision });
  assert.ok(flagged.posts?.find((p) => p.id === "id1")?.star);
  await host.updateFeed({ id, name: "Changed", group: "Another" });
  const renamed = await host.snapshot({ revision: flagged.revision });
  assert.equal(renamed.feeds?.find((f) => f.id === id)?.group, "Another");
  host.store.save(f, [{ ...first, body: [{ text: "Changed tail" }] }]);
  assert.notEqual(host.store.detail("id1").bodyHash, post.bodyHash);
  await host.updateFeed({ id, name: f.name, group: f.group });
});
test("only visible lines are sent and changing the viewport reuses previous translations", async () => {
  const saved = host.runTranslation;
  const calls: string[][] = [];
  try {
    host.runTranslation = async (lines) => {
      calls.push(lines);
      return lines.map((x) => "译" + x);
    };
    host.store.save(f, [
      { ...first, body: [{ text: "First part" }, { text: "Next part" }] },
    ]);
    const req = {
      id: "id1",
      full: true,
      part: 0,
      bodyHash: host.store.detail("id1").bodyHash,
    };
    assert.deepEqual(await host.translatePost({ ...req, offsets: [1] }), [
      "",
      "译First part",
      "",
    ]);
    assert.deepEqual(await host.translatePost({ ...req, offsets: [1, 2] }), [
      "",
      "译First part",
      "译Next part",
    ]);
    await assert.rejects(host.translatePost({ ...req, bodyHash: "stale" }));
    assert.deepEqual(calls, [["First part"], ["Next part"]]);
  } finally {
    host.runTranslation = saved;
  }
});
test("disabling cache skips both read and write; concurrent requests still share work", async () => {
  const saved = host.runTranslation,
    prefs = host.store.prefs;
  host.store.prefs = { ...prefs, cache: false };
  host.store.db.exec("ALTER TABLE translations RENAME TO unavailable");
  try {
    let count = 0;
    host.runTranslation = async (lines) => {
      count++;
      return lines;
    };
    const request = { id: "id1", selection: "detail" };
    await Promise.all([
      host.translatePost(request),
      host.translatePost(request),
    ]);
    assert.equal(count, 1);
    await host.translatePost(request);
    assert.equal(count, 2);
  } finally {
    host.store.db.exec("ALTER TABLE unavailable RENAME TO translations");
    host.store.prefs = prefs;
    host.runTranslation = saved;
  }
});
test("manual and scheduled refresh share additions and errors, and a stale response never restores deleted data", async () => {
  const service = testService({ effect() {}, tools: { register() {} } });
  const state = service.store.prefs;
  try {
    service.store.prefs = { ...state, background: true, backgroundX: false };
    const firstId = service.store.save(
      { ...f, url: "https://example.net/overlap" },
      [],
      true,
    );
    service.store.db
      .prepare("UPDATE feeds SET updated=0 WHERE id=?")
      .run(firstId);
    const req = { ids: [firstId], report: true as const };
    const next = { ...first, id: "concurrent" };
    let calls = 0;
    service.loadFeed = async () => {
      calls++;
      return { title: "Test", items: [next] };
    };
    const expected = { updated: 1, added: 1, errors: [] as string[] };
    const both = await Promise.all([
      service.refresh({ auto: true, report: true }),
      service.refresh(req),
    ]);
    assert.deepEqual(both, [expected, expected]);
    assert.equal(calls, 1);
    service.loadFeed = async () => {
      throw Error("offline");
    };
    const reports = await Promise.all([
      service.refresh(req),
      service.refresh(req),
    ]);
    assert.deepEqual(reports[0], reports[1]);
    assert.equal(reports[0].errors.length, 1);
    service.loadFeed = async () => ({ title: "Test", items: [next] });
    const pending = service.refresh(req);
    await service.removeFeed({ id: firstId });
    service.store.save({ ...f, url: "https://example.net/overlap" }, [], true);
    await pending;
    assert.throws(() => service.store.detail("concurrent"));
  } finally {
    service.store.prefs = state;
    service.store.db.close();
  }
});

test("saved posts remain searchable without exporting or refreshing an unsubscribed feed", async () => {
  await host.mark({ ids: ["id1"], key: "star", value: true });
  await host.removeFeed({ id, later: ["id2"] });
  assert.equal(
    JSON.parse(await tools.feeds_search({ state: "starred" }))[0].source,
    f.name,
  );
  assert.equal((await host.article({ id: "id2" })).title, first.title);
  assert.ok(!(await host.exportFeeds()).includes(f.url));
  assert.deepEqual(await host.refresh({ ids: [id], report: true }), {
    updated: 0,
    added: 0,
    errors: [],
  });
});

test("explicit selection bypasses same language skipping", async (t) => {
  host.store.prefs = { ...host.store.prefs, target: "en", skip: true };
  const generate = t.mock.method(host, "generate", async () => ["Translated"]);
  assert.deepEqual(
    await host.translatePost({
      id: "id1",
      selection: "A detail not in the teaser.",
    }),
    ["Translated"],
  );
  assert.equal(generate.mock.callCount(), 1);
});

test("queued X jobs check the current settings before opening Chrome", async (t) => {
  const url = "https://x.com/example";
  const xid = host.store.save({ ...f, kind: "xBrowser", url }, [], true);
  host.store.db.prepare("UPDATE feeds SET updated=0 WHERE id=?").run(xid);
  host.store.prefs = {
    ...host.store.prefs,
    background: true,
    backgroundX: true,
  };
  const read = t.mock.method(host.browser, "read", async () => ({
    title: "Test",
    items: [],
  }));
  const pending = host.refresh({ auto: true, report: true });
  host.store.prefs = { ...host.store.prefs, backgroundX: false };
  await pending;
  assert.equal(read.mock.callCount(), 0);
  const feed = host.store.feeds().find((f) => f.id === xid)!;
  assert.equal(feed.attempt, 0);
  assert.equal(feed.error, "");
  host.store.prefs = { ...host.store.prefs, backgroundX: true };
  const queued = host.refresh({ auto: true, report: true });
  host.store.prefs = { ...host.store.prefs, backgroundX: false };
  const manual = host.refresh({ ids: [xid], report: true });
  await queued;
  assert.equal((await manual).updated, 1);
  assert.equal(read.mock.callCount(), 1);
  assert.equal(read.mock.calls[0].arguments[2], true);
});

test("changing the inherited model invalidates filter decisions", async (t) => {
  host.store.prefs = { ...host.store.prefs, rules: "hide ads", model: null };
  let model = "first";
  t.mock.method(host, "current", () => ({ provider: "test", model }));
  const snapshot = await host.snapshot();
  model = "second";
  const updated = await host.snapshot({ revision: snapshot.revision });
  assert.ok(updated.ruleScope);
  assert.notEqual(updated.ruleScope, snapshot.ruleScope);
});

test("remote parameter counts match the client, including no-argument calls", async () => {
  const { methods, noRequest } = await import("../src/common.ts");
  for (const method of methods)
    assert.equal(
      Feeds.prototype[method].length,
      noRequest.has(method) ? 0 : 1,
      method,
    );
});

test("rename a group together without merging existing groups", async () => {
  host.store.save({ ...f, url: "https://example.org/other" }, [], true);
  host.store.save(
    { ...f, url: "https://example.org/third", group: "Other" },
    [],
    true,
  );
  await assert.rejects(host.renameGroup({ group: "Tech", name: "Other" }));
  await host.renameGroup({ group: "Tech", name: " New " });
  assert.deepEqual(
    host.store.feeds().map((f) => f.group),
    ["New", "New", "Other"],
  );
});

test("unsubscribe can be undone with original read state, expiry keeps saved posts only", async () => {
  await host.mark({ ids: ["id1"], key: "seen", value: true });
  const expires = await host.removeFeed({ id, later: ["id2"], undo: true });
  assert.equal(host.store.feeds().length, 0);
  assert.equal(typeof expires, "number");
  await host.restoreFeed({ id, expires: Number(expires) });
  assert.equal(host.store.entries().find((p) => p.id === "id1")?.seen, 1);
  const deadline = await host.removeFeed({ id, later: ["id2"], undo: true });
  await assert.rejects(
    host.restoreFeed({ id, expires: Number(deadline) - 10 }),
  );
  host.store.expireRemovals(Number(deadline) + 1);
  assert.deepEqual(
    host.store.entries().map((p) => p.id),
    ["id2"],
  );
  await assert.rejects(host.restoreFeed({ id, expires: Number(deadline) }));
});

test("the saved full article reopens until the source changes", async () => {
  const { hash } = await import("../src/feed.ts");
  const item = host.store.detail("id1");
  const body = [{ text: "Extended story" }];
  host.store.db
    .prepare("INSERT INTO originals VALUES(?,?,?,?)")
    .run(
      item.id,
      hash(item.bodyHash, item.href),
      hash(body),
      JSON.stringify(body),
    );
  assert.deepEqual((await host.article({ id: item.id })).body, body);
  host.store.save(f, [{ ...first, href: "https://example.org/change" }]);
  assert.deepEqual((await host.article({ id: item.id })).body, first.body);
});

test("switching models reuses old translations but a new language uses the selected model", async () => {
  const { hash } = await import("../src/feed.ts");
  const saved = host.runTranslation;
  const original = host.store.prefs;
  const key = hash("id1", original.target, original.model, ["detail"], "force");
  host.store.db
    .prepare("INSERT INTO translations VALUES(?,?,?)")
    .run(key, "id1", '["细节"]');
  const calls: string[] = [];
  try {
    host.runTranslation = async (lines, target, model) => {
      calls.push(model.model + "-" + target);
      return lines.map((x) => "new " + x);
    };
    const req = { id: "id1", selection: "detail" };
    await host.saveOptions({
      ...original,
      model: { provider: "test", model: "next" },
    });
    assert.deepEqual(await host.translatePost(req), ["细节"]);
    assert.deepEqual(calls, []);
    await host.saveOptions({ ...host.store.prefs, target: "ja" });
    await host.translatePost(req);
    await host.saveOptions({ ...host.store.prefs, model: original.model });
    await host.translatePost(req);
    assert.deepEqual(calls, ["next-ja"]);
    assert.equal(
      host.store.db.prepare("SELECT count(*) AS n FROM translations").get()?.n,
      2,
    );
  } finally {
    host.runTranslation = saved;
  }
});

test("idle translations expire while recently reused ones survive, with no post changes", async (t) => {
  const run = t.mock.method(host, "runTranslation", async (lines: string[]) =>
    lines.map((v) => "translated " + v),
  );
  const request = { id: "id1", selection: "detail" };
  await host.translatePost(request);
  await host.translatePost({ ...request, id: "id2", selection: "Headline" });
  const db = host.store.db;
  db.exec("UPDATE translation_use SET used=unixepoch()-6*86400");
  await host.translatePost(request);
  db.exec("UPDATE translation_use SET used=used-2*86400");
  host.store.expireTranslations();
  assert.equal(db.prepare("SELECT post FROM translations").get()?.post, "id1");
  assert.equal(
    db.prepare("SELECT count(*) as n FROM translation_use").get()?.n,
    1,
  );
  assert.equal(host.store.detail("id2").excerpt, "Snippet");
  await host.translatePost({ ...request, id: "id2", selection: "Headline" });
  assert.equal(run.mock.callCount(), 3);
});
test("Weibo image loading rejects unrelated hosts before fetching", async () => {
  for (const url of [
    "https://wx1.sinaimg.cn.invalid/p.jpg",
    "https://wx1.sinaimg.cn@localhost/a",
    "http://wx1.sinaimg.cn/a",
    "https://wx1.sinaimg.cn:8080/a",
  ])
    await assert.rejects(host.weiboImage({ url }), /无效/);
});
test("RSSHub switch requires preview and preserves post identity and flags", async (t) => {
  const { parseFeed } = await import("../src/feed.ts");
  const url = "https://rsshub.app/jike/user/abc",
    next = "https://other.example/prefix/jike/user/abc";
  const xml =
    "<rss><channel><item><guid>stable</guid><title>Post</title></item></channel></rss>";
  const items = parseFeed(xml, url).items;
  const feed = host.store.save({ ...f, kind: "jike", url }, items, true);
  host.store.db
    .prepare("UPDATE posts SET seen=1,star=1 WHERE feed=?")
    .run(feed);
  const req = { id: feed, name: f.name, group: f.group, switchUrl: next };
  await assert.rejects(host.updateFeed(req), /预览/);
  const load = t.mock.method(
    host,
    "loadFeed",
    (target: string, kind: string, _refreshMode: boolean, identity: string) =>
      parseFeed(xml, target, kind, identity),
  );
  const preview = await host.previewHub({
    id: feed,
    hub: "https://other.example/prefix",
  });
  assert.equal(preview.url, next);
  assert.equal(host.store.feeds().find((v) => v.id === feed)?.url, url);
  await host.updateFeed(req);
  assert.equal(host.store.feeds().find((v) => v.id === feed)?.url, next);
  await host.refresh({ ids: [feed] });
  assert.equal(load.mock.calls.at(-1)?.arguments[0], next);
  assert.deepEqual(
    host.store.db
      .prepare("SELECT id,star,seen FROM posts WHERE feed=?")
      .all(feed)
      .map((r) => ({ ...r })),
    [{ id: items[0].id, star: 1, seen: 1 }],
  );
  assert.match(await host.exportFeeds(), /other.example\/prefix\/jike/);
  assert.equal(await host.importFeeds({ xml: await host.exportFeeds() }), 0);
});
test("restoring an archived switched route from OPML keeps saved posts together", async (t) => {
  const url = "https://rsshub.app/github/trending/daily/any";
  const feed = host.store.save(
    { ...f, kind: "hub", url },
    [{ ...first, id: "saved" }],
    true,
  );
  host.store.db.prepare("UPDATE posts SET star=1 WHERE feed=?").run(feed);
  t.mock.method(host, "loadFeed", async () => ({
    title: "Trending",
    items: [],
  }));
  const preview = await host.previewHub({
    id: feed,
    hub: "https://other.example/",
  });
  await host.updateFeed({
    id: feed,
    name: f.name,
    group: f.group,
    switchUrl: preview.url,
  });
  const xml = await host.exportFeeds();
  await host.removeFeed({ id: feed });
  assert.equal(await host.importFeeds({ xml }), 1);
  assert.equal(host.store.feeds().find((v) => v.url === preview.url)?.id, feed);
});
test("late refresh cannot roll back a switch and sensitive routes are not forwarded", async (t) => {
  const url = "https://rsshub.app/jike/user/demo";
  const feed = host.store.save({ ...f, url, kind: "jike" }, [], true);
  const old = host.store.feeds().find((f) => f.id === feed)!;
  const late = Promise.withResolvers<{
    title: string;
    items: (typeof first)[];
  }>();
  const load = t.mock.method(host, "loadFeed", async (target: string) =>
    target === url ? late.promise : { title: "Next", items: [] },
  );
  const refresh = host.refreshOne(old, false);
  const hub = "https://other.example/";
  const preview = await host.previewHub({ id: feed, hub });
  await host.updateFeed({
    id: feed,
    name: f.name,
    group: f.group,
    switchUrl: preview.url,
  });
  late.resolve({ title: "Old", items: [{ ...first, id: "stale" }] });
  await refresh;
  await host.refreshOne(old, false);
  assert.equal(load.mock.callCount(), 2);
  assert.ok(!host.store.entries().some((p) => p.id === "stale"));
  const privateFeed = host.store.save(
    { ...f, url: url + "?key=sample", kind: "hub" },
    [],
    true,
  );
  await assert.rejects(host.previewHub({ id: privateFeed, hub }), /凭据/);
  assert.equal(load.mock.callCount(), 2);
});

test("semantic groups reject overlaps and invented indices without changing posts", async (t) => {
  const before = host.store.entries();
  const generate = host.generate;
  t.after(() => {
    host.generate = generate;
  });
  const req = { ids: ["id1", "id2"] };
  host.generate = async (_route, _instruction, payload) => {
    assert.deepEqual(payload, [
      [first.title, first.excerpt],
      [first.title, first.excerpt],
    ]);
    return [[1, 0]];
  };
  await assert.rejects(host.similar({ ids: ["id1", "deleted"] }), /文章不存在/);
  assert.deepEqual(await host.similar(req), [["id2", "id1"]]);
  for (const invalid of [
    [[1, 2]],
    [
      [0, 1],
      [1, 0],
    ],
    [[0, 0]],
    ["id1"],
    null,
  ]) {
    host.generate = async () => invalid;
    await assert.rejects(host.similar(req), /格式/);
  }
  assert.deepEqual(host.store.entries(), before);
});

test("host distinguishes previews from manual and scheduled browser refreshes", async (t) => {
  const modes: boolean[] = [];
  t.mock.method(host.browser, "loginOpen", () => false);
  t.mock.method(
    host.browser,
    "read",
    async (_url: string, _kind: string, refreshMode: boolean) => {
      modes.push(refreshMode);
      return { title: "Test", items: [] };
    },
  );
  for (const [kind, url] of [
    ["xBrowser", "https://x.com/author"],
    ["instagramBrowser", "https://www.instagram.com/author/"],
  ]) {
    const preview = await host.preview({ kind, value: url });
    assert.ok("url" in preview);
    const id = await host.addFeed({
      url: preview.url,
      name: "Author",
      group: "",
    });
    assert.deepEqual(await host.refresh({ ids: [id] }), []);
    host.store.db.prepare("UPDATE feeds SET updated=0 WHERE id=?").run(id);
    host.store.db.prepare("UPDATE meta SET attempt=0 WHERE feed=?").run(id);
    assert.deepEqual(await host.refresh({ auto: true }), []);
  }
  assert.deepEqual(modes, [false, true, true, false, true, true]);
});

test("reader searches local passages and ignores obsolete full text and link metadata", async () => {
  const { hash } = await import("../src/feed.ts");
  const p = host.store.detail("id2");
  host.store.db.prepare("INSERT INTO originals VALUES(?,?,?,?)").run(
    p.id,
    hash(p.bodyHash, p.href),
    "cached",
    JSON.stringify([
      {
        text: "Remember Café 100%_here",
        anchors: [{ label: "link", url: "https://secret.invalid" }],
      },
    ]),
  );
  assert.deepEqual(await host.searchBody({ query: "DETAIL" }), [
    ["id1", "A detail not in the teaser."],
  ]);
  assert.deepEqual(await host.searchBody({ query: "CAFÉ 100%_" }), [
    ["id2", "Remember Café 100%_here"],
  ]);
  assert.deepEqual(await host.searchBody({ query: "secret.invalid" }), []);
  assert.equal(
    JSON.parse(await tools.feeds_search({ query: "Café" }))[0].id,
    "id2",
  );
  assert.equal(
    JSON.parse(await tools.feeds_read({ id: "id2" })).body[0].text,
    "Remember Café 100%_here",
  );
  host.store.save(
    f,
    [{ ...first, id: "id2", href: "https://example.org/different" }],
    false,
  );
  assert.deepEqual(await host.searchBody({ query: "Café" }), []);
});
test("refusal is distinct from cancellation, timeout and authentication failure", async (t) => {
  let code = "CONTENT_REFUSED";
  t.mock.method(llm, "stream", async function* () {
    yield {
      type: "finish",
      reason: {
        kind: code === "ABORTED" ? "aborted" : "error",
        failure: { code, message: "provider details" },
      },
    };
  });
  await assert.rejects(host.translatePost({ id: "id1" }), /模型拒绝/);
  code = "TIMEOUT";
  await assert.rejects(host.translatePost({ id: "id1" }), /超时/);
  code = "ABORTED";
  await assert.rejects(host.translatePost({ id: "id1" }), /已中止/);
  code = "AUTH";
  await assert.rejects(host.translatePost({ id: "id1" }), /模型调用失败/);
});
test("a cached title survives a refused excerpt without resending it", async (t) => {
  const stream = t.mock.method(llm, "stream", refusedStream);
  const run = t.mock.method(host, "runTranslation", async (lines: string[]) =>
    lines.map((x) => "译" + x),
  );
  await host.translatePost({ id: "id1", full: true, offsets: [0] });
  run.mock.restore();
  assert.deepEqual(
    await translateVisible(host, { id: "id1" }, () => true).then(
      (r) => r.lines,
    ),
    ["译Headline", ""],
  );
  assert.equal(stream.mock.callCount(), 1);
});
async function* refusedStream() {
  yield {
    type: "finish",
    reason: {
      kind: "error",
      failure: { code: "CONTENT_REFUSED", message: "refused" },
    },
  };
}
test("concurrent list and body keep successes without cache after a refusal", async (t) => {
  host.store.prefs = { ...host.store.prefs, cache: false };
  const calls: string[][] = [];
  const snippet = Promise.withResolvers<void>();
  const generate = host.generate.bind(host);
  t.mock.method(llm, "stream", refusedStream);
  t.mock.method(
    host,
    "generate",
    async (
      route: Parameters<typeof host.generate>[0],
      instruction: string,
      lines: string[],
    ) => {
      calls.push(lines);
      if (lines.includes("Snippet")) await snippet.promise;
      return lines.some((x) => x.includes("detail"))
        ? generate(route, instruction, lines)
        : lines.map((x) => "译" + x);
    },
  );
  const request = { id: "id1", partial: true };
  const bodyPromise = translateVisible(
    host,
    { ...request, full: true, offsets: [0, 1] },
    () => true,
  );
  const listPromise = translateVisible(host, request, () => true);
  const body = await bodyPromise;
  snippet.resolve();
  const list = await listPromise;
  assert.deepEqual(body.lines, ["译Headline", ""]);
  assert.equal(body.errors[1], "模型拒绝处理这段内容");
  assert.deepEqual(list.lines, ["译Headline", "译Snippet"]);
  assert.equal(calls.flat().filter((x) => x === "Snippet").length, 1);
  assert.equal(calls.length, 4);
});
test("a refused batch retries each distinct visible line once and stops when hidden", async (t) => {
  const stream = t.mock.method(llm, "stream", refusedStream);
  host.store.save(f, [
    {
      ...first,
      body: ["Alpha", "Alpha", "Beta", "Gamma"].map((text) => ({ text })),
    },
  ]);
  const req = { id: first.id, full: true, offsets: [1, 2, 3, 4] };
  const result = await translateVisible(
    host,
    req,
    () => stream.mock.callCount() < 2,
  );
  assert.equal(stream.mock.callCount(), 2);
  assert.equal(result.errors[1], "模型拒绝处理这段内容");
  assert.equal(result.errors[2], result.errors[1]);
  assert.equal(result.lines[3], undefined);
  assert.equal(result.lines[4], undefined);
  stream.mock.resetCalls();
  await translateVisible(host, req, () => true);
  assert.equal(stream.mock.callCount(), 4);
});
test("model changes do not inherit a pending refusal from another route", async (t) => {
  const run = t.mock.method(
    host,
    "runTranslation",
    async (lines: string[], _target: string, model: { model: string }) => {
      if (model.model === "test") throw Error("模型拒绝处理这段内容");
      return lines.map(() => "译文");
    },
  );
  const req = { id: first.id, full: true, offsets: [0], partial: true };
  const previous = host.translatePost(req);
  host.store.prefs = {
    ...host.store.prefs,
    model: { provider: "test", model: "other" },
  };
  const next = host.translatePost(req);
  assert.deepEqual((await previous)[0], { error: "模型拒绝处理这段内容" });
  assert.equal((await next)[0], "译文");
  assert.equal(run.mock.callCount(), 2);
});
test("preview checks login after the current browser job releases the profile", async (t) => {
  const service = testService({ effect() {}, tools: { register() {} } });
  t.after(() => service.store.db.close());
  let occupied = true;
  t.mock.method(service.browser, "loginOpen", () => occupied);
  t.mock.method(service.browser, "read", async () => ({
    title: "Writer",
    items: [],
  }));
  const job = service.browser.enqueue(async () => {
    occupied = false;
  });
  const result = await service.preview({
    value: "https://qieman.com/content/user-space?spaceUserId=123",
  });
  await job;
  assert.ok("url" in result);
  const id = await service.addFeed({
    url: result.url,
    name: "Writer",
    group: "Test",
  });
  const before = service.store.feeds().find((f) => f.id === id);
  occupied = true;
  assert.equal((await service.refresh({ ids: [id] })).length, 1);
  assert.deepEqual(
    service.store.feeds().find((f) => f.id === id),
    before,
  );
  assert.deepEqual(
    await service.preview({
      value: "https://qieman.com/content/user-space?spaceUserId=124",
    }),
    { waiting: true },
  );
});

test("another client cannot delete protected Read Later posts on unsubscribe", async () => {
  await host.syncLater({ client: "desktop", ids: ["id1", "id2"] });
  await host.syncLater({ client: "web", ids: ["id2"] });
  await host.syncLater({ client: "desktop", ids: ["id1"] });
  await host.syncLater({ client: "web", ids: [] });
  const deadline = await host.removeFeed({ id, undo: true, later: [] });
  host.store.expireRemovals(Number(deadline) + 1);
  assert.deepEqual(
    host.store.entries().map((p) => p.id),
    ["id1"],
  );
});
test("incremental snapshots send changed posts and deletions to independent readers", async () => {
  const before = await host.snapshot();
  const req = { revision: before.revision, incremental: true };
  await host.mark({ ids: ["id2"], key: "star", value: true });
  const change = await host.snapshot(req);
  assert.equal(change.delta, true);
  assert.equal(change.sameFeeds, true);
  assert.deepEqual(change.feeds, []);
  assert.deepEqual(
    change.posts?.map((p) => p.id),
    ["id2"],
  );
  assert.equal(change.posts?.[0].star, 1);
  assert.deepEqual(await host.snapshot(req), change);
  assert.equal(
    (await host.snapshot({ revision: before.revision })).posts?.length,
    2,
  );
  await host.removeFeed({ id });
  const removal = await host.snapshot({
    revision: change.revision,
    incremental: true,
  });
  assert.equal(removal.sameFeeds, false);
  assert.equal(removal.feeds?.[0].archived, 1);
  assert.deepEqual(removal.removed, ["id1"]);
  assert.deepEqual(removal.posts, []);
});

test("conditional RSSHub refresh keeps flags and retries with the last valid validators", async (t) => {
  const { createServer } = await import("node:http");
  const requests: (string | undefined)[][] = [];
  const modified = "Sun, 06 Nov 1994 08:49:37 GMT";
  const server = createServer((req, res) => {
    requests.push([
      req.headers["if-none-match"],
      req.headers["if-modified-since"],
    ]);
    if (requests.length === 2)
      return res.writeHead(200, { ETag: '"bad"' }).end("invalid");
    if (requests.length === 3) return res.writeHead(304).end();
    res.writeHead(
      200,
      requests.length === 1
        ? { ETag: '"good"', "Last-Modified": modified }
        : {},
    );
    res.end(
      "<rss><channel><title>Test</title><item><guid>demo</guid><title>News</title></item></channel></rss>",
    );
  });
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  t.after(() => server.close());
  const hub =
    "http://127.0.0.1:" +
    (server.address() as import("node:net").AddressInfo).port;
  host.store.prefs = { ...host.store.prefs, hub };
  const feed = host.store.save(
    { ...f, kind: "hub", url: hub + "/demo" },
    [],
    true,
  );
  const refresh = () => host.refresh({ ids: [feed], report: true });
  assert.equal((await refresh()).added, 1);
  const post = host.store.entries().find((p) => p.feed === feed)!;
  await host.mark({ ids: [post.id], key: "star", value: true });
  assert.equal((await refresh()).errors.length, 1);
  assert.deepEqual(await refresh(), { updated: 1, added: 0, errors: [] });
  assert.equal(host.store.entries().find((p) => p.feed === feed)?.star, 1);
  assert.equal(host.store.feeds().find((f) => f.id === feed)?.error, "");
  await refresh();
  await refresh();
  const headers = ['"good"', modified];
  assert.deepEqual(requests, [
    [undefined, undefined],
    headers,
    headers,
    headers,
    [undefined, undefined],
  ]);
});
test("search remains exact during indexing and after replacing or deleting a cached article", async () => {
  const { hash } = await import("../src/feed.ts");
  const item = { ...first, body: [{ text: "一段中文正文 Café *?[x]" }] };
  host.store.save(f, [item]);
  const matches = (q: string) => [...host.store.searchBody(q).keys()];
  assert.deepEqual(matches("中文正文"), ["id1"]);
  while (host.store.indexPending()) {}
  for (const q of ["中文正文", "中文", "文", "CAFÉ", "*?[x]"])
    assert.deepEqual(matches(q), ["id1"]);
  const post = host.store.detail("id1");
  host.store.db
    .prepare("INSERT INTO originals VALUES(?,?,?,?)")
    .run(
      "id1",
      hash(post.bodyHash, post.href),
      "cached",
      JSON.stringify([{ text: "Full article" }]),
    );
  assert.deepEqual(matches("article"), ["id1"]);
  while (host.store.indexPending()) {}
  assert.deepEqual(matches("中文正文"), []);
  assert.deepEqual(matches("article"), ["id1"]);
  host.store.save(f, [{ ...item, href: "https://example.org/new" }]);
  assert.deepEqual(matches("中文正文"), ["id1"]);
  while (host.store.indexPending()) {}
  assert.deepEqual(matches("article"), []);
  assert.deepEqual(matches("中文正文"), ["id1"]);
  await host.removeFeed({ id });
  assert.deepEqual(matches("中文正文"), []);
});

test("an older cursor falls back to a full snapshot beyond journal retention", async () => {
  const before = await host.snapshot();
  host.store.save(
    f,
    Array.from({ length: 4100 }, (_, i) => ({ ...first, id: "bulk" + i })),
  );
  const after = await host.snapshot({
    revision: before.revision,
    incremental: true,
  });
  assert.equal(after.delta, false);
  assert.equal(after.posts?.length, 4102);
  assert.ok(
    Number(
      host.store.db.prepare("SELECT count(*) AS n FROM post_changes").get()!.n,
    ) < 4352,
  );
});
test("browser cooldown grows up to eight hours and resets after a successful retry", async (t) => {
  const { browserIssues } = await import("../src/common.ts");
  const { due } = await import("../src/flow.ts");
  const feed = host.store.save(
    { ...f, url: "https://x.com/sample", kind: "xBrowser" },
    [],
    true,
  );
  t.mock.method(host.browser, "loginOpen", () => false);
  let limited = true;
  t.mock.method(host, "loadFeed", async () => {
    if (limited) throw Error(browserIssues.limited);
    return { title: "Sample", items: [] };
  });
  for (const hours of [2, 4, 8, 8]) {
    await host.refresh({ ids: [feed] });
    const row = host.store.feeds().find((f) => f.id === feed)!;
    assert.equal(due(row, row.attempt + hours * 3600000 - 1), false);
    assert.equal(due(row, row.attempt + hours * 3600000), true);
    for (const error of [
      browserIssues.permission,
      browserIssues.blocked,
      browserIssues.login,
    ])
      assert.equal(due({ ...row, error }, row.attempt + 86400000), false);
  }
  limited = false;
  await host.refresh({ ids: [feed] });
  const row = host.store.feeds().find((f) => f.id === feed)!;
  assert.ok(!row.failures);
  assert.equal(due(row, row.updated + 3600000), true);
});

test("browser detail replaces a longer preview, retains images and rejects stale responses", async (t) => {
  const source = {
    ...f,
    kind: "instagramBrowser",
    url: "https://www.instagram.com/sample/",
  };
  const post = {
    ...first,
    id: "short-caption",
    href: "https://www.instagram.com/p/abc/",
    social: true,
    folded: true,
    body: [
      { image: "https://example.org/photo" },
      { text: "automatic image description" },
    ],
  };
  const feed = host.store.save(source, [post], true);
  const original = host.browser.postText;
  t.after(() => {
    host.browser.postText = original;
    host.store.unsubscribe(feed, []);
  });
  let calls = 0;
  host.browser.postText = async () => {
    calls++;
    return "Hi";
  };
  const request = { id: post.id };
  const item = await host.fullText(request);
  assert.deepEqual(item.body, [post.body[0], { text: "Hi" }]);
  assert.deepEqual((await host.article(request)).body, item.body);
  await host.fullText(request);
  assert.equal(calls, 1);
  host.store.save(source, [{ ...post, body: [{ text: "updated" }] }]);
  host.browser.postText = async () => {
    host.store.save(source, [{ ...post, body: [{ text: "newer" }] }]);
    return "obsolete";
  };
  await assert.rejects(host.fullText(request));
  assert.deepEqual((await host.article(request)).body, [{ text: "newer" }]);
});
