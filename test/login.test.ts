import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BrowserProvider } from "../src/browser.ts";
import { browserTypes, manualLoginByDefault } from "../src/common.ts";
import { loginUrl } from "../src/login.ts";

test("only Instagram defaults to a manually closed Chrome window", () => {
  assert.deepEqual(Object.keys(browserTypes).filter(manualLoginByDefault), [
    "instagramBrowser",
  ]);
});
const controls: Record<string, string> = {
  qiemanBrowser:
    '<header><span class="ant-badge"><span class="ant-avatar">Me</span></span></header>',
  xBrowser: '<nav><a href="/notifications">Notifications</a></nav>',
  instagramBrowser: '<a href="/direct/inbox/">Inbox</a>',
  weiboBrowser:
    '<div class="woo-tab-item-main"><div class="woo-badge-box"><img class="_avatar_example" width="30" height="30"></div></div>',
  zhihuBrowser:
    '<button class="AppHeader-profileEntry"><img class="AppHeader-profileAvatar" width="24" height="24"></button>',
  xhsBrowser:
    '<ul class="side-bar"><li class="user"><a href="/user/profile/123"><span class="reds-avatar">Me</span></a></li></ul>',
};
test(
  "dedicated Chrome waits for stable account controls on the right site",
  { skip: !process.env.FEEDS_TEST_CHROME },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "feeds-login-"));
    const reader = new BrowserProvider(dir);
    const launch = reader.launch.bind(reader);
    let active: import("playwright-core").BrowserContext | undefined;
    t.after(async () => {
      await active?.close();
      rmSync(dir, { recursive: true, force: true });
    });
    reader.launch = async (headless) => {
      assert.equal(headless, false);
      active = await launch(true);
      await active.route("**/*", (r) =>
        r.fulfill({ contentType: "text/html", body: "Sign in" }),
      );
      return active;
    };
    for (const kind of Object.keys(browserTypes)) {
      const id = await reader.login(kind, false);
      const context = active as
        import("playwright-core").BrowserContext | undefined;
      assert.ok(context);
      const page = context.pages()[0];
      await page.waitForLoadState();
      assert.equal(await reader.pollLogin(id), true);
      assert.equal(await reader.pollLogin(id), true);
      const show = async (extra = "") =>
        page.setContent(controls[kind] + extra);
      if (kind === "qiemanBrowser") {
        await assert.rejects(reader.login("instagramBrowser"), /Chrome/);
        await show();
        assert.equal(await reader.pollLogin(), true);
        assert.equal(await reader.pollLogin("stale"), true);
        assert.equal(page.isClosed(), false);
        await page.goto("https://example.org/");
        await show();
        assert.equal(await reader.pollLogin(id), true);
        assert.equal(await reader.pollLogin(id), true);
        await page.goto(loginUrl(kind));
        await show('<input type="password">');
        assert.equal(await reader.pollLogin(id), true);
        assert.equal(await reader.pollLogin(id), true);
        await show('<iframe src="/captcha"></iframe>');
        assert.equal(await reader.pollLogin(id), true);
        assert.equal(await reader.pollLogin(id), true);
        await show();
        const other = await context.newPage();
        assert.equal(await reader.pollLogin(id), true);
        assert.equal(await reader.pollLogin(id), true);
        await other.close();
      }
      await show();
      assert.equal(await reader.pollLogin(id), true);
      assert.equal(reader.loginOpen(), true);
      await page.setContent("Signed out");
      assert.equal(await reader.pollLogin(id), true);
      await show();
      assert.equal(await reader.pollLogin(id), true);
      assert.equal(await reader.pollLogin(id), false, kind);
      assert.equal(page.isClosed(), true);
    }
  },
);
