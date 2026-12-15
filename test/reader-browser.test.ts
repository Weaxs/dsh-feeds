declare global {
  interface Window {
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
    assert.equal(await page.locator("#feed .row").count(), 2);
    assert.deepEqual(await page.evaluate(() => window.marks), []);
    await page.clock.fastForward(5500);
    assert.deepEqual(await page.evaluate(() => window.marks), [
      { ids: ["a"], key: "seen", value: true },
    ]);
    assert.deepEqual(errors, []);
  },
);
