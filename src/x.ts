import type { Block } from "./types.ts";
import { existsSync, readlinkSync } from "node:fs";
import { chromium } from "playwright-core";
import { hash } from "./feed.ts";
import { address, browserTypes, browserIssues } from "./common.ts";
import { openLogin } from "./login.ts";
import { readSocial } from "./social.ts";
import { join } from "node:path";

export function extractPosts() {
  return [...document.querySelectorAll("article")].map((article) => {
    const link =
      article
        .querySelector<HTMLElement>('a[href*="/status/"] time')
        ?.closest<HTMLAnchorElement>("a") ||
      [
        ...article.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]'),
      ].find((a) => /^\/\w+\/status\/\d+$/.test(a.pathname));
    const content =
      article.querySelector<HTMLElement>('[data-testid="tweetText"]') ||
      article.querySelector<HTMLElement>('span[class*="text-[length:inherit]"]')
        ?.parentElement;
    let text = content?.innerText.trim() || "";
    for (const a of content?.querySelectorAll<HTMLAnchorElement>("a[href]") ||
      []) {
      const label = a.innerText.trim();
      if (
        label &&
        label.includes("/") &&
        /^https?:/.test(a.protocol) &&
        !label.startsWith("@")
      )
        text = text.replace(label, () => a.href);
    }
    return {
      avatar: article.querySelector<HTMLImageElement>(
        'img[src^="https://pbs.twimg.com/profile_images/"]',
      )?.src,
      quote: article.querySelectorAll<HTMLElement>(
        '[data-testid="tweetText"]',
      )[1]?.innerText,
      path: link?.pathname,
      date: link?.querySelector("time")?.dateTime,
      text,
      images: [
        ...article.querySelectorAll<HTMLImageElement>(
          'img[src^="https://pbs.twimg.com/media/"]',
        ),
      ].map((i) => i.src),
    };
  });
}

export function xFeed(
  url: string,
  posts: {
    path?: string;
    images: string[];
    text: string;
    quote?: string;
    avatar?: string;
    date?: string;
  }[],
) {
  const handle = new URL(url).pathname.slice(1);
  const items = new Map();
  for (const post of posts) {
    const match = /^\/([\w]{1,15})\/status\/(\d+)$/.exec(post.path ?? "");
    if (!match || match[1].toLowerCase() !== handle.toLowerCase()) continue;
    const href = "https://x.com" + post.path;
    const images = post.images.filter((s) =>
      s.startsWith("https://pbs.twimg.com/media/"),
    );
    const body: Block[] = images.map((image) => ({ image }));
    if (post.text) body.unshift({ text: post.text });
    if (post.quote && post.quote !== post.text)
      body.push({ text: post.quote, quote: true });
    if (!body.length) body.push({ text: href });
    items.set(href, {
      id: hash(url, href),
      href,
      author: "@" + handle,
      date:
        Date.parse(post.date ?? "") ||
        Number(BigInt(match[2]) >> 22n) + 1288834974657,
      social: true,
      title: post.text.slice(0, 60) || "@" + handle,
      excerpt: post.text.slice(0, 600),
      image: images[0] || "",
      body,
    });
  }
  if (!items.size) throw Error(browserIssues.noPosts);
  return {
    title: "@" + handle,
    icon: posts.find(
      (p) =>
        p.path?.toLowerCase().startsWith("/" + handle.toLowerCase() + "/") &&
        p.avatar,
    )?.avatar,
    items: [...items.values()],
  };
}

export class XReader {
  readonly dir: string;
  queue: Promise<unknown>;
  loginProcess?: import("node:child_process").ChildProcess;
  constructor(dir: string) {
    this.dir = dir;
    this.queue = Promise.resolve();
  }
  enqueue<T>(task: () => Promise<T>) {
    const job = this.queue.then(task);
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
  login(kind = "xBrowser") {
    return this.enqueue(async () => {
      const child = await openLogin(this.dir, [kind]);
      this.loginProcess = child;
      child.once("exit", () => {
        if (this.loginProcess === child) this.loginProcess = undefined;
      });
      return true;
    });
  }
  loginOpen() {
    if (this.loginProcess) return true;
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
  read(url: string, kind = "xBrowser", background = false) {
    return this.enqueue(async () => {
      if (!Object.hasOwn(browserTypes, kind) || address(kind, url) !== url)
        throw Error("请检查主页地址和平台");
      if (
        this.loginOpen() ||
        (kind !== "instagramBrowser" && !existsSync(this.dir))
      )
        throw Error(browserIssues.login);
      const minimized = background && kind === "xBrowser";
      const ctx = await this.launch(background && !minimized, minimized);
      try {
        const page = ctx.pages()[0] || (await ctx.newPage());
        if (minimized) {
          const session = await ctx.newCDPSession(page);
          try {
            const { windowId } = await session.send(
              "Browser.getWindowForTarget",
            );
            await session.send("Browser.setWindowBounds", {
              windowId,
              bounds: { windowState: "minimized" },
            });
          } catch {
          } finally {
            await session.detach();
          }
        }
        if (kind !== "xBrowser") {
          const avatars = new Map();
          if (kind === "weiboBrowser")
            page.on("response", (response) => {
              const u = new URL(response.url());
              if (
                u.protocol === "https:" &&
                /^tvax\d+\.sinaimg\.cn$/.test(u.hostname) &&
                response.ok()
              )
                avatars.set(u.href, response);
            });
          await page.goto(url, {
            waitUntil: "domcontentloaded",
            timeout: 20000,
          });
          const feed = await readSocial(page, kind, url);
          if (kind === "weiboBrowser")
            feed.icon = await weiboIcon(avatars.get(feed.icon));
          return feed;
        }
        let status;
        page.on("response", (r) => {
          if (
            r.request().isNavigationRequest() &&
            r.frame() === page.mainFrame()
          )
            status = r.status();
        });
        try {
          await page.goto(url, {
            waitUntil: "domcontentloaded",
            timeout: 20000,
          });
        } catch {
          if ([401, 403, 429].includes(status ?? 0))
            throw Error(browserIssues.limited);
          throw Error("无法打开 X，请检查网络连接。");
        }
        await page
          .locator('article a[href*="/status/"]')
          .first()
          .waitFor({ timeout: 15000 })
          .catch(() => {});
        const current = new URL(page.url());
        if (current.origin + current.pathname.toLowerCase() !== url)
          throw Error(browserIssues.login);
        const posts = [];
        for (let i = 0; i < 4; i++) {
          posts.push(...(await page.evaluate(extractPosts)));
          if (i === 3 || !posts.length) break;
          await page.mouse.wheel(0, 900);
          await page.waitForTimeout(650);
        }
        return xFeed(url, posts);
      } finally {
        await ctx.close();
      }
    });
  }
}

export async function weiboIcon(response?: { body(): Promise<Buffer> }) {
  if (!response) return;
  const bytes = await response.body().catch((): null => null);
  if (!bytes || bytes.length > 256 * 1024) return;
  const mime =
    bytes.subarray(0, 3).toString("hex") === "ffd8ff"
      ? "jpeg"
      : bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
        ? "png"
        : bytes.subarray(0, 4).toString() === "RIFF" &&
            bytes.subarray(8, 12).toString() === "WEBP"
          ? "webp"
          : null;
  if (mime) return "data:image/" + mime + ";base64," + bytes.toString("base64");
}
