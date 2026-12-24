import type { Page, Response } from "playwright-core";
import type { Block } from "../types.ts";
import { hash } from "../feed.ts";
import { browserIssues, webUrl } from "../common.ts";
export const xLogin =
  'nav a[href="/notifications"], [data-testid="SideNav_AccountSwitcher_Button"]';
export class XNavigationDenied extends Error {
  constructor() {
    super(browserIssues.limited);
  }
}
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

export async function readX(page: Page, url: string) {
  const quotes = new Map<string, Quote>();
  let status: number | undefined;
  const capture = (r: Response) => {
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

  try {
    const response = await page
      .goto(url, { waitUntil: "domcontentloaded", timeout: 20000 })
      .catch(() => null);
    if (status === 403) throw new XNavigationDenied();
    if (status === 401 || status === 429) throw Error(browserIssues.limited);
    if (!response) throw Error("无法打开 X，请检查网络连接。");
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
    page.off("response", capture);
  }
}
