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
    await page.locator("main").press("/");
    await page.locator("#find").fill("文章");
    await page.locator("#find").press("Escape");
    assert.equal(await page.locator("#feed .row").count(), 1);
    await page.locator("main").press("u");
    assert.equal(await page.locator(".arrivals").count(), 1);
    await page.locator("main").press("u");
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
    await page.locator(".extra").click();
    await page.locator("#feed .row").last().click();
    await page.locator("main").press("/");
    await page.locator("#find").fill("文章");
    await page
      .locator("#feed .row h3")
      .filter({ hasText: /^文章$/ })
      .waitFor();
    await page.locator("#find").fill("missing");
    await page.locator("#find").press("Escape");
    assert.equal(await page.locator(".headline h1").innerText(), "文章");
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
      const autoClose = page.getByRole("checkbox", {
        name: /登录成功后自动关闭|Close dedicated Chrome/,
      });
      assert.ok(await autoClose.isChecked());
      await autoClose.uncheck();
      await page.locator(".connection button").last().click();
      await page
        .getByText(
          /登录后请完全退出专用 Chrome|After signing in, quit the dedicated Chrome/,
        )
        .waitFor();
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
      await page.locator("main").focus();
      await page.keyboard.press("/");
      const find = page.locator("#find");
      await find.fill("slow");
      await page.waitForTimeout(250);
      await find.fill("missing");
      await page.getByText(/No matches|未找到匹配/).waitFor();
      await page.waitForTimeout(350);
      assert.equal(await page.locator("#feed .row").count(), 0);
      await find.fill("paragraph");
      await page.locator("#feed .row mark").waitFor();
      if (search.includes("layout")) {
        await find.press("Enter");
        await page.locator("#reader .found").waitFor();
        assert.match(
          await page.locator("#reader .found").innerText(),
          /paragraph/i,
        );
      }
      await page.keyboard.press("Escape");
      await page.locator("#find").waitFor({ state: "detached" });
      assert.equal(
        await page.locator("#reader").evaluate((el) => el.scrollTop),
        0,
      );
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
      await page.locator("main").press("/");
      await find.fill("paragraph");
      await page.locator("#feed .row mark").waitFor();
      await find.press("Escape");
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
        await page.locator("#feed .rowSave").click();
        await page.getByRole("button", { name: "保存全文到本机" }).click();
        await page.getByText("全文已保存到本机").waitFor();
        await page.getByText("Expanded article").first().waitFor();
        await page.locator("aside footer .icon").click();
        await page.locator(".settingsPage select").first().selectOption("21");
        await page
          .locator('.settingsPage select:has(option[value="ja"])')
          .selectOption("ja");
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
  "a refused passage leaves other translations visible and retry targets one paragraph",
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
        viewport: { width: 1060, height: 900 },
      });
      page.setDefaultTimeout(6000);
      await servePhotoFixture(page);
      await page.goto("http://localhost:9123/?listTranslation&refusal&" + lang);
      await page.addScriptTag({ content: outputFiles[0].text });
      await page.locator("#feed .row h3").getByText("翻译").first().waitFor();
      const failed = page.locator('.paragraph[data-block="1"] .error');
      await failed.waitFor();
      assert.match(
        await failed.innerText(),
        lang === "en" ? /declined/ : /模型拒绝/,
      );
      await page.locator('.paragraph[data-block="2"] .translation').waitFor();
      const retry = failed.locator("button");
      await retry.press("Enter");
      await failed.waitFor();
      assert.deepEqual(
        await page.evaluate(() => window.requests.at(-1)?.offsets),
        [2],
      );
      await page
        .locator('.paragraph[data-block="34"]')
        .scrollIntoViewIfNeeded();
      await page.locator('.paragraph[data-block="31"] .translation').waitFor();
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

test(
  "first preview, today filters, focus and comparison drafts in both locales",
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
      page.setDefaultTimeout(3500);
      await servePhotoFixture(page);
      const open = async (mode: string) => {
        await page.goto("http://localhost:9123/?" + mode + "&" + lang);
        await page.addScriptTag({ content: outputFiles[0].text });
      };
      await open("upgrade");
      const update = page.locator(".updateNotice");
      await update.waitFor();
      assert.match(
        (await update.getAttribute("aria-label")) ?? "",
        lang === "zh" ? /订阅 v0\.1\.10/ : /Feeds v0\.1\.10/,
      );
      for (const width of [172, 202, 270]) {
        await page
          .locator("main")
          .evaluate((el, w) => el.style.setProperty("--a", w + "px"), width);
        assert.ok(
          await update.evaluate((el) => el.scrollWidth <= el.clientWidth),
        );
      }
      await page.setViewportSize({ width: 390, height: 680 });
      await page.locator("section header .icon").first().click();
      await update.press("Enter");
      assert.deepEqual(await page.evaluate(() => window.calls), ["openPlugin"]);
      await page.setViewportSize({ width: 1250, height: 680 });
      await open("empty");
      assert.equal(await update.count(), 0);
      await page.locator("article .empty .primary").click();
      await page.setViewportSize({ width: 390, height: 680 });
      await page
        .getByRole("button", {
          name: lang === "zh" ? "且慢" : "Qieman",
          exact: true,
        })
        .press("Enter");
      const profile = page.getByPlaceholder(/且慢个人主页|Qieman profile/);
      await profile.fill("123");
      await profile.press("Enter");
      await page.locator(".preview").waitFor();
      assert.ok(
        await page.evaluate(() => window.calls.includes("qiemanBrowser")),
      );
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 1250, height: 680 });
      await page.locator("article .empty .primary").click();
      await page.setViewportSize({ width: 390, height: 680 });
      const profileInput = page.locator("form input[placeholder]").first();
      await profileInput.fill("https://xhslink.com/o/demo");
      await profileInput.press("Enter");
      await page.getByText(/打开 Chrome 登录|Open Chrome to sign in/).waitFor();
      assert.ok(
        await page
          .getByRole("checkbox", {
            name: /登录成功后自动关闭|Close dedicated Chrome/,
          })
          .isChecked(),
      );
      await profileInput.fill("https://www.instagram.com/login_test/");
      await profileInput.press("Enter");
      const closeAfterLogin = page.getByRole("checkbox", {
        name: /登录成功后自动关闭|Close dedicated Chrome/,
      });
      await closeAfterLogin.waitFor();
      assert.equal(await closeAfterLogin.isChecked(), false);
      await page.getByText(/Instagram 验证|Instagram verification/).waitFor();
      await closeAfterLogin.check();
      await page
        .getByText(/打开 Chrome 登录|Open Chrome to sign in/)
        .press("Enter");
      await page
        .getByText(/无法打开登录页|Could not open the sign-in page/)
        .waitFor();
      await closeAfterLogin.uncheck();
      await page
        .getByText(/在 Chrome 中检查访问权限|Check access in Chrome/)
        .press("Enter");
      await page
        .getByRole("status")
        .filter({ hasText: /⌘Q.*Alt\+F.*X/ })
        .waitFor();
      await page.locator(".preview").waitFor();
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 1250, height: 680 });
      await page.locator("article .empty .primary").click();
      await page.getByText(/试读示例|Preview an example/).press("Enter");
      await page.locator(".preview").waitFor();
      await page.getByText(/可能产生费用|Charges may apply/).waitFor();
      await page.locator("form select").last().selectOption("off");
      await page.getByText(/仅手动翻译|Manual translation only/).waitFor();
      await page.keyboard.press("Escape");
      await page.locator("article .empty .primary").click();
      await page.getByText(/跨平台搜索作者|Find an author across/).click();
      await page.locator(".lookup input").fill("Writer");
      await page.locator(".lookup input").press("Enter");
      await page.getByText("A Writer · Example").click();
      for (const el of await page.locator(".lookup .preview").all()) {
        await el.locator("button").first().click();
        await el.getByRole("checkbox").check();
      }
      assert.equal(await page.evaluate(() => window.state.feeds.length), 0);
      await page.locator(".lookup .primary").click();
      await page.locator(".feedLine").getByText("A Writer").waitFor();
      assert.equal(await page.evaluate(() => window.state.feeds.length), 2);
      await page.evaluate(() => localStorage.clear());
      await open("fresh");
      await page.getByText(/仅手动$|Manual only/).click();
      await page.waitForFunction(() => !window.state.prefs.askTranslation);
      assert.equal(await page.evaluate(() => window.requests.length), 0);
      await page.locator(".reveal").click();
      assert.equal(await page.locator(".row").count(), 4);
      await page
        .getByRole("button", {
          name: lang === "zh" ? "列表操作" : "List actions",
        })
        .click();
      await page.getByText(/AI 语义去重|Find duplicates with AI/).click();
      assert.equal(
        await page.evaluate(() => window.calls.includes("similar")),
        false,
      );
      await page
        .getByRole("button", {
          name: lang === "zh" ? "开始比较" : "Compare",
          exact: true,
        })
        .click();
      await page.getByText(/展开相似内容|Show similar items/).click();
      assert.equal(await page.locator(".row").count(), 4);
      await page.evaluate(() => localStorage.clear());
      await open("mixed");
      const filters = page.locator(".timeline button");
      const rows = page.locator("#feed .row");
      await page.locator(".feedLine").first().hover();
      const pin = page.locator(".feedLine button:has(.lucide-pin)").first();
      await pin.click();
      await filters.nth(3).click();
      await pin.click();
      assert.equal(await filters.first().getAttribute("aria-pressed"), "true");
      await filters.nth(2).press("Enter");
      assert.equal(await rows.count(), 1);
      assert.equal(
        await rows
          .locator(".tweet")
          .evaluate((el) => getComputedStyle(el).display),
        "block",
      );
      await rows.getByText("Short update").click();
      await filters.nth(1).click();
      await rows.locator("h3").dblclick();
      await page.locator("main.focus").waitFor();
      await page.keyboard.press("/");
      await page.locator("#find").waitFor();
      await page.keyboard.press("Escape");
      await page.locator("main.focus").waitFor();
      await page.keyboard.press("Escape");
      await filters.first().click();
      await page.locator("#feed [role=status]").waitFor();
      assert.equal(await rows.count(), 2);
      await rows.first().click({ button: "right" });
      await page.getByText(/回顾作者观点|Trace this author/).click();
      await page.waitForFunction(() =>
        window.calls.some(
          (s) =>
            s.includes("feeds_search") &&
            s.includes("Example") &&
            s.includes("feeds_read"),
        ),
      );
      await page.locator(".feedLine").last().click();
      await page
        .getByText(/重新登录 · 管理订阅|Sign in again · Manage feed/)
        .click();
      const loginDialog = page.getByRole("dialog");
      await loginDialog.locator("p.error").waitFor();
      await loginDialog
        .getByText(/打开 Chrome 登录|Open Chrome to sign in/)
        .click();
      await loginDialog.getByText(/停止等待|Stop waiting/).waitFor();
      await loginDialog.getByText(/正在等待登录|Waiting for sign-in/).waitFor();
      await loginDialog
        .getByRole("status")
        .filter({ hasText: /⌘Q.*Alt\+F.*X/ })
        .waitFor();
      assert.equal(await loginDialog.locator("p.error").count(), 0);
      await loginDialog
        .getByRole("status")
        .filter({ hasText: /刷新完成|Feeds refreshed/ })
        .waitFor();
      await page.keyboard.press("Escape");
      await page.getByText(/核对并合并|Review accounts/).click();
      assert.equal(await page.locator("form input:checked").count(), 1);
      await page.keyboard.press("Escape");
      assert.equal(await page.locator(".feedLine").count(), 2);
      await page.locator("aside .nav").first().click();
      await page.setViewportSize({ width: 390, height: 680 });
      await page.locator("main").press("Escape");
      await filters.nth(2).click();
      await rows.getByText("Short update").waitFor();
      await page.close();
    }
  },
);

test(
  "saved lists refresh only their sources and search preserves the reading position",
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
      viewport: { width: 1280, height: 650 },
    });
    page.setDefaultTimeout(2500);
    await servePhotoFixture(page);
    await page.goto("http://localhost:9123/?mixed");
    await page.evaluate(() =>
      localStorage.setItem("dsh-feeds.later", JSON.stringify(["a"])),
    );
    await page.addScriptTag({ content: outputFiles[0].text });
    const nav = page.locator("#nav .nav");
    await nav.nth(2).click();
    await page.locator("#feed .rowSave.saved").waitFor();
    const refresh = async () => {
      await page.evaluate(() => (window.calls.length = 0));
      await page.locator("main").press("r");
      return page.evaluate(() => window.calls.slice());
    };
    const later = await refresh();
    await page.locator("#feed .rowFavorite").click();
    await nav.nth(3).click();
    const starred = await refresh();
    await page.locator("#feed .rowFavorite").click();
    const empty = await refresh();
    await nav.nth(1).click();
    const all = await refresh();
    const reader = page.locator("#reader");
    await page.locator("#reader .paragraph").first().waitFor();
    await reader.evaluate((el) => (el.scrollTop = 440));
    await page.waitForTimeout(100);
    await page.locator("main").press("/");
    const find = page.locator("#find");
    await find.fill("paragraph");
    await find.press("Enter");
    await page.locator("#reader .found").waitFor();
    const opened = await page.locator("#reader .found").count();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    const top = await reader.evaluate((el) => el.scrollTop);
    await reader.hover();
    await page.mouse.wheel(0, -130);
    await page.waitForTimeout(100);
    await page.locator("main").press("/");
    await find.fill("文章");
    await page.waitForTimeout(300);
    await find.press("Escape");
    await page.waitForTimeout(150);
    const dismissed = await reader.evaluate((el) => el.scrollTop);
    assert.equal(dismissed, 310);
    await page.locator("main").press("/");
    await find.fill("slow");
    await find.press("Enter");
    await find.fill("missing");
    await page.getByText("当前列表未找到匹配内容").waitFor();
    await find.fill("文章");
    await page.evaluate(() => (window.requests.length = 0));
    await page.waitForTimeout(1050);
    assert.equal(await page.evaluate(() => window.requests.length), 0);
    assert.equal(await page.locator("#reader .found").count(), 0);
    await find.press("Escape");
    await page.getByRole("button", { name: "列表操作" }).click();
    await page.getByRole("menuitem", { name: "切换详情栏" }).click();
    await page.locator("main.hideR").waitFor();
    await page.locator("main").press("/");
    await find.fill("paragraph");
    await find.press("Enter");
    await page.locator("#reader .found").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("main.hideR").waitFor();
    await page.setViewportSize({ width: 390, height: 680 });
    await page.locator("main").press("Escape");
    await page.locator("main").press("/");
    await find.fill("paragraph");
    await find.press("Enter");
    await page.locator("#reader .found").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("main.mobileList").waitFor();
    await page.locator("#feed .row").first().click();
    await page.locator("main").press("/");
    await find.waitFor();
    await find.press("Escape");
    await page.locator("#reader").waitFor();
    await page.setViewportSize({ width: 1280, height: 650 });
    await page.locator("main").press("/");
    await find.fill("paragraph");
    await find.press("Enter");
    await page.locator("#reader .found").waitFor();
    await page.evaluate(() => {
      window.state.revision = "still-matches";
      window.state.posts[1].excerpt = "paragraph";
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.locator("#feed .row").nth(1).waitFor();
    await page.locator("#reader .found").waitFor();
    await page.evaluate(() => {
      window.state.revision = "replaced";
      window.state.posts[1].excerpt = "Short update";
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.getByText("正在搜索本地正文…").waitFor();
    assert.equal(await page.locator("#feed mark").count(), 0);
    await page.getByText("当前列表未找到匹配内容").waitFor();
    assert.deepEqual(
      { later, starred, empty, all, opened, top },
      {
        later: ["abc"],
        starred: ["abc"],
        empty: [],
        all: ["abc,second"],
        opened: 1,
        top: 440,
      },
    );
  },
);

async function readerFixture(t: import("node:test").TestContext) {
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
  return { browser, outputFiles };
}
test(
  "Escape closes the subscription form as soon as the preview is ready",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const { outputFiles, browser } = await readerFixture(t);
    const page = await browser.newPage();
    await servePhotoFixture(page);
    await page.goto("http://localhost:9123/?empty&en");
    await page.addScriptTag({ content: outputFiles[0].text });
    await page.locator("article .empty .primary").click();
    const form = page.getByRole("dialog");
    await form.evaluate((el) => {
      // Deliver Escape on the first ready DOM update, before another frame.
      const observer = new MutationObserver(() => {
        if (
          !el.querySelector(".preview") ||
          !el.querySelector(".primary.push:enabled")
        )
          return;
        observer.disconnect();
        el.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            bubbles: true,
            composed: true,
          }),
        );
      });
      observer.observe(el, {
        childList: true,
        subtree: true,
        attributes: true,
      });
    });
    await page.getByText("Preview an example").press("Enter");
    await form.waitFor({ state: "detached", timeout: 2000 });
    assert.equal(await page.evaluate(() => window.state.feeds.length), 0);
  },
);
test(
  "Read Later keeps a one-screen preview and protects local bookmarks on startup",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const { outputFiles, browser } = await readerFixture(t);
    for (const locale of ["zh", "en"]) {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 740 },
      });
      await servePhotoFixture(page);
      await page.goto("http://localhost:9123/?layout&preview&" + locale);
      await page.clock.install();
      await page.evaluate(() =>
        localStorage.setItem("dsh-feeds.later", '["a"]'),
      );
      await page.addScriptTag({ content: outputFiles[0].text });
      await page.locator("#nav .nav").nth(2).click();
      await page.locator(".copy .paragraph").first().waitFor();
      await page.waitForTimeout(150);
      await page.clock.fastForward(4100);
      assert.equal(
        await page.evaluate(() => localStorage.getItem("dsh-feeds.later")),
        '["a"]',
      );
      assert.ok(await page.evaluate(() => window.calls.includes("protect:a")));
      await page.locator("main").press("b");
      await page.waitForFunction(
        () => window.calls.includes("protect:"),
        null,
        { timeout: 2000 },
      );
      await page.goto(
        "http://localhost:9123/?layout&preview&complete&" + locale,
      );
      await page.evaluate(() =>
        localStorage.setItem("dsh-feeds.later", '["a"]'),
      );
      await page.addScriptTag({ content: outputFiles[0].text });
      await page.locator("#nav .nav").nth(2).click();
      await page.locator(".copy .paragraph").first().waitFor();
      await page.waitForTimeout(150);
      await page.clock.fastForward(4100);
      assert.equal(
        await page.evaluate(() => localStorage.getItem("dsh-feeds.later")),
        "[]",
      );
      await page.close();
    }
  },
);

test(
  "a long timeline keeps a bounded set of rows while scrolling, and marks unloaded items",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const { outputFiles, browser } = await readerFixture(t);
    const page = await browser.newPage({
      viewport: { width: 1200, height: 660 },
    });
    page.setDefaultTimeout(4000);
    await servePhotoFixture(page);
    await page.goto("http://localhost:9123/?en");
    await page.evaluate(() => localStorage.setItem("dsh-feeds.limit", "800"));
    await page.addScriptTag({ content: outputFiles[0].text });
    await page.locator("#feed .row").first().waitFor();
    await page.evaluate(() => {
      window.state.posts = Array.from({ length: 900 }, (_, i) => ({
        ...window.state.posts[0],
        title: "Story " + i,
        id: String(i),
      }));
      window.state.revision = "many";
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.locator(".arrivals").click();
    const feed = page.locator("#feed");
    for (let i = 1; i <= 7; i++) {
      await feed.evaluate((el) => (el.scrollTop = el.scrollHeight));
      await page
        .getByText("Story " + i * 80, { exact: true })
        .first()
        .waitFor({ state: "attached" });
    }
    await page.waitForTimeout(200);
    assert.ok((await feed.locator(".row").count()) <= 320);
    await feed.evaluate((el) => (el.scrollTop = 0));
    await feed
      .locator(".row")
      .first()
      .getByText("Story 0", { exact: true })
      .waitFor();
    await page.locator("main").press("Control+Shift+A");
    await page.getByText(/Mark all read.*900/).click();
    assert.equal(
      await page.evaluate(
        () => (window.marks.at(-1) as { ids: string[] }).ids.length,
      ),
      900,
    );
  },
);

test(
  "virtual pages restore the same compact row and translate each preview once",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const { outputFiles, browser } = await readerFixture(t);
    const page = await browser.newPage({
      viewport: { width: 1200, height: 660 },
    });
    page.setDefaultTimeout(4000);
    await servePhotoFixture(page);
    const feed = page.locator("#feed");
    const mount = async (mode: string) => {
      await page.goto("http://localhost:9123/?timeline&" + mode);
      await page.evaluate(() => {
        localStorage.setItem("dsh-feeds.limit", "800");
        localStorage.setItem("dsh-feeds.compact", "true");
      });
      await page.addScriptTag({ content: outputFiles[0].text });
      await feed.locator(".row").first().waitFor();
    };
    await mount("listTranslation");
    await page.waitForFunction(() => window.calls.includes("row0"));
    await page.evaluate(() => {
      window.state.prefs.background = true;
      window.state.revision = "background";
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(1150);
    assert.equal(
      await page.evaluate(
        () => window.calls.filter((id) => id === "row0").length,
      ),
      1,
    );
    await page.evaluate(() => (window.calls = []));
    await feed.evaluate((el) => (el.scrollTop = 14000));
    await page.waitForFunction(() =>
      window.calls.some((id) => id.startsWith("row")),
    );
    const first = await page.evaluate(() =>
      window.calls.find((id) => id.startsWith("row"))!,
    );
    await feed.evaluate((el) => (el.scrollTop = 0));
    await feed.getByText("翻译", { exact: true }).first().waitFor();
    await feed.evaluate((el) => (el.scrollTop = 14000));
    await page.waitForTimeout(1300);
    const calls = await page.evaluate(
      (id) => window.calls.filter((i) => i === id).length,
      first,
    );
    await mount("en");
    const top = () =>
      feed.evaluate(
        (el) =>
          [...el.querySelectorAll(".row")]
            .find(
              (row) =>
                row.getBoundingClientRect().bottom >
                el.getBoundingClientRect().top,
            )
            ?.querySelector("h3")?.textContent,
      );
    for (let i = 0; i < 12; i++) {
      await feed.evaluate((el) => (el.scrollTop += 1100));
      await page.waitForTimeout(75);
    }
    await page.waitForTimeout(200);
    const before = await top();
    assert.ok(before?.startsWith("Story "));
    await mount("en");
    await page.waitForTimeout(250);
    assert.equal(await top(), before);
    assert.equal(calls, 1);
  },
);

test(
  "two tabs keep both bookmarks and scrolling a long summary does not finish it",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const { outputFiles, browser } = await readerFixture(t);
    const context = await browser.newContext({
      viewport: { width: 1220, height: 580 },
    });
    const pages = [await context.newPage(), await context.newPage()];
    for (const page of pages) {
      page.setDefaultTimeout(4000);
      await servePhotoFixture(page);
      await page.goto("http://localhost:9123/?mixed&preview");
      await page.addScriptTag({ content: outputFiles[0].text });
      await page.locator("#feed .row").first().waitFor();
    }
    for (const [i, page] of pages.entries()) {
      await page.bringToFront();
      const row = page.locator("#feed .row").nth(i);
      await row.hover();
      await row.locator(".rowSave").click();
    }
    const page = pages[1];
    await page.waitForFunction(() => window.calls.includes("protect:a,b"));
    await page.goto("http://localhost:9123/?layout&summary");
    await page.clock.install();
    await page.addScriptTag({ content: outputFiles[0].text });
    await page.locator("#nav .nav").nth(2).click();
    await page.locator(".copy .paragraph").first().waitFor();
    await page
      .locator("#reader")
      .evaluate((el) => (el.scrollTop = el.scrollHeight));
    await page.waitForTimeout(250);
    await page.clock.fastForward(4100);
    assert.equal(
      await page.evaluate(() => localStorage.getItem("dsh-feeds.later")),
      '["a","b"]',
    );
  },
);

test(
  "opening a folded post loads its text automatically in both locales",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const { outputFiles, browser } = await readerFixture(t);
    for (const locale of ["zh", "en"]) {
      const page = await browser.newPage({
        viewport: { width: 930, height: 600 },
      });
      page.setDefaultTimeout(5000);
      await servePhotoFixture(page);
      await page.goto("http://localhost:9123/?layout&caption&" + locale);
      await page.addScriptTag({ content: outputFiles[0].text });
      await page.locator(".copy").getByText("Expanded article").waitFor();
      await page.locator(".translation").first().waitFor();
      assert.equal(await page.evaluate(() => window.requests.length), 1);
      assert.equal(await page.getByText(/知乎|Zhihu/).count(), 0);
      await page.locator("main").press("b");
      await page.close();
    }
  },
);
