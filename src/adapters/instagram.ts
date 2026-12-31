import type { ProfileAdapter } from "../social.ts";
export const instagramLogin = 'a[href="/direct/inbox/"]';
export const instagram: ProfileAdapter = {
  selector: 'main a[href*="/p/"],main a[href*="/reel/"]',
  avatar: "main header img",
  extract: (nodes) => {
    return nodes.map((node) => {
      const img = node.querySelector<HTMLImageElement>("img");
      const image = img?.currentSrc || img?.src;
      return {
        href: (node as HTMLAnchorElement).href,
        text:
          img?.alt?.trim() ||
          node.getAttribute("aria-label") ||
          (image ? "Instagram" : ""),
        image,
        date: node.querySelector<HTMLTimeElement>("time[datetime]")?.dateTime,
      };
    });
  },
  normalize(u, url, p) {
    const { hostname: h, pathname: path } = u;
    const post = path.match(/^\/(?:([\w.]+)\/)?(p|reel)\/([\w-]+)\/?$/);
    if (
      !post ||
      !["www.instagram.com", "instagram.com"].includes(h) ||
      (post[1] && post[1].toLowerCase() !== new URL(url).pathname.split("/")[1])
    )
      return;
    u.pathname = "/" + post[2] + "/" + post[3] + "/";
    return {
      folded: true,
      video: u.pathname.startsWith("/reel/"),
      image: /^https:\/\/[\w.-]+\.(?:cdninstagram\.com|fbcdn\.net)\//.test(
        p.image ?? "",
      )
        ? p.image
        : "",
    };
  },
  matches: (current, url) =>
    current.pathname.toLowerCase().replace(/\/$/, "") ===
    url.pathname.slice(0, -1),
  author: (url) => "@" + url.pathname.split("/")[1],
};

// Reel pages also include recommendations. Only accept the requested shortcode.
export function captionForPost(code: string) {
  for (const script of document.querySelectorAll(
    'script[type="application/json"]',
  )) {
    if (!script.textContent.includes(code)) continue;
    let text = "";
    try {
      JSON.parse(script.textContent, (_, node) => {
        if (node?.code === code && typeof node.caption?.text === "string")
          text = node.caption.text.trim();
        return node;
      });
    } catch {
      continue;
    }
    if (text) return text;
  }
  for (const article of document.querySelectorAll("main article")) {
    const link = article.querySelector<HTMLAnchorElement>("a[href]:has(time)");
    if (
      link &&
      link.origin === location.origin &&
      link.pathname === location.pathname
    )
      return article.querySelector("h1")?.innerText.trim();
  }
}
