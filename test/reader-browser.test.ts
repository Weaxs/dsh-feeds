declare global {
  interface Window {
    calls: string[];
    active: boolean;
    focusChange: (active: boolean) => void;
    requests: { part: number; offsets: number[] }[];
    marks: unknown[];
    state: import("../src/types.ts").Library;
  }
}
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright-core";

test(
  "reader pauses hidden work, translates only visible paragraphs, preserves selection and resets read delay",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const { outputFiles } = await build({
      entryPoints: ["test/fixtures/reader.tsx"],
      jsx: "automatic",
      loader: { ".css": "text" },
      bundle: true,
      write: false,
    });
    const browser = await chromium.launch({
      channel: "chrome",
      chromiumSandbox: true,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 1320, height: 600 },
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.route("http://localhost:9123/", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<div id="app" style="height:570px"></div>',
      }),
    );
    await page.goto("http://localhost:9123/");
    await page.clock.install();
    await page.evaluate(() => {
      window.active = true;
      document.hasFocus = () => window.active;
      Object.defineProperty(document, "hidden", { get: () => !window.active });
      Object.defineProperty(document, "visibilityState", {
        get: () => (window.active ? "visible" : "hidden"),
      });
      window.focusChange = (active) => {
        window.active = active;
        window.dispatchEvent(new Event(active ? "focus" : "blur"));
        document.dispatchEvent(new Event("visibilitychange"));
      };
    });
    await page.addScriptTag({ content: outputFiles[0].text });
    await page.locator(".copy .paragraph").first().waitFor();
    await page.locator(".translate-toggle").waitFor();
    await page.evaluate(() => window.focusChange(false));
    await page.clock.fastForward(10000);
    assert.deepEqual(
      await page.evaluate(() => [window.requests, window.marks]),
      [[], []],
    );
    await page.evaluate(() => window.focusChange(true));
    await page.waitForTimeout(140);
    await page.clock.fastForward(1200);
    await page.locator(".translation").first().waitFor();
    const requests = await page.evaluate(() => window.requests);
    assert.ok(requests.length > 0);
    assert.ok(
      requests.every(
        (r) => r.part === 0 && r.offsets.length < 15 && !r.offsets.includes(1),
      ),
    );
    await page.clock.fastForward(4700);
    await page.evaluate(() => window.focusChange(false));
    await page.waitForTimeout(120);
    await page.clock.fastForward(5000);
    await page.evaluate(() => {
      window.state.posts.unshift({
        ...window.state.posts[0],
        id: "b",
        title: "New arrival",
      });
      window.state.revision = "2";
      window.focusChange(true);
    });
    await page.waitForTimeout(140);
    await page.clock.fastForward(3000);
    assert.equal(await page.locator(".headline h1").innerText(), "文章");
    assert.equal(await page.locator("#feed .row").count(), 1);
    assert.deepEqual(await page.evaluate(() => window.marks), []);
    await page.clock.fastForward(5500);
    assert.deepEqual(await page.evaluate(() => window.marks), [
      { ids: ["a"], key: "seen", value: true },
    ]);
    await page.locator("main").focus();
    await page.keyboard.press("r");
    await page.locator("#msg").waitFor();
    assert.equal(await page.locator("#feed .row").count(), 1);
    await page.locator(".arrivals").click();
    assert.equal(await page.locator("#feed .row").count(), 2);
    await page.locator("aside .nav.active").click({ button: "right" });
    await page.locator('[role="menuitem"]').first().click();
    await page.locator("#msg button").click();
    assert.deepEqual(await page.evaluate(() => window.marks.slice(-2)), [
      { ids: ["b"], key: "seen", value: true },
      { ids: ["b"], key: "seen", value: false },
    ]);
    await page.evaluate(() => {
      window.state.prefs.rules = "hide giveaways";
      window.state.revision = "filter";
      window.focusChange(true);
    });
    await page.locator("#feed .row").nth(1).waitFor({ state: "detached" });
    assert.equal(await page.locator("#feed .row").count(), 1);
    await page.evaluate(() => {
      window.state.posts[1].title = "Edited";
      window.state.revision = "edited";
      window.focusChange(true);
    });
    await page.locator("#msg").filter({ hasText: "offline" }).waitFor();
    assert.equal(await page.locator("#feed .row").count(), 2);
    assert.deepEqual(errors, []);
  },
);

test(
  "browser account recovery, smart paste and gallery in both locales",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const { outputFiles } = await build({
      entryPoints: ["test/fixtures/reader.tsx"],
      jsx: "automatic",
      loader: { ".css": "text" },
      bundle: true,
      write: false,
    });
    const browser = await chromium.launch({
      channel: "chrome",
      chromiumSandbox: true,
    });
    t.after(() => browser.close());
    for (const lang of ["zh", "en"]) {
      const page = await browser.newPage({
        viewport: { width: 1250, height: 680 },
      });
      page.setDefaultTimeout(4000);
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      await page.route("**/*", (r) =>
        r.request().resourceType() === "image"
          ? r.fulfill({
              contentType: "image/svg+xml",
              body: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="1600"><rect width="240" height="1600" fill="orange"/></svg>',
            })
          : r.fulfill({
              contentType: "text/html",
              body: '<div id="app" style="height:94vh"></div>',
            }),
      );
      await page.goto("http://localhost:9123/?demo&" + lang);
      await page.addScriptTag({ content: outputFiles[0].text });
      await page.locator(".photos button").first().waitFor();
      await page.locator("aside footer button").click();
      await page
        .getByText(lang === "zh" ? "需重新登录" : "Sign-in required")
        .waitFor();
      await page.locator(".connection button").last().click();
      await page
        .getByText(lang === "zh" ? "可访问" : "Accessible", { exact: true })
        .waitFor();
      await page.keyboard.press("Escape");
      await page.locator("aside header button").click();
      await page
        .locator(".box input")
        .first()
        .evaluate((el) => {
          const data = new DataTransfer();
          data.setData("text/plain", "https://x.com/sample/status/123");
          el.dispatchEvent(
            new ClipboardEvent("paste", {
              clipboardData: data,
              bubbles: true,
              cancelable: true,
            }),
          );
        });
      await page.locator(".preview").waitFor();
      assert.equal(
        await page.locator(".recognition strong").innerText(),
        "@sample",
      );
      assert.deepEqual(await page.evaluate(() => window.calls), [
        "xBrowser",
        "abc,other",
        "xBrowser",
      ]);
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 390, height: 680 });
      await page.locator("#feed .row").first().click();
      await page.locator(".photos button").nth(1).click();
      assert.equal(await page.locator(".photoCount").innerText(), "2 / 3");
      await page.keyboard.press("ArrowRight");
      assert.equal(await page.locator(".photoCount").innerText(), "3 / 3");
      await page.locator(".zoomPhoto").click();
      assert.ok(
        await page
          .locator(".photoViewport.expanded")
          .evaluate((el) => el.scrollHeight > el.clientHeight),
      );
      await page.keyboard.press("Escape");
      await page.locator(".gallery").waitFor({ state: "detached" });
      assert.deepEqual(errors, []);
      await page.close();
    }
  },
);

test(
  "deduplicated keyboard navigation extends the list beyond 80 items",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const { outputFiles } = await build({
      entryPoints: ["test/fixtures/reader.tsx"],
      jsx: "automatic",
      loader: { ".css": "text" },
      bundle: true,
      write: false,
    });
    const browser = await chromium.launch({
      channel: "chrome",
      chromiumSandbox: true,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 390, height: 660 },
    });
    page.setDefaultTimeout(4000);
    await page.route("http://localhost:9123/", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<div id="app" style="height:600px"></div>',
      }),
    );
    await page.goto("http://localhost:9123/");
    await page.addScriptTag({ content: outputFiles[0].text });
    await page.locator("#feed .row").first().waitFor();
    await page.evaluate(() => {
      window.state.prefs.dedupe = true;
      window.state.posts = Array.from({ length: 81 }, (_, i) => ({
        ...window.state.posts[0],
        title: "Story " + i,
        id: String(i),
      }));
      window.state.revision = "many";
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.locator(".arrivals").click();
    await page
      .locator("#feed .row")
      .nth(79)
      .evaluate((el) => (el as HTMLElement).click());
    await page.locator("main").focus();
    await page.keyboard.press("j");
    await page.getByRole("heading", { name: "Story 80" }).waitFor();
    assert.equal(await page.locator("#feed .row.sel").count(), 1);
  },
);
