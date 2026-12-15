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
  prefs: { ...defaultPreferences, list: false, background: false },
});
window.marks = [];
window.requests = [];
const api: Partial<ReaderApi> = {
  models: async () => ({ options: [], current: null, failed: [] }),
  loginX: async ({ kind }) => {
    window.calls.push(kind);
    return true;
  },
  loginOpen: async () => false,
  preview: async ({ kind }) => {
    window.calls.push(kind ?? "");
    return {
      url: "https://x.com/sample",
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
    ...structuredClone(state),
    ruleScope: state.prefs.rules,
  }),
  article: async ({ id }) => ({
    ...state.posts.find((p) => p.id === id)!,
    body: demo
      ? [
          { text: "Photo story" },
          ...["one", "two", "three"].map((n) => ({
            image: "https://example.org/" + n,
          })),
        ]
      : [
          { text: "这是一段很长的中文内容。".repeat(4) },
          { text: "First English paragraph" },
          ...Array.from({ length: 35 }, (_, i) => ({ text: "Paragraph " + i })),
        ],
  }),
  mark: async (req) => {
    window.marks.push(req);
    if (req.key === "seen")
      for (const post of state.posts)
        if (req.ids.includes(post.id)) post.seen = Number(req.value);
    return true;
  },
  translatePost: async (req) => {
    window.requests.push({ part: req.part!, offsets: req.offsets! });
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
