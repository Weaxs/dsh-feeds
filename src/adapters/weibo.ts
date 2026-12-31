import type { ProfileAdapter } from "../social.ts";
import { imageData } from "../net.ts";
export const weiboLogin =
  '.woo-tab-item-main .woo-badge-box img[class*="avatar"]';
export function isWeiboAvatar(url: URL) {
  return (
    url.protocol === "https:" && /^tvax?\d+\.sinaimg\.cn$/.test(url.hostname)
  );
}

export async function weiboIcon(response?: { body(): Promise<Buffer> }) {
  if (!response) return;
  const bytes = await response.body().catch((): null => null);
  if (!bytes || bytes.length > 256 * 1024) return;
  return imageData(bytes);
}
export const weibo: ProfileAdapter = {
  selector: "article",
  expand: ':is([class*="wbtext"],[class*="wbpro-feed-content"]) span.expand',
  avatar:
    "[class*=avatar_] img.woo-avatar-img,[class*=ProfileHeader] img[class*=woo-avatar],[class*=ProfileHeader] [class*=avatar] img",
  extract: (nodes) => {
    return nodes.map((node) => {
      const link = node.querySelector<HTMLAnchorElement>(
        'a[href][title*=":"],a[href*="/detail/"],a[class*="head-info_time"],a[href][class*="_time_"]',
      );
      const text =
        node.querySelector<HTMLElement>('[class*="wbtext"]') ??
        node.querySelector<HTMLElement>('[class*="wbpro-feed-content"]');
      const control = text?.querySelector<HTMLElement>(
        "span.expand,span.collapse",
      );
      const raw = text?.innerText.trim() || "";
      const suffix = control?.textContent.trim();
      let date: number | string | undefined = link?.title;
      date ||=
        node.querySelector<HTMLTimeElement>("time[datetime]")?.dateTime ||
        node.querySelector<HTMLMetaElement>('[itemprop="datePublished"]')
          ?.content;
      const duration = node
        .querySelector(".duration,.time")
        ?.textContent?.trim();
      return {
        duration: /^(?:\d+:){1,2}\d\d$/.test(duration ?? "") ? duration : "",
        href: link?.href || "",
        text:
          suffix && raw.endsWith(suffix)
            ? raw.slice(0, -suffix.length).trimEnd()
            : raw,
        folded: control?.classList.contains("expand"),
        images: Array.from(
          node.querySelectorAll<HTMLImageElement>(
            '[class*="picture"] img,[class*="woo-picture"] img,[class*="media"] img',
          ),
          (img) => img.currentSrc || img.src,
        ),
        date,
      };
    });
  },
  normalize(u, url, p) {
    const { hostname: h, pathname: path } = u;
    if (
      !["www.weibo.com", "weibo.com"].includes(h) ||
      !new RegExp(
        "^/(" + url.split("/").pop() + "|detail)/[a-zA-Z0-9]+/?$",
      ).test(path)
    )
      return;
    return {
      folded: p.folded,
      photos: [
        ...new Set(
          p.images?.filter((src) =>
            /^https:\/\/[\w.-]+\.sinaimg\.cn\//.test(src),
          ),
        ),
      ],
    };
  },
  capture(page) {
    const avatars = new Map<string, import("playwright-core").Response>();
    page.on("response", (response) => {
      const u = new URL(response.url());
      if (isWeiboAvatar(u) && response.ok()) avatars.set(u.href, response);
    });
    return async (feed) => {
      const icon = URL.parse(feed.icon ?? "");
      let response = icon ? avatars.get(icon.href) : undefined;
      if (!response && icon && isWeiboAvatar(icon))
        response = await page
          .waitForResponse((r) => r.url() === icon.href && r.ok(), {
            timeout: 2000,
          })
          .catch(() => undefined);
      feed.icon = await weiboIcon(response);
    };
  },
};
