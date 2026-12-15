import type { Block, ParsedFeed } from "./types.ts";
type SocialCard = {
  href: string;
  title?: string;
  text?: string;
  author?: string;
  folded?: boolean;
  date?: number | string;
  duration?: string;
  image?: string;
  images?: string[];
};
type NotePage = {
  noteCard?: { noteId: string; time: number; lastUpdateTime?: number };
}[][];
declare global {
  interface Window {
    __INITIAL_STATE__?: {
      user?: { notes?: NotePage | { value?: NotePage; _value?: NotePage } };
    };
  }
}
import { browserIssues } from "./common.ts";
import { hash } from "./feed.ts";

export const cards: Record<string, string> = {
  instagramBrowser: 'main a[href*="/p/"],main a[href*="/reel/"]',
  zhihuBrowser: ".Profile-main .List-item,.ProfileMain .List-item",
  weiboBrowser: "article",
  xhsBrowser: "section.note-item",
};

export function visibleCards(nodes: Element[], kind: string): SocialCard[] {
  const times = new Map();
  if (kind === "xhsBrowser") {
    const notes = window.__INITIAL_STATE__?.user?.notes;
    const pages = Array.isArray(notes)
      ? notes
      : (notes?.value ?? notes?._value);
    if (Array.isArray(pages))
      for (const entry of pages.flat()) {
        const card = entry?.noteCard;
        if (card?.noteId && card.time)
          times.set(card.noteId, Number(card.time));
      }
  }
  return nodes.map((node) => {
    let link, text, title, image, date;
    if (kind === "instagramBrowser") {
      link = node;
      const img = node.querySelector<HTMLImageElement>("img");
      image = img?.currentSrc || img?.src;
      return {
        href: (node as HTMLAnchorElement).href,
        text:
          img?.alt?.trim() ||
          node.getAttribute("aria-label") ||
          (image ? "Instagram" : ""),
        image,
        date: node.querySelector<HTMLTimeElement>("time[datetime]")?.dateTime,
      };
    } else if (kind === "zhihuBrowser") {
      const card = node.querySelector(".ContentItem") || node;
      link =
        card.querySelector<HTMLAnchorElement | HTMLMetaElement>(
          '.ContentItem-title a[href*="/answer/"],a[href*="zhuanlan.zhihu.com/p/"]',
        ) ||
        card.querySelector<HTMLAnchorElement | HTMLMetaElement>(
          'meta[itemprop="url"][content*="/answer/"],meta[itemprop="url"][content*="zhuanlan.zhihu.com/p/"]',
        ) ||
        card.querySelector<HTMLAnchorElement | HTMLMetaElement>(
          'a[href*="/answer/"],a[href*="/pin/"],.ContentItem-title a[href]',
        );
      text =
        card.querySelector<HTMLElement>(
          ".RichContent-inner .RichText,.RichContent-inner .RichContent-summary,.PinItem-content",
        ) || card.querySelector<HTMLElement>(".RichContent-inner,.RichText");
      title = card.querySelector<HTMLElement>(".ContentItem-title");
      date =
        card.querySelector<HTMLMetaElement>('meta[itemprop="datePublished"]')
          ?.content ||
        card.querySelector<HTMLMetaElement>('meta[itemprop="dateCreated"]')
          ?.content;
    } else if (kind === "weiboBrowser") {
      link = node.querySelector<HTMLAnchorElement>(
        'a[href][title*=":"],a[href*="/detail/"],a[class*="head-info_time"]',
      );
      text = node.querySelector<HTMLElement>(
        '[class*="detail_wbtext"],[class*="wbpro-feed-content"],[class*="wbtext"]',
      );
      date = link?.title;
    } else {
      link = node.querySelector<HTMLAnchorElement>(
        'a.cover[href],a[href*="/explore/"],a[href*="/user/profile/"]',
      );
      title = node.querySelector<HTMLElement>(".title");
      image = node.querySelector<HTMLImageElement>("img")?.src;
      date = times.get(link?.pathname.split("/").filter(Boolean).pop());
    }
    date ||=
      node.querySelector<HTMLTimeElement>("time[datetime]")?.dateTime ||
      node.querySelector<HTMLMetaElement>('[itemprop="datePublished"]')
        ?.content;
    const duration = node.querySelector(".duration,.time")?.textContent?.trim();
    return {
      duration: /^(?:\d+:){1,2}\d\d$/.test(duration ?? "") ? duration : "",
      href: link instanceof HTMLAnchorElement ? link.href : link?.content || "",
      text: text?.innerText?.trim() || "",
      author:
        kind === "zhihuBrowser"
          ? node
              .querySelector<HTMLElement>(".AuthorInfo-name")
              ?.innerText?.replace(/\u200b/g, "")
              .trim()
          : undefined,
      folded:
        kind === "zhihuBrowser" &&
        Array.from<HTMLButtonElement>(node.querySelectorAll("button")).some(
          (b) => b.textContent.includes("阅读全文"),
        ),
      title: title?.innerText?.trim() || "",
      image,
      images:
        kind === "weiboBrowser"
          ? Array.from(
              node.querySelectorAll<HTMLImageElement>(
                '[class*="picture"] img,[class*="woo-picture"] img,[class*="media"] img',
              ),
              (img) => img.currentSrc || img.src,
            )
          : undefined,
      date,
    };
  });
}

export function socialFeed(
  kind: string,
  url: string,
  author: string,
  posts: SocialCard[],
): ParsedFeed {
  const items = new Map();
  for (const p of posts) {
    if (!p.href || !(p.text || p.title || p.images?.length)) continue;
    let u;
    try {
      u = new URL(p.href, url);
    } catch {
      continue;
    }
    const { hostname: h, pathname: path } = u;
    if (kind === "weiboBrowser") {
      if (
        !["www.weibo.com", "weibo.com"].includes(h) ||
        !new RegExp(
          "^/(" + url.split("/").pop() + "|detail)/[a-zA-Z0-9]+/?$",
        ).test(path)
      )
        continue;
    } else if (kind === "zhihuBrowser") {
      if (!(
        (h === "www.zhihu.com" &&
          /^\/(question\/\d+|pin\/\d+|answer\/\d+)/.test(path)) ||
        (h === "zhuanlan.zhihu.com" && /^\/p\/\d+/.test(path))
      ))
        continue;
    } else if (kind === "instagramBrowser") {
      const post = path.match(/^\/(?:([\w.]+)\/)?(p|reel)\/([\w-]+)\/?$/);
      if (
        !post ||
        !["www.instagram.com", "instagram.com"].includes(h) ||
        (post[1] &&
          post[1].toLowerCase() !== new URL(url).pathname.split("/")[1])
      )
        continue;
      u.pathname = "/" + post[2] + "/" + post[3] + "/";
    } else if (kind === "xhsBrowser") {
      const note = path.match(
        /^\/(?:explore|user\/profile\/[a-f0-9]{24})\/([a-f0-9]{24})\/?$/,
      );
      if (h !== "www.xiaohongshu.com" || !note) continue;
      u.pathname = "/explore/" + note[1];
    } else continue;
    const href = "https://" + h + u.pathname;
    const photos =
      kind === "weiboBrowser"
        ? [
            ...new Set(
              p.images?.filter((src) =>
                /^https:\/\/[\w.-]+\.sinaimg\.cn\//.test(src),
              ),
            ),
          ]
        : [];
    const image =
      photos[0] ||
      ((kind === "instagramBrowser"
        ? /^https:\/\/[\w.-]+\.(?:cdninstagram\.com|fbcdn\.net)\//
        : /^https:\/\/[\w.-]+\.xhscdn\.com\//
      ).test(p.image ?? "")
        ? p.image
        : "");
    const zh = kind === "zhihuBrowser";
    const original = p.text || p.title || "";
    const content = zh
      ? original.replace(/\s*阅读全文[\s\u200b]*$/u, "")
      : original;
    if (!content && !image) continue;
    const body: Block[] = content ? [{ text: content }] : [];
    if (photos.length) body.push(...photos.map((image) => ({ image })));
    else if (image) body.unshift({ image });
    const date =
      typeof p.date === "number"
        ? Number.isFinite(p.date) && p.date > 0 && p.date <= Date.now()
          ? p.date
          : 0
        : Date.parse(p.date ?? "") || 0;
    items.set(href, {
      id: hash(url, href),
      href,
      author: p.author || author,
      folded: zh && (p.folded || original !== content),
      date,
      social: true,
      duration: p.duration,
      video:
        (kind === "instagramBrowser" && u.pathname.startsWith("/reel/")) ||
        !!p.duration,
      title: p.title || original.slice(0, 60),
      excerpt: content.slice(0, 600),
      body,
      image,
    });
  }
  if (!items.size) throw Error(browserIssues.empty);
  return { title: author, items: [...items.values()] };
}

export async function readSocial(
  page: import("playwright-core").Page,
  kind: string,
  url: string,
) {
  if (
    kind === "instagramBrowser" &&
    new URL(page.url()).pathname.startsWith("/accounts/login")
  )
    throw Error(browserIssues.login);
  const selector = cards[kind];
  await page
    .locator(selector)
    .first()
    .waitFor({ timeout: 10000 })
    .catch(() => {});
  if (await page.getByText(/当前网络存在风险|安全限制|请完成安全验证/).count())
    throw Error(browserIssues.limited);
  if (
    /^\/(?:accounts\/login|login|signin|passport)(?:[./]|$)/.test(
      new URL(page.url()).pathname,
    )
  )
    throw Error(browserIssues.login);
  if (
    new URL(page.url()).origin !== new URL(url).origin ||
    (kind === "instagramBrowser"
      ? new URL(page.url()).pathname.toLowerCase().replace(/\/$/, "") !==
        new URL(url).pathname.slice(0, -1)
      : !page.url().startsWith(url)) ||
    !(await page.locator(selector).count())
  )
    throw Error(browserIssues.empty);
  const author =
    kind === "instagramBrowser"
      ? "@" + new URL(url).pathname.split("/")[1]
      : (await page.title())
          .replace(/^\(\d+[^)]*\)\s*/, "")
          .split(/ - | 的个人主页/)[0]
          .replace(/^@/, "")
          .trim();
  const rows = [];
  for (let i = 0; i < 3; i++) {
    rows.push(
      ...(await page.locator(selector).evaluateAll(visibleCards, kind)),
    );
    if (i < 2) {
      await page.mouse.wheel(0, 800);
      await page.waitForTimeout(650);
    }
  }
  if (kind === "zhihuBrowser") {
    const cards = page.locator(selector);
    const buttons = cards
      .locator("button.ContentItem-more,button.RichContent-more")
      .filter({ hasText: "阅读全文" });
    await buttons.evaluateAll((bs) =>
      bs.forEach((b) => {
        if (b instanceof HTMLElement) b.click();
      }),
    );
    await buttons
      .first()
      .waitFor({ state: "hidden", timeout: 3500 })
      .catch(() => {});
    rows.push(...(await cards.evaluateAll(visibleCards, kind)));
  }
  const feed = socialFeed(kind, url, author, rows);
  const avatar = await page
    .locator(
      {
        instagramBrowser: "main header img",
        zhihuBrowser:
          ".ProfileHeader-avatar img,.ProfileHeader-main img.Avatar",
        xhsBrowser:
          ".avatar-wrapper img.user-image,.user-info .user-avatar img,.user-info img.user-avatar,.user-info img.avatar",
        weiboBrowser:
          "[class*=avatar_] img.woo-avatar-img,[class*=ProfileHeader] img[class*=woo-avatar],[class*=ProfileHeader] [class*=avatar] img",
      }[kind]!,
    )
    .first()
    .getAttribute("src", { timeout: 800 })
    .catch(() => "");
  if (avatar?.startsWith("https://")) feed.icon = avatar;
  return feed;
}
