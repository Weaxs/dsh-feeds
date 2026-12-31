import { detect as detectLanguage } from "tinyld/light";
import type { Preferences, Feed } from "./types.ts";
export const defaultPreferences: Preferences = {
  target: "zh-CN",
  auto: true,
  list: true,
  body: true,
  background: true,
  backgroundX: true,
  cache: true,
  skip: true,
  rules: "",
  dedupe: false,
  model: null,
  hub: "https://rsshub.app/",
};
export const targets: Record<string, string> = {
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
  en: "English",
  ja: "日本語",
  ko: "한국어",
  fr: "Français",
  de: "Deutsch",
  es: "Español",
};
export const kinds: Record<string, string> = {
  rss: "RSS / Atom",
  hub: "RSSHub 路由",
  x: "X · 用户动态",
  instagramBrowser: "Instagram · 浏览器动态",
  instagram: "Instagram · RSSHub",
  jike: "即刻 · 用户动态",
  zhihu: "知乎 · 用户动态",
  answers: "知乎 · 回答",
  posts: "知乎 · 文章",
  zhihuBrowser: "知乎 · 浏览器动态",
  weiboBrowser: "微博 · 用户动态",
  qiemanBrowser: "且慢 · 用户动态",
  xhsBrowser: "小红书 · 用户笔记",
};
export const examples: Record<string, string> = {
  rss: "https://example.org/feed.xml",
  hub: "/github/trending/daily/any",
  x: "@用户名 或 x.com 个人主页",
  instagramBrowser: "Instagram 用户名或个人主页",
  instagram: "Instagram 用户名或个人主页",
  jike: "用户 ID 或即刻个人主页",
  zhihu: "用户 ID 或知乎个人主页",
  answers: "用户 ID 或知乎个人主页",
  posts: "用户 ID 或知乎个人主页",
  zhihuBrowser: "用户 ID 或知乎个人主页",
  weiboBrowser: "数字 UID 或微博个人主页",
  qiemanBrowser: "且慢个人主页或用户 ID",
  xhsBrowser: "主页 ID 或小红书完整主页地址",
};
export function webUrl(s: string, base?: string, keepFragment = false) {
  try {
    let u = new URL(s, base);
    if (/^https?:$/.test(u.protocol) && !u.username && !u.password) {
      if (!keepFragment) u.hash = "";
      return u.href;
    }
  } catch {}
  return "";
}
export function xProfile(value: string) {
  const s = value.trim();
  if (
    !/^(?:(?:https?:\/\/)?(?:www\.|m\.)?(?:twitter|x)\.com\/)?@?([a-z0-9_]{1,15})\/?(?:[?#].*)?$/i.test(
      s,
    )
  )
    throw Error("请输入有效的用户 ID");
  const handle = s
    .split(/[?#]/)[0]
    .replace(/\/$/, "")
    .split("/")
    .pop()!
    .replace(/^@/, "")
    .toLowerCase();
  if (
    [
      "i",
      "home",
      "search",
      "settings",
      "login",
      "messages",
      "notifications",
      "explore",
      "compose",
      "logout",
    ].includes(handle)
  )
    throw Error("请输入有效的用户 ID");
  return "https://x.com/" + handle;
}
export function manualLoginByDefault(kind: string) {
  return kind === "instagramBrowser";
}
export const browserIssues = {
  login: "请在专用 Chrome 中完成登录并关闭窗口，再重试。",
  permission: "且慢动态受限，请登录有查看权限的账号。",
  blocked: "当前访问被拒绝，请在专用 Chrome 中检查。",
  limited: "该平台限制了当前访问，请在浏览器中检查。",
  empty: "未读到主页动态，请确认登录状态和访问权限。",
  noPosts: "未读到该账号的原创动态，请检查用户名、访问权限或切换至 RSSHub。",
};
export function checkBrowserStatus(status?: number) {
  if (status === 401) throw Error(browserIssues.login);
  if (status === 403) throw Error(browserIssues.blocked);
  if (status === 429) throw Error(browserIssues.limited);
}
const browserFormats = {
  instagramBrowser: "instagram-browser",
  xBrowser: "x-browser",
  zhihuBrowser: "zhihu-browser",
  weiboBrowser: "weibo-browser",
  qiemanBrowser: "qieman-browser",
  xhsBrowser: "xhs-browser",
};
export type BrowserKind = keyof typeof browserFormats;
// Older photo cards predate the folded flag.
export function needsPostDetail(kind: string, folded?: boolean) {
  return !!folded || kind === "instagramBrowser" || kind === "xhsBrowser";
}
export const browserTypes: Record<string, string> = browserFormats;
const profiles: Record<string, [string, RegExp]> = {
  zhihuBrowser: ["https://www.zhihu.com/people/", /^[a-zA-Z0-9_-]+$/],
  weiboBrowser: ["https://weibo.com/u/", /^\d+$/],
  xhsBrowser: ["https://www.xiaohongshu.com/user/profile/", /^[a-f0-9]{24}$/],
};
function instagramHandle(value: string) {
  let handle = value.trim().toLowerCase();
  if (/^(?:https?:\/\/|(?:www\.|m\.)?instagram\.com\/)/.test(handle)) {
    const u = new URL(handle.startsWith("http") ? handle : "https://" + handle);
    if (
      !/^(?:www\.|m\.)?instagram\.com$/.test(u.hostname) ||
      u.port ||
      u.username ||
      u.password
    )
      throw Error("请检查主页地址和平台");
    handle = u.pathname.replace(/^\//, "").replace(/\/$/, "");
  } else handle = handle.replace(/^@/, "");
  if (
    !/^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9._]{1,30}$/.test(handle) ||
    /^(p|reel|reels|tv|stories|explore|accounts|direct|about|share|tags|web|developer|legal|privacy)$/.test(
      handle,
    )
  )
    throw Error("请输入 Instagram 个人主页或用户名");
  return handle;
}
export function address(kind: string, value: string, base?: string): string {
  if (kind === "qiemanBrowser") {
    let id = value.trim();
    if (!/^\d+$/.test(id)) {
      const u = URL.parse(id);
      if (
        !u ||
        u.origin !== "https://qieman.com" ||
        u.username ||
        u.password ||
        u.pathname !== "/content/user-space" ||
        u.searchParams.getAll("spaceUserId").length !== 1
      )
        throw Error("请检查主页地址和平台");
      id = u.searchParams.get("spaceUserId")!;
    }
    if (!/^[1-9]\d{0,18}$/.test(id)) throw Error("请输入有效的用户 ID");
    return (
      "https://qieman.com/content/user-space?spaceUserId=" +
      id +
      "&tabKey=content"
    );
  }
  if (kind === "instagramBrowser")
    return "https://www.instagram.com/" + instagramHandle(value) + "/";
  if (kind === "instagram")
    return address("hub", "instagram/user/" + instagramHandle(value), base);
  if (Object.hasOwn(profiles, kind)) {
    const [prefix, pattern] = profiles[kind];
    let id = value.trim();
    if (id.startsWith(prefix))
      id = id.slice(prefix.length).split(/[?#]/)[0].replace(/\/$/, "");
    if (!pattern.test(id)) throw Error("请检查主页地址和平台");
    return prefix + id;
  }
  if (kind === "xBrowser") return xProfile(value);
  let s = value.trim();
  if (s.startsWith("rsshub://")) {
    kind = "hub";
    s = s.slice(9);
  }
  if (kind === "rss") {
    let url = webUrl(s);
    if (!url) throw Error("请填写有效的 HTTP(S) 订阅地址");
    return url;
  }
  let root = webUrl(base ?? "");
  if (!root || new URL(root).search) throw Error("请填写 RSSHub 实例根地址");
  const paths: Record<string, string> = {
    x: "twitter/user",
    jike: "jike/user",
    zhihu: "zhihu/people/activities",
    answers: "zhihu/people/answers",
    posts: "zhihu/posts/people",
  };
  if (kind !== "hub") {
    if (!Object.hasOwn(paths, kind)) throw Error("未知平台");
    if (
      /^(https?:\/\/|(?:www\.|m\.)?(?:x\.com|twitter\.com|okjike\.com|zhihu\.com)\/)/i.test(
        s,
      )
    ) {
      let u = new URL(s.startsWith("http") ? s : "https://" + s);
      let [a, b] = u.pathname.split("/").filter(Boolean),
        host = u.hostname.replace(/^(www|m)\./, "");
      if (kind === "x" && ["x.com", "twitter.com"].includes(host)) s = a;
      else if (kind === "jike" && host === "okjike.com" && /^users?$/i.test(a))
        s = b;
      else if (
        paths[kind].startsWith("zhihu") &&
        host === "zhihu.com" &&
        a === "people"
      )
        s = b;
      else throw Error("请检查主页地址和平台");
    }
    s = (s || "").replace(/^@/, "");
    if (!/^[\w-]+$/.test(s)) throw Error("请输入有效的用户 ID");
    s = paths[kind] + "/" + s;
  }
  s = s.replace(/^\/+/, "");
  if (
    !s ||
    s.includes("://") ||
    s.includes("\\") ||
    s.split("/").includes("..")
  )
    throw Error("请填写 RSSHub 路由");
  let url = new URL(root.replace(/\/+$/, "") + "/" + s);
  if (url.origin !== new URL(root).origin) throw Error("无效路由");
  return url.href;
}
export function needs(text: string, lang: string) {
  const str = text.replace(/https?:\/\/\S+/g, "");
  const letters = str.match(/\p{L}/gu)?.length || 0;
  if (!letters) return false;
  if (lang === "en" && /^[\x00-\x7F\s’‘“”–—…]+$/.test(str)) {
    // The light detector often abstains on greetings. Translate other uncertain text.
    if (
      /^\s*(?:hello|hi|hey|yes|no|thanks|thank you|goodbye|okay|ok)[!.?\s]*$/i.test(
        str,
      )
    )
      return false;
    return detectLanguage(str) !== "en";
  }
  if (lang.startsWith("zh"))
    return (
      /[ぁ-ヿ가-힣]/.test(str) ||
      (str.match(/\p{Script=Han}/gu)?.length || 0) * 5 < letters
    );
  if (
    (lang === "ja" && /[ぁ-ヿ]/.test(str)) ||
    (lang === "ko" && /[가-힣]/.test(str))
  )
    return false;
  return true;
}
export function weiboPhoto(url: string) {
  return (
    /^https:\/\/[a-z0-9.-]+\.sinaimg\.cn\//i.test(url) && webUrl(url) === url
  );
}
export const updateInterval = 60 * 60 * 1000;
export const methods = [
  "availableUpdate",
  "findAuthors",
  "similar",
  "weiboImage",
  "previewHub",
  "snapshot",
  "classify",
  "loginX",
  "loginOpen",
  "preview",
  "addFeed",
  "refresh",
  "updateFeed",
  "renameGroup",
  "removeFeed",
  "restoreFeed",
  "mark",
  "syncLater",
  "article",
  "fullText",
  "searchBody",
  "models",
  "saveOptions",
  "translatePost",
  "importFeeds",
  "exportFeeds",
] as const;
export const noRequest = new Set<(typeof methods)[number]>([
  "availableUpdate",
  "models",
  "exportFeeds",
]);

export function hubRoute(feed: Feed, base: string) {
  if (feed.kind === "rss" || Object.hasOwn(browserTypes, feed.kind)) return "";
  if (feed.route) return feed.route;
  const u = new URL(feed.url);
  const root = base.replace(/\/+$/, "") + "/";
  return feed.url.startsWith(root)
    ? feed.url.slice(root.length)
    : u.pathname.slice(1) + u.search;
}
