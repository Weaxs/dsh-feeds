import { randomUUID } from "node:crypto";
import { existsSync, readlinkSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import {
  address,
  browserIssues,
  browserTypes,
  manualLoginByDefault,
} from "./common.ts";
import { loginUrl, openLogin } from "./login.ts";
import { readPostText } from "./adapters/detail.ts";
import { XNavigationDenied } from "./adapters/x.ts";
import { adapters, loginMarkers } from "./adapters/index.ts";
export class BrowserProvider {
  readonly dir: string;
  queue: Promise<unknown>;
  private readonly queuedX: boolean[] = [];
  private shared?: import("playwright-core").BrowserContext;
  private signIn?: {
    id: string;
    page: import("playwright-core").Page;
    origin: string;
    marker: string;
    matched?: string;
    closing?: boolean;
  };
  loginProcess?: import("node:child_process").ChildProcess;
  constructor(dir: string) {
    this.dir = dir;
    this.queue = Promise.resolve();
  }
  enqueue<T>(task: () => Promise<T>, refreshX = false) {
    this.queuedX.push(refreshX);
    const job = this.queue.then(async () => {
      this.queuedX.shift();
      try {
        return await task();
      } finally {
        // A queued refresh can be skipped after settings change or a feed is removed.
        if (this.shared && !this.queuedX[0]) {
          const ctx = this.shared;
          this.shared = undefined;
          await ctx.close();
        }
      }
    });
    this.queue = job.catch(() => {});
    return job;
  }
  async launch(headless: boolean, minimized = false) {
    try {
      return await chromium.launchPersistentContext(this.dir, {
        channel: "chrome",
        chromiumSandbox: true,
        // Use the same OS credential storage as the manually launched Chrome profile.
        ignoreDefaultArgs: ["--use-mock-keychain", "--password-store=basic"],
        headless,
        args: minimized ? ["--start-minimized"] : [],
        timeout: 15000,
      });
    } catch {
      throw Error("无法启动订阅专用 Chrome，请确认已安装并关闭旧的登录窗口。");
    }
  }
  login(
    kind = "xBrowser",
    manual = manualLoginByDefault(kind),
  ): Promise<string> {
    return this.enqueue(async () => {
      const url = loginUrl(kind);
      if (this.loginOpen())
        throw Error("专用 Chrome 已打开，请先退出再重新登录。");
      const marker = loginMarkers[kind];
      if (!manual && marker) {
        const context = await this.launch(false);
        try {
          const page = context.pages()[0] ?? (await context.newPage());
          const session = {
            id: randomUUID(),
            page,
            origin: new URL(url).origin,
            marker,
          };
          this.signIn = session;
          context.once("close", () => {
            if (this.signIn === session) this.signIn = undefined;
          });
          await page.goto(url, { waitUntil: "commit", timeout: 20000 });
          return session.id;
        } catch {
          await context.close();
          throw Error("无法打开登录页，请检查网络或取消自动关闭后重试。");
        }
      }
      const child = await openLogin(this.dir, [kind]);
      this.loginProcess = child;
      child.once("exit", () => {
        if (this.loginProcess === child) this.loginProcess = undefined;
      });
      return "";
    });
  }
  // Only the waiting dialog polls this method. Background refresh must never close a window.
  async pollLogin(id?: string) {
    const session = this.signIn;
    if (!session || session.id !== id || session.closing)
      return this.loginOpen();
    const { page, origin, marker } = session;
    const context = page.context();
    const url = page.url();
    const current = new URL(url);
    const onlyLoginPage = () =>
      context.pages().length === 1 &&
      context.pages()[0] === page &&
      page.url() === url;
    if (
      current.origin !== origin ||
      /\/(?:recaptcha|challenge|checkpoint|captcha)(?:\/|$)/i.test(
        current.pathname,
      ) ||
      !onlyLoginPage() ||
      !(await page
        .locator(marker)
        .first()
        .isVisible()
        .catch(() => false)) ||
      (await page
        .locator(
          'input[type="password"]:visible, input[autocomplete="one-time-code"]:visible, [role="dialog"]:visible, iframe[src*="captcha"]:visible',
        )
        .count()
        .catch(() => 1)) ||
      !onlyLoginPage()
    ) {
      session.matched = undefined;
      return this.loginOpen();
    }
    if (session.matched !== url) {
      session.matched = url;
      return true;
    }
    if (this.signIn === session && !session.closing) {
      session.closing = true;
      try {
        await context.close();
      } finally {
        session.closing = false;
      }
    }
    return this.loginOpen();
  }
  loginOpen() {
    if (this.signIn || this.loginProcess) return true;
    if (this.shared) return false;
    // A crashed Chrome may leave a hostname-PID symlink. Chrome handles stale locks.
    try {
      const target = readlinkSync(join(this.dir, "SingletonLock"));
      const pid = Number(/-(\d+)$/.exec(target)?.[1]);
      if (Number.isSafeInteger(pid) && pid > 0) process.kill(pid, 0);
      return true;
    } catch (e) {
      return !(
        e instanceof Error &&
        "code" in e &&
        (e.code === "ENOENT" || e.code === "ESRCH")
      );
    }
  }
  async postText(kind: string, profile: string, href: string) {
    if (this.loginOpen() || !existsSync(this.dir))
      throw Error(browserIssues.login);
    return this.withPage(kind, false, (page) =>
      readPostText(page, kind, profile, href),
    );
  }
  async read(url: string, kind = "xBrowser", refresh = true) {
    if (!Object.hasOwn(browserTypes, kind) || address(kind, url) !== url)
      throw Error("请检查主页地址和平台");
    if (
      this.loginOpen() ||
      (kind !== "instagramBrowser" &&
        kind !== "qiemanBrowser" &&
        !existsSync(this.dir))
    )
      throw Error(browserIssues.login);
    return this.withPage(kind, refresh && kind === "xBrowser", (page) =>
      adapters[kind](page, url),
    );
  }
  private async withPage<T>(
    kind: string,
    batch: boolean,
    read: (page: Page) => Promise<T>,
  ) {
    if (this.shared) return this.readPage(read, batch, true);
    try {
      return await this.readPage(read, batch, false);
    } catch (error) {
      // X may reject headless navigation or return an empty timeline.
      if (
        kind !== "xBrowser" ||
        !(error instanceof Error) ||
        (error.message !== browserIssues.noPosts &&
          !(error instanceof XNavigationDenied))
      )
        throw error;
      return this.readPage(read, batch, true);
    }
  }
  private async readPage<T>(
    read: (page: Page) => Promise<T>,
    batch: boolean,
    minimized: boolean,
  ) {
    const ctx = this.shared ?? (await this.launch(!minimized, minimized));

    try {
      const page = ctx.pages()[0] || (await ctx.newPage());
      if (minimized && !this.shared) {
        const session = await ctx.newCDPSession(page);
        try {
          const { windowId } = await session.send("Browser.getWindowForTarget");
          await session.send("Browser.setWindowBounds", {
            windowId,
            bounds: { windowState: "minimized" },
          });
        } finally {
          await session.detach();
        }
      }
      if (batch && minimized && !this.shared && this.queuedX[0]) {
        this.shared = ctx;
        ctx.once("close", () => {
          if (this.shared === ctx) this.shared = undefined;
        });
      }

      return await read(page);
    } finally {
      if (ctx !== this.shared) await ctx.close();
    }
  }
}
