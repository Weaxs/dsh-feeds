import { browserIssues } from "./common.js";
import { hash } from "./feed.js";

export const cards = {
  instagramBrowser: 'main a[href*="/p/"],main a[href*="/reel/"]',
  zhihuBrowser: ".Profile-main .List-item,.ProfileMain .List-item",
  weiboBrowser: "article",
  xhsBrowser: "section.note-item",
};

export function visibleCards(nodes, kind) {
  const times = new Map();
  if (kind === "xhsBrowser") {
    const notes = window.__INITIAL_STATE__?.user?.notes;
    const pages = notes?.value ?? notes?._value ?? notes;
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
      const img = node.querySelector("img");
      image = img?.currentSrc || img?.src;
      return {
        href: node.href,
        text:
          img?.alt?.trim() ||
          node.getAttribute("aria-label") ||
          (image ? "Instagram" : ""),
        image,
        date: node.querySelector("time[datetime]")?.dateTime,
      };
    } else if (kind === "zhihuBrowser") {
      const card = node.querySelector(".ContentItem") || node;
      link =
        card.querySelector(
          '.ContentItem-title a[href*="/answer/"],a[href*="zhuanlan.zhihu.com/p/"]',
        ) ||
        card.querySelector(
          'meta[itemprop="url"][content*="/answer/"],meta[itemprop="url"][content*="zhuanlan.zhihu.com/p/"]',
        ) ||
        card.querySelector(
          'a[href*="/answer/"],a[href*="/pin/"],.ContentItem-title a[href]',
        );
      text =
        card.querySelector(
          ".RichContent-inner .RichText,.RichContent-inner .RichContent-summary,.PinItem-content",
        ) || card.querySelector(".RichContent-inner,.RichText");
      title = card.querySelector(".ContentItem-title");
      date =
        card.querySelector('meta[itemprop="datePublished"]')?.content ||
        card.querySelector('meta[itemprop="dateCreated"]')?.content;
    } else if (kind === "weiboBrowser") {
      link = node.querySelector(
        'a[href][title*=":"],a[href*="/detail/"],a[class*="head-info_time"]',
      );
      text = node.querySelector(
        '[class*="detail_wbtext"],[class*="wbpro-feed-content"],[class*="wbtext"]',
      );
      date = link?.title;
    } else {
      link = node.querySelector(
        'a.cover[href],a[href*="/explore/"],a[href*="/user/profile/"]',
      );
      title = node.querySelector(".title");
      image = node.querySelector("img")?.src;
      date = times.get(link?.pathname.split("/").filter(Boolean).pop());
    }
    date ||=
      node.querySelector("time[datetime]")?.dateTime ||
      node.querySelector('[itemprop="datePublished"]')?.content;
    const duration = node.querySelector(".duration,.time")?.textContent?.trim();
    return {
      duration: /^(?:\d+:){1,2}\d\d$/.test(duration) ? duration : "",
      href: link?.href || link?.content || "",
      text: text?.innerText?.trim() || "",
      author:
        kind === "zhihuBrowser"
          ? node
              .querySelector(".AuthorInfo-name")
              ?.innerText?.replace(/\u200b/g, "")
              .trim()
          : undefined,
      folded:
        kind === "zhihuBrowser" &&
        Array.from(node.querySelectorAll("button")).some((b) =>
          b.textContent.includes("阅读全文"),
        ),
      title: title?.innerText?.trim() || "",
      image,
      date,
    };
  });
}

export function socialFeed(kind, url, author, posts) {
  const items = new Map();
  for (const p of posts) {
    if (!p.href || !(p.text || p.title)) continue;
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
    const image = (kind === "instagramBrowser"
      ? /^https:\/\/[\w.-]+\.(?:cdninstagram\.com|fbcdn\.net)\//
      : /^https:\/\/[\w.-]+\.xhscdn\.com\//
    ).test(p.image)
      ? p.image
      : "";
    const zh = kind === "zhihuBrowser";
    const original = p.text || p.title;
    const content = zh
      ? original.replace(/\s*阅读全文[\s\u200b]*$/u, "")
      : original;
    const body = [{ text: content }];
    if (image) body.unshift({ image });
    const date =
      typeof p.date === "number"
        ? Number.isFinite(p.date) && p.date > 0 && p.date <= Date.now()
          ? p.date
          : 0
        : Date.parse(p.date) || 0;
    items.set(href, {
      id: hash(url, href),
      href,
      author: p.author || author,
      folded: zh && (p.folded || original !== content),
      date,
      social: true,
      duration: p.duration,
      title: p.title || p.text.slice(0, 60),
      excerpt: content.slice(0, 600),
      body,
      image,
    });
  }
  if (!items.size) throw Error(browserIssues.empty);
  return { title: author, items: [...items.values()] };
}

export async function readSocial(page, kind, url) {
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
    await buttons.evaluateAll((bs) => bs.forEach((b) => b.click()));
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
      }[kind],
    )
    .first()
    .getAttribute("src", { timeout: 800 })
    .catch(() => "");
  if (avatar?.startsWith("https://")) feed.icon = avatar;
  return feed;
}
