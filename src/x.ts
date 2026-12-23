import { imageData } from "./net.ts";
import type { Block } from "./types.ts";
import { existsSync, readlinkSync } from "node:fs";
import { chromium } from "playwright-core";
import { hash } from "./feed.ts";
import { address, browserTypes, browserIssues, webUrl } from "./common.ts";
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
    const quoted = article.querySelectorAll<HTMLElement>(
      '[data-testid="tweetText"]',
    )[1];
    const card =
      quoted?.closest('[role="link"]') ??
      article.querySelector('[role="link"]:not(a):has(time)');
    const source = [
      ...(card ?? article).querySelectorAll<HTMLAnchorElement>(
        'a[href*="/status/"]',
      ),
    ].find(
      (a) =>
        a.pathname !== link?.pathname &&
        /^https:\/\/(?:x|twitter)\.com$/.test(a.origin) &&
        /^\/\w+\/status\/\d+$/.test(a.pathname) &&
        !content?.contains(a) &&
        !quoted?.contains(a) &&
        (card || a.querySelector("time")),
    );
    const anchors = [
      ...(quoted?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? []),
    ]
      .map((a) => ({ label: a.innerText.trim(), url: a.href }))
      .filter((a) => a.label && /^https?:/.test(a.url));
    return {
      avatar: article.querySelector<HTMLImageElement>(
        'img[src^="https://pbs.twimg.com/profile_images/"]',
      )?.src,
      quote: {
        text: quoted?.innerText.trim(),
        path: source?.pathname,
        anchors,
      },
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

// Virtualized timelines can remove earlier articles while scrolling.
export async function collectPosts(page: import("playwright-core").Page) {
  const posts = await page.evaluate(extractPosts);
  if (!posts.length) return posts;
  let bottom = false;
  for (let step = 0; step < 10; step++) {
    const distance = await page.evaluate(() =>
      Math.min(
        innerHeight * 0.9,
        document.documentElement.scrollHeight - innerHeight - scrollY,
      ),
    );
    if (distance <= 1 && bottom) break;
    bottom = distance <= 1;
    if (!bottom) await page.mouse.wheel(0, distance);
    await page.waitForTimeout(bottom ? 650 : 400);
    posts.push(...(await page.evaluate(extractPosts)));
  }
  return posts;
}

type Quote = { text?: string; path?: string; anchors?: Block["anchors"] };
// X sometimes renders the entire quote as a clickable div without a permalink.
// Read only quote metadata from the timeline the profile has already loaded.
export function timelineQuotes(json: string, quotes: Map<string, Quote>) {
  JSON.parse(json, (_, node) => {
    const legacy = node?.legacy;
    if (
      !/^\d+$/.test(node?.rest_id) ||
      !/^\d+$/.test(legacy?.quoted_status_id_str)
    )
      return node;
    const result = node.quoted_status_result?.result;
    const quoted = (result?.tweet ?? result)?.legacy;
    const id = legacy.quoted_status_id_str;
    const path = legacy.quoted_status_permalink?.expanded?.match?.(
      /^https:\/\/(?:twitter|x)\.com(\/\w+\/status\/\d+)/,
    )?.[1];
    let text = typeof quoted?.full_text === "string" ? quoted.full_text : "";
    const anchors = [];
    for (const entity of quoted?.entities?.urls ?? []) {
      const url = webUrl(entity?.expanded_url);
      if (!url || !entity.url) continue;
      const label = entity.display_url || url;
      text = text.replace(entity.url, () => label);
      anchors.push({ label, url });
    }
    quotes.set(node.rest_id, {
      path: path?.endsWith("/" + id) ? path : "/i/status/" + id,
      text,
      anchors,
    });
    return node;
  });
}
export function xFeed(
  url: string,
  posts: {
    path?: string;
    images: string[];
    text: string;
    quote?: Quote;
    avatar?: string;
    date?: string;
  }[],
  quotes = new Map<string, Quote>(),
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
    const metadata = quotes.get(match[2]);
    const path = post.quote?.path ?? metadata?.path;
    const quote = metadata?.text ? metadata : post.quote;
    if (path || quote?.text) {
      const label = path?.startsWith("/i/status/")
        ? "X ↗"
        : path
          ? "@" + path.split("/")[1] + " ↗"
          : "";
      const anchors = path ? [{ label, url: "https://x.com" + path }] : [];
      body.push({
        text: [label, quote?.text].filter(Boolean).join("\n"),
        quote: true,
        anchors: [...anchors, ...(quote?.anchors ?? [])],
      });
    }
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
  private readonly queuedX: boolean[] = [];
  private shared?: import("playwright-core").BrowserContext;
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
  async read(url: string, kind = "xBrowser", refresh = true) {
    if (!Object.hasOwn(browserTypes, kind) || address(kind, url) !== url)
      throw Error("请检查主页地址和平台");
    if (
      this.loginOpen() ||
      (kind !== "instagramBrowser" && !existsSync(this.dir))
    )
      throw Error(browserIssues.login);
    const minimized = refresh && kind === "xBrowser";
    const ctx =
      this.shared ?? (await this.launch(refresh && !minimized, minimized));
    let cleanup: (() => void) | undefined;
    try {
      const page = ctx.pages()[0] || (await ctx.newPage());
      if (kind !== "xBrowser") {
        const avatars = new Map<string, import("playwright-core").Response>();
        if (kind === "weiboBrowser")
          page.on("response", (response) => {
            const u = new URL(response.url());
            if (isWeiboAvatar(u) && response.ok())
              avatars.set(u.href, response);
          });
        await page.goto(url, {
          waitUntil: "domcontentloaded",
          timeout: 20000,
        });
        const feed = await readSocial(page, kind, url);
        if (kind === "weiboBrowser") {
          const icon = URL.parse(feed.icon ?? "");
          let response = icon ? avatars.get(icon.href) : undefined;
          if (!response && icon && isWeiboAvatar(icon))
            response = await page
              .waitForResponse((r) => r.url() === icon.href && r.ok(), {
                timeout: 2000,
              })
              .catch(() => undefined);
          feed.icon = await weiboIcon(response);
        }
        return feed;
      }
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
      const quotes = new Map<string, Quote>();
      let status;
      const capture = (r: import("playwright-core").Response) => {
        if (
          /^https:\/\/(?:api\.)?x\.com\/(?:i\/api\/)?graphql\/[^/]+\/UserTweets/.test(
            r.url(),
          ) &&
          r.ok()
        )
          void r
            .text()
            .then((json) => timelineQuotes(json, quotes))
            .catch(() => {});
        if (r.request().isNavigationRequest() && r.frame() === page.mainFrame())
          status = r.status();
      };
      page.on("response", capture);
      cleanup = () => page.off("response", capture);
      if (minimized && !this.shared && this.queuedX[0]) {
        this.shared = ctx;
        ctx.once("close", () => {
          if (this.shared === ctx) this.shared = undefined;
        });
      }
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
      const posts = await collectPosts(page);
      return xFeed(url, posts, quotes);
    } finally {
      cleanup?.();
      if (ctx !== this.shared) await ctx.close();
    }
  }
}

export function isWeiboAvatar(url: URL) {
  return url.protocol === "https:" && /^tvax?\d+\.sinaimg\.cn$/.test(url.hostname);
}

export async function weiboIcon(response?: { body(): Promise<Buffer> }) {
  if (!response) return;
  const bytes = await response.body().catch((): null => null);
  if (!bytes || bytes.length > 256 * 1024) return;
  return imageData(bytes);
}
