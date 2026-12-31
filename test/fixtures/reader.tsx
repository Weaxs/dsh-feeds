import { Language } from "../../src/i18n.ts";
import { browserIssues } from "../../src/common.ts";
import { defaultPreferences } from "../../src/common.ts";
import type { ReaderApi } from "../../src/types.ts";

import { createRoot } from "react-dom/client";
import { Reader } from "../../src/reader.tsx";
import css from "../../src/style.css";
const root = document.querySelector("#app")!.attachShadow({ mode: "open" });
const demo = location.search.includes("demo");
const feed = {
  id: "abc",
  name: "Example",
  kind: demo ? "xBrowser" : "rss",
  url: "http://example.org",
  group: "Blog",
  updated: 0,
  attempt: 0,
  error: demo ? browserIssues.login : "",
};
const article = {
  id: "a",
  feed: "abc",
  social: demo,
  image: demo ? "https://example.org/one" : undefined,
  href: location.search.includes("layout")
    ? "https://example.org/post"
    : undefined,
  title: "文章",
  excerpt: "这是一篇中文文章",
  date: Date.now(),
  bodyHash: "1",
  discovered: Date.now(),
  seen: 0,
  star: 0,
};
const state = (window.state = {
  revision: "1",
  posts: [article],
  feeds: demo ? [feed, { ...feed, id: "other", name: "Second" }] : [feed],
  prefs: {
    ...defaultPreferences,
    list: location.search.includes("listTranslation"),
    background: false,
  },
});
if (location.search.includes("listTranslation")) {
  state.prefs.body = location.search.includes("refusal");
  state.posts = ["first", "read", "unread"].map((id) => ({
    ...article,
    id,
    seen: Number(id !== "unread"),
    title: "An article about computing " + id,
    excerpt: "This is a sample article preview.",
  }));
}
if (location.search.includes("mixed")) {
  state.feeds.push({
    ...feed,
    id: "second",
    name: "@Example",
    kind: "xBrowser",
    error: browserIssues.login,
  });
  state.posts.push({
    ...article,
    id: "b",
    social: true,
    title: "",
    excerpt: "Short update",
  });
}
if (location.search.includes("empty")) {
  state.posts = [];
  state.feeds = [];
}
if (location.search.includes("fresh")) {
  Object.assign(state.prefs, { auto: false, askTranslation: true });
  state.posts = ["a", "b", "c", "d"].map((id) => ({
    ...article,
    id,
    social: id !== "a",
    excerpt: "Short post in English " + id,
  }));
}
if (location.search.includes("caption")) {
  feed.kind = "instagramBrowser";
  Object.assign(article, { social: true, folded: true });
}
const previewOnly = location.search.includes("preview");
if (previewOnly) article.seen = 1;
if (location.search.includes("complete"))
  Object.assign(article, { summaryOnly: false, seen: 1 });
if (location.search.includes("summary"))
  Object.assign(article, { summaryOnly: true, seen: 1 });
if (location.search.includes("timeline")) {
  state.posts = Array.from({ length: 800 }, (_, i) => ({
    ...article,
    id: "row" + i,
    title: "Story " + i,
    excerpt: "A sample article in English.",
  }));
  state.prefs.body = false;
  state.prefs.cache = false;
}
window.marks = [];
window.requests = [];
const api: Partial<ReaderApi> = {
  availableUpdate: async () =>
    location.search.includes("upgrade") ? "0.1.10" : null,
  openPlugin: () => {
    window.calls.push("openPlugin");
    return true;
  },
  similar: async ({ ids }) => {
    window.calls.push("similar");
    return [ids.slice(0, 2)];
  },
  findAuthors: async () => [
    {
      id: "Q1",
      label: "A Writer",
      description: "Example",
      links: [
        { kind: "rss", url: "https://example.org/blog" },
        { kind: "xBrowser", url: "https://x.com/sample" },
      ],
    },
  ],
  addFeed: async ({ url, name }) => {
    const id = "feed" + state.feeds.length;
    state.feeds.push({ ...feed, id, url, name });
    return id;
  },
  ask: (prompt) => window.calls.push(prompt),
  saveOptions: async (prefs) => {
    Object.assign(state.prefs, prefs);
    return true;
  },
  renameGroup: async ({ group, name }) => {
    state.feeds.forEach((f) => {
      if (f.group === group) f.group = name;
    });
    return true;
  },
  updateFeed: async ({ id, name }) => {
    state.feeds.find((f) => f.id === id)!.name = name;
    return true;
  },
  removeFeed: async ({ id }) => {
    state.feeds = state.feeds.filter((f) => f.id !== id);
    return Date.now() + 8000;
  },
  restoreFeed: async () => {
    state.feeds = [feed, { ...feed, id: "other", name: "Second" }];
    return true;
  },
  searchBody: async ({ query }) => {
    if (state.revision === "replaced") return [];
    if (query === "slow")
      await new Promise((resolve) => setTimeout(resolve, 450));
    return query === "paragraph" || query === "slow"
      ? [["a", "First English paragraph"]]
      : [];
  },
  fullText: async () => {
    if (location.search.includes("caption"))
      await new Promise((resolve) => setTimeout(resolve, 800));
    return {
      ...article,
      bodyHash: "full",
      body: [{ text: "Expanded article" }],
    };
  },
  models: async () => ({ options: [], current: null, failed: [] }),
  loginX: async ({ kind, manual }) => {
    if (kind === "instagramBrowser" && !manual)
      throw Error("无法打开登录页，请检查网络或取消自动关闭后重试。");
    if (kind === "instagramBrowser") window.calls.push("manual");
    window.calls.push(kind);
    return manual ? "" : "session";
  },
  loginOpen: async () => false,
  preview: async ({ kind, value }) => {
    window.calls.push(kind ?? "");
    if (kind === "xhsBrowser" && value.includes("xhslink.com"))
      throw Error(browserIssues.login);
    if (
      kind === "instagramBrowser" &&
      value.includes("login_test") &&
      !window.calls.includes("manual")
    )
      throw Error(browserIssues.login);
    return {
      url: value,
      count: 1,
      name: "@sample",
      titles: ["Post"],
    };
  },
  classify: async () => {
    if (state.revision === "edited") throw Error("offline");
    return { a: "hide" };
  },
  snapshot: async () => ({
    delta: false,
    sameFeeds: false,
    removed: [],
    ...structuredClone(state),
    ruleScope: state.prefs.rules,
  }),
  article: async ({ id }) => ({
    ...state.posts.find((p) => p.id === id)!,
    body: previewOnly
      ? [{ text: article.excerpt }]
      : demo
        ? [
            { text: "Photo story" },
            ...["one", "two", "three"].map((n) => ({
              image: "https://example.org/" + n,
            })),
          ]
        : [
            { text: "这是一段很长的中文内容。".repeat(4) },
            { text: "First English paragraph" },
            ...Array.from({ length: 35 }, (_, i) => ({
              text: "Paragraph " + i,
            })),
          ],
  }),
  syncLater: async ({ ids }) => {
    if (previewOnly) window.calls.push("protect:" + ids.join(","));
    return true;
  },
  mark: async (req) => {
    window.marks.push(req);
    for (const post of state.posts)
      if (req.ids.includes(post.id)) post[req.key] = Number(req.value);
    return true;
  },
  translatePost: async (req) => {
    if (!req.full) window.calls.push(req.id);
    window.requests.push({ part: req.part!, offsets: req.offsets! });
    if (
      location.search.includes("refusal") &&
      !req.part &&
      (!req.full || req.offsets?.includes(2))
    )
      return Array.from({ length: 32 }, (_, i) =>
        i === (req.full ? 2 : 1) ? { error: "模型拒绝处理这段内容" } : "翻译",
      );
    return Array(32).fill("翻译");
  },
};
window.calls = [];
Object.assign(api, {
  refresh: async ({ ids }: { ids: string[] }) => {
    window.calls.push(ids.join(","));
    state.feeds.forEach((f) => {
      f.error = "";
      f.updated = Date.now();
    });
    return [];
  },
});
createRoot(root).render(
  <>
    <style>{css}</style>
    <Language.Provider value={location.search.includes("en") ? "en" : "zh"}>
      <Reader api={api as ReaderApi} />
    </Language.Provider>
  </>,
);
