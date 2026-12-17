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
import { chromium, type Page } from "playwright-core";

async function servePhotoFixture(page: Page) {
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
}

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
      await servePhotoFixture(page);
      await page.goto("http://localhost:9123/?demo&" + lang);
      await page.addScriptTag({ content: outputFiles[0].text });
      await page.locator(".photos button").first().waitFor();
      assert.ok(
        await page
          .locator("aside header b")
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
      );
      const grip = await page.locator("#g1").boundingBox();
      assert.ok(grip);
      await page.mouse.move(grip.x, grip.y + grip.height - 24);
      await page.mouse.down();
      await page.mouse.move(grip.x + 60, grip.y + grip.height - 24, {
        steps: 4,
      });
      await page.mouse.up();
      assert.ok((await page.locator("#g1").boundingBox())!.x > grip.x + 50);
      for (const [selector, name] of [
        [".groupName", "Notes"],
        [".feedLine", "Writer"],
      ]) {
        await page.locator(selector).first().click({ button: "right" });
        await page
          .getByRole("menuitem", { name: lang === "zh" ? "重命名" : "Rename" })
          .click();
        await page.locator(".rename").fill(name);
        await page.keyboard.press("Enter");
        await page.locator(selector).first().getByText(name).waitFor();
      }
      await page.locator("aside footer .healthLink").press("Enter");
      const heading = page.getByRole("heading", {
        name: lang === "zh" ? "订阅健康" : "Subscription health",
      });
      await heading.waitFor();
      const box = await heading.boundingBox();
      assert.ok(box && box.y > 64 && box.y < 600);
      await page.setViewportSize({ width: 390, height: 680 });
      await page
        .locator(".settingsPage")
        .evaluate((el) => (el.scrollTop = el.scrollHeight));
      assert.ok((await page.locator(".settingsTop").boundingBox())!.y < 30);
      await page.locator(".settingsTop .link").click();
      await page.setViewportSize({ width: 1250, height: 680 });
      await page.locator("aside footer .icon").click();
      await page
        .getByText(lang === "zh" ? "需重新登录" : "Sign-in required")
        .waitFor();
      await page.locator(".connection button").last().click();
      await page
        .getByText(lang === "zh" ? "可访问" : "Accessible", { exact: true })
        .waitFor();
      await page.keyboard.press("Escape");
      await page
        .locator("aside footer .healthLink")
        .waitFor({ state: "detached" });
      await page.locator(".feedLine").first().click();
      await page
        .getByRole("button", {
          name: lang === "zh" ? "刷新全部订阅" : "Refresh all feeds",
        })
        .press("Enter");
      await page.waitForFunction(() => window.calls.length >= 3);
      await page.locator(".feedLine").last().click({ button: "right" });
      await page.locator(".feedMenu .error").click();
      await page.locator(".feedLine").nth(1).waitFor({ state: "detached" });
      await page.locator("#msg button").click();
      await page.locator(".feedLine").nth(1).waitFor();
      await page.locator("aside header button:has(.lucide-plus)").click();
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

test(
  "list styles, photo gallery, mute, reading settings and Read Later survive navigation",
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
    for (const search of ["?demo&en", "?layout"]) {
      const page = await browser.newPage({
        viewport: { width: 1250, height: 680 },
      });
      page.setDefaultTimeout(3000);
      await servePhotoFixture(page);
      await page.goto("http://localhost:9123/" + search);
      const mount = async () => {
        await page.addScriptTag({ content: outputFiles[0].text });
        await page.locator("#feed .row").waitFor();
      };
      await mount();
      const height = () =>
        page.locator("#feed .row").evaluate((el) => el.clientHeight);
      const normal = await height();
      await page.locator("aside footer .icon").click();
      await page.locator(".settingsPage input[type=checkbox]").first().check();
      await page.locator(".settingsTop .link").click();
      await page.locator("main.compact").waitFor();
      const compact = await height();
      assert.ok(compact < normal * 0.8);
      await page.reload();
      await mount();
      assert.equal(await height(), compact);
      await page.locator("section header button").last().click();
      await page
        .getByRole("menuitem", {
          name: search.includes("demo") ? "Standard list" : "标准列表",
        })
        .click();
      assert.equal(await height(), normal);
      await page.locator(".feedLine .nav").first().click();
      if (search.includes("demo")) {
        await page.locator("section header button").last().click();
        await page.getByRole("menuitem", { name: "Photo list" }).click();
        await page.locator(".cover").click();
        await page.getByText("1 / 3", { exact: true }).waitFor();
        await page.keyboard.press("ArrowRight");
        assert.equal(await page.locator(".photoCount").innerText(), "2 / 3");
        await page.keyboard.press("Escape");
        await page.reload();
        await mount();
        await page.locator(".cover").waitFor();
        await page.locator(".feedLine").first().click({ button: "right" });
        await page.getByRole("menuitem", { name: "Mute for 7 days" }).click();
        await page.locator(".mutedIcon").waitFor();
        await page.locator("#nav .nav").first().click();
        assert.equal(await page.locator("#feed .row").count(), 0);
        await page.locator(".feedLine .nav").first().click();
        await page.locator("#feed .row").waitFor();
      } else {
        await page
          .locator("#app")
          .evaluate((el) => el.setAttribute("data-scheme", "dark"));
        assert.equal(
          await page
            .locator("main")
            .evaluate((el) => getComputedStyle(el).colorScheme),
          "dark",
        );
        await page.locator(".meta .link").click();
        await page.getByText("Expanded article").first().waitFor();
        await page.locator("aside footer .icon").click();
        await page.locator(".settingsPage select").first().selectOption("21");
        await page.locator(".settingsPage select").nth(2).selectOption("ja");
        await page.keyboard.press("Escape");
        await page.locator(".settingsPage").waitFor({ state: "detached" });
        assert.equal(
          await page.evaluate(() => window.state.prefs.target),
          "ja",
        );
        assert.equal(
          await page
            .locator(".page")
            .evaluate((el) => getComputedStyle(el).getPropertyValue("--size")),
          "21px",
        );
        await page.locator("#feed .rowSave").click();
        await page.locator("#nav .nav").nth(2).click();
        await page.locator("#feed .row").click();
        await page.locator("article header .lucide-star").click();
        await page
          .locator("#reader")
          .evaluate((el) => (el.scrollTop = el.scrollHeight));
        await page
          .locator("#msg")
          .getByText(/已读完/)
          .waitFor({ timeout: 6000 });
        assert.equal(await page.locator("#feed .row").count(), 1);
        assert.equal(
          await page.evaluate(() => localStorage.getItem("dsh-feeds.later")),
          "[]",
        );
        assert.equal(await page.locator("#feed .row .star").count(), 1);
      }
      await page.close();
    }
  },
);

test(
  "the visible list skips read rows until explicitly opened",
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
      viewport: { width: 1320, height: 900 },
    });
    page.setDefaultTimeout(6000);
    await servePhotoFixture(page);
    await page.goto("http://localhost:9123/?listTranslation");
    await page.addScriptTag({ content: outputFiles[0].text });
    await page.waitForFunction(() => window.calls.includes("unread"));
    assert.deepEqual(await page.evaluate(() => window.calls), ["unread"]);
    await page.locator("#feed .row").nth(1).click();
    await page.waitForFunction(() => window.calls.includes("read"));
    assert.deepEqual(await page.evaluate(() => window.calls), [
      "unread",
      "read",
    ]);
  },
);
