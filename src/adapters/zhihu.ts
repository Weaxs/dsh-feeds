import type { ProfileAdapter } from "../social.ts";
export const zhihuLogin = ".AppHeader-profileEntry .AppHeader-profileAvatar";
export const zhihu: ProfileAdapter = {
  selector: ".Profile-main .List-item,.ProfileMain .List-item",
  avatar: ".ProfileHeader-avatar img,.ProfileHeader-main img.Avatar",
  extract: (nodes) => {
    return nodes.map((node) => {
      const card = node.querySelector(".ContentItem") || node;
      const link =
        card.querySelector<HTMLAnchorElement | HTMLMetaElement>(
          '.ContentItem-title a[href*="/answer/"],a[href*="zhuanlan.zhihu.com/p/"]',
        ) ||
        card.querySelector<HTMLAnchorElement | HTMLMetaElement>(
          'meta[itemprop="url"][content*="/answer/"],meta[itemprop="url"][content*="zhuanlan.zhihu.com/p/"]',
        ) ||
        card.querySelector<HTMLAnchorElement | HTMLMetaElement>(
          'a[href*="/answer/"],a[href*="/pin/"],.ContentItem-title a[href]',
        );
      const text =
        card.querySelector<HTMLElement>(
          ".RichContent-inner .RichText,.RichContent-inner .RichContent-summary,.PinItem-content",
        ) || card.querySelector<HTMLElement>(".RichContent-inner,.RichText");
      const title = card.querySelector<HTMLElement>(".ContentItem-title");
      let date: number | string | undefined =
        card.querySelector<HTMLMetaElement>('meta[itemprop="datePublished"]')
          ?.content ||
        card.querySelector<HTMLMetaElement>('meta[itemprop="dateCreated"]')
          ?.content;
      date ||=
        node.querySelector<HTMLTimeElement>("time[datetime]")?.dateTime ||
        node.querySelector<HTMLMetaElement>('[itemprop="datePublished"]')
          ?.content;
      const duration = node
        .querySelector(".duration,.time")
        ?.textContent?.trim();
      return {
        duration: /^(?:\d+:){1,2}\d\d$/.test(duration ?? "") ? duration : "",
        href:
          link instanceof HTMLAnchorElement ? link.href : link?.content || "",
        text: text?.innerText?.trim() || "",
        author: node
          .querySelector<HTMLElement>(".AuthorInfo-name")
          ?.innerText?.replace(/\u200b/g, "")
          .trim(),
        folded: Array.from<HTMLButtonElement>(
          node.querySelectorAll("button"),
        ).some((b) => b.textContent.includes("阅读全文")),
        title: title?.innerText?.trim() || "",
        date,
      };
    });
  },
  normalize(u, _url, p) {
    const { hostname: h, pathname: path } = u;
    if (!(
      (h === "www.zhihu.com" &&
        /^\/(question\/\d+|pin\/\d+|answer\/\d+)/.test(path)) ||
      (h === "zhuanlan.zhihu.com" && /^\/p\/\d+/.test(path))
    ))
      return;
    const original = p.text || p.title || "";
    const content = original.replace(/\s*阅读全文[\s\u200b]*$/u, "");
    return { content, folded: p.folded || original !== content };
  },
  async expand(cards) {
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
  },
};
