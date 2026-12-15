import { parseDocument } from "htmlparser2";
import { webUrl } from "./common.js";
import { download } from "./net.js";
import { parseFeed } from "./feed.js";
function metadata(html, url) {
  const links = [],
    icons = [];
  function walk(nodes) {
    for (const n of nodes) {
      if (n.name === "link") {
        const { href, rel, type } = n.attribs;
        if (
          href &&
          /(?:^|\s)(icon|apple-touch-icon(?:-precomposed)?)(?:\s|$)/i.test(rel)
        ) {
          const icon = webUrl(href, url);
          const size = parseInt(n.attribs.sizes) || 0;
          if (icon.startsWith("https://"))
            icons.push({
              icon,
              rank:
                type === "image/svg+xml" || n.attribs.sizes === "any"
                  ? 512
                  : Math.min(size, 256),
            });
        }
        if (
          href &&
          /\balternate\b/i.test(rel) &&
          /application\/(rss|atom)\+xml/i.test(type)
        ) {
          const link = webUrl(href, url);
          if (link) links.push(link);
        }
      }
      if (n.children) walk(n.children);
    }
  }
  walk(parseDocument(html).children);
  return {
    feeds: [...new Set(links)],
    icon: icons.sort((a, b) => b.rank - a.rank)[0]?.icon,
  };
}
export function discover(html, url) {
  return metadata(html, url).feeds;
}
export async function siteIcon(data, get = download) {
  const home = data.site;
  if (!home?.startsWith("https://")) return data.icon;
  try {
    const { icon } = metadata(await get(home), home);
    if (icon) return icon;
  } catch {}
  return data.icon || new URL("/favicon.ico", home).href;
}
export async function findFeed(url, get = download) {
  const raw = await get(url);
  if (
    !/<(?:html|head|!doctype html)\b/i.test(raw.slice(0, 2000)) ||
    /<(?:feed|rss)\b/i.test(raw.slice(0, 500))
  ) {
    const data = parseFeed(raw, url);
    data.icon = await siteIcon(data, get);
    return { url, data };
  }
  const { feeds, icon } = metadata(raw, url);
  for (const candidate of feeds.slice(0, 4)) {
    try {
      const data = parseFeed(await get(candidate), candidate);
      data.icon = icon || data.icon || new URL("/favicon.ico", url).href;
      return { url: candidate, data };
    } catch {}
  }
  throw Error("未发现 RSS 或 Atom 链接，请填写订阅地址");
}
