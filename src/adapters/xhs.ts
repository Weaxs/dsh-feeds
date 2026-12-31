import type { ProfileAdapter } from "../social.ts";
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
export const xhsLogin =
  '.side-bar li.user a[href^="/user/profile/"] .reds-avatar';
export const xhs: ProfileAdapter = {
  selector: "section.note-item",
  avatar:
    ".avatar-wrapper img.user-image,.user-info .user-avatar img,.user-info img.user-avatar,.user-info img.avatar",
  extract: (nodes) => {
    const times = new Map<string, number>();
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
    return nodes.map((node) => {
      const link = node.querySelector<HTMLAnchorElement>(
        'a.cover[href],a[href*="/explore/"],a[href*="/user/profile/"]',
      );
      const title = node.querySelector<HTMLElement>(".title");
      const image = node.querySelector<HTMLImageElement>("img")?.src;
      let date: number | string | undefined = times.get(
        link?.pathname.split("/").filter(Boolean).pop() ?? "",
      );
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
        title: title?.innerText?.trim() || "",
        image,
        date,
      };
    });
  },
  normalize(u, _url, p) {
    const { hostname: h, pathname: path } = u;
    const note = path.match(
      /^\/(?:explore|user\/profile\/[a-f0-9]{24})\/([a-f0-9]{24})\/?$/,
    );
    if (h !== "www.xiaohongshu.com" || !note) return;
    u.pathname = "/explore/" + note[1];
    return {
      folded: true,
      image: /^https:\/\/[\w.-]+\.xhscdn\.com\//.test(p.image ?? "")
        ? p.image
        : "",
    };
  },
};
