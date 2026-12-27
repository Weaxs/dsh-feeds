import type { Feed, Article, Preferences, AuthorGroup } from "./types.ts";
import { browserTypes, browserIssues } from "./common.ts";
export function detect(input: string, manual = "auto") {
  let value =
    input.trim().match(/(?:https?|rsshub):\/\/[^\s<>"，。！）】]+/i)?.[0] ||
    input.trim();
  if (
    !["instagramBrowser", "instagram"].includes(manual) &&
    /^[\w-]+(?:\.[\w-]+)+(?:\/|$)/i.test(value)
  )
    value = "https://" + value;
  let u;
  try {
    u = new URL(value);
  } catch {}
  const h = u?.hostname.replace(/^(www|m|mobile)\./, "") ?? "",
    p = u?.pathname || "";
  let kind = manual;
  if (
    ["auto", "xBrowser", "x"].includes(kind) &&
    ["twitter.com", "x.com"].includes(h) &&
    !u?.username &&
    !u?.password &&
    !u?.port
  ) {
    const profile = p.match(
      /^\/(\w+)(?:\/status\/\d+(?:\/(?:photo|video)\/\d+)?|\/media|\/with_replies)?\/?$/,
    );
    if (profile) {
      value = "@" + profile[1];
      if (kind === "auto") kind = "xBrowser";
    }
  }
  if (
    kind === "auto" &&
    u?.hostname === "qieman.com" &&
    p === "/content/user-space"
  )
    kind = "qiemanBrowser";
  if (kind === "auto" && h === "instagram.com") kind = "instagramBrowser";
  if (kind === "auto") {
    kind = value.startsWith("rsshub://")
      ? "hub"
      : /^@[\w]+$/.test(value) ||
          (["x.com", "twitter.com"].includes(h) && /^\/\w+\/?$/.test(p))
        ? "xBrowser"
        : ["xhslink.com", "xiaohongshu.com"].includes(h) ||
            /^[0-9a-f]{24}$/.test(value)
          ? "xhsBrowser"
          : h === "zhihu.com" && p.startsWith("/people/")
            ? "zhihuBrowser"
            : h === "weibo.com"
              ? "weiboBrowser"
              : h === "okjike.com" || h === "okjk.co"
                ? "jike"
                : "rss";
  }
  if (kind === "weiboBrowser" && h === "weibo.com")
    value = p.match(/^\/(?:u\/)?(\d+)(?:\/[\w]+)?\/?$/)?.[1] || value;
  if (kind === "zhihuBrowser" && h === "zhihu.com" && p.startsWith("/people/"))
    value = p.split("/")[2];
  if (
    kind === "xhsBrowser" &&
    h === "xiaohongshu.com" &&
    p.startsWith("/user/profile/")
  )
    value = p.split("/")[3];
  return {
    kind,
    value,
    short:
      (kind === "xhsBrowser" && h === "xhslink.com") ||
      (kind === "jike" && h === "okjk.co"),
    group:
      {
        instagramBrowser: "Instagram",
        instagram: "Instagram",
        xBrowser: "X",
        x: "X",
        qiemanBrowser: "且慢",
        xhsBrowser: "小红书",
        weiboBrowser: "微博",
        zhihuBrowser: "知乎",
        zhihu: "知乎",
        answers: "知乎",
        posts: "知乎",
        jike: "即刻",
        rss: "博客",
      }[kind] || "",
  };
}
export function nextRefresh(f: Pick<Feed, "kind" | "updated"> & Partial<Feed>) {
  const browser = Object.hasOwn(browserTypes, f.kind);
  if (
    browser &&
    [
      browserIssues.login,
      browserIssues.permission,
      browserIssues.blocked,
    ].includes(f.error ?? "")
  )
    return Infinity;
  const limited = [
    browserIssues.limited,
    browserIssues.empty,
    browserIssues.noPosts,
  ].includes(f.error ?? "");
  const exponent = f.error ? (f.failures || 1) - (limited ? 0 : 1) : 0;
  const minutes = browser ? 60 * 2 ** Math.min(3, exponent) : 30;
  return Math.max(f.updated, f.attempt || 0) + minutes * 60000;
}
export function due(
  f: Pick<Feed, "kind" | "updated"> & Partial<Feed>,
  now = Date.now(),
) {
  return now >= nextRefresh(f);
}
export function automatic(
  prefs: Partial<Preferences>,
  feed: Pick<Feed, "mode">,
  area: "body" | "list",
) {
  if (!prefs.auto) return false;
  const mode = feed?.mode || "inherit";
  return mode === "inherit"
    ? prefs[area] !== false
    : mode === "both" || area === mode;
}
export function sortKey(p: Pick<Article, "date" | "discovered">) {
  return p.date || p.discovered || 0;
}
export function duplicateKey(p: { href?: string; id: string | number }) {
  try {
    const u = new URL(p.href ?? "");
    for (const k of [...u.searchParams.keys()])
      if (/^(utm_|fbclid|gclid)/i.test(k)) u.searchParams.delete(k);
    return u.href;
  } catch {
    return p.id;
  }
}
export function filterPosts<
  T extends {
    id: string | number;
    href?: string;
    title: string;
    social?: boolean;
    excerpt?: string;
    bodyHash?: string;
    minutes?: number;
  },
>(posts: T[], dedupe: boolean): (T & { related?: T[] })[] {
  if (!dedupe) return posts;
  const found = new Map(),
    result = [];
  for (const p of posts) {
    const key = duplicateKey(p),
      title = (p.social ? (p.excerpt ?? "") : p.title)
        .toLowerCase()
        .replace(/[\p{P}\s]/gu, "");
    const similar = title.length >= 18 ? title : null;
    const body =
      p.bodyHash && p.minutes && p.minutes > 0 ? "body:" + p.bodyHash : null;
    let first =
      found.get(key) ||
      (similar && found.get(similar)) ||
      (body && found.get(body));
    if (first) {
      first.related.push(p);
      continue;
    }
    first = { ...p, related: [] };
    found.set(key, first);
    if (similar) found.set(similar, first);
    if (body) found.set(body, first);
    result.push(first);
  }
  return result;
}

export function days(now: number | Date) {
  const d = new Date(now);
  const today = d.setHours(0, 0, 0, 0);
  return { today, yesterday: d.setDate(d.getDate() - 1) };
}
export function authorIndex<T extends { id: string }>(
  feeds: T[],
  authors: { name: string; ids: string[] }[],
) {
  const available = new Set(feeds.map((f) => f.id)),
    owner = new Map<string, AuthorGroup>();
  for (const author of authors) {
    const ids = [
      ...new Set(
        author.ids.filter((id) => available.has(id) && !owner.has(id)),
      ),
    ];
    if (ids.length > 1) for (const id of ids) owner.set(id, { ...author, ids });
  }
  const primary = (id: string) => owner.get(id)?.ids[0] ?? id;
  return { owner, primary, shown: feeds.filter((f) => primary(f.id) === f.id) };
}

export type Layout = "standard" | "compact" | "photos";
export function listLayout(
  f: Pick<Feed, "kind" | "id"> | undefined,
  layouts: Record<string, Layout>,
  compact: boolean,
): Layout {
  if (f && layouts[f.id]) return layouts[f.id];
  if (f && ["xhsBrowser", "instagramBrowser", "instagram"].includes(f.kind))
    return "photos";
  return compact ? "compact" : "standard";
}
export function health(f: Feed, now = Date.now()) {
  if (f.error === browserIssues.login) return "login";
  if (f.error) return "failed";
  if (f.updated && now - f.updated > 7 * 86400000) return "stale";
  return "";
}

export function foldTimeline(
  items: Article[],
  groups: string[][],
  author: ((id: string) => string) | undefined,
  today: number,
  expanded: string[],
  selected: string,
) {
  const peers = new Set(groups.flat());
  const folded = new Map<string, { count: number; similar: boolean }>();
  const hidden = new Set<string>();
  if (!author && !groups.length) return { list: items, folded };
  function fold(ids: string[], similar: boolean) {
    if (ids.length < 2 || ids.slice(1).includes(selected)) return;
    folded.set(ids[0], { count: ids.length - 1, similar });
    if (!expanded.includes(ids[0]))
      for (const id of ids.slice(1)) hidden.add(id);
  }
  if (groups.length) {
    const order = new Map(items.map((p, i) => [p.id, i]));
    for (const ids of groups)
      fold(
        ids
          .filter((id) => order.has(id))
          .sort((a, b) => order.get(a)! - order.get(b)!),
        true,
      );
  }
  if (author) {
    for (let i = 0; i < items.length;) {
      const first = items[i++];
      if (!first.social || peers.has(first.id)) continue;
      const ids = [first.id];
      while (i < items.length) {
        const p = items[i];
        if (
          !p.social ||
          peers.has(p.id) ||
          author(p.feed) !== author(first.feed) ||
          p.date >= today !== first.date >= today
        )
          break;
        ids.push(p.id);
        i++;
      }
      if (ids.length >= 3) fold(ids, false);
    }
  }
  return { list: items.filter((p) => !hidden.has(p.id)), folded };
}
