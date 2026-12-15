import { defaultPreferences } from "../../src/common.ts";
import type { ReaderApi } from "../../src/types.ts";

import { createRoot } from "react-dom/client";
import { Reader } from "../../src/reader.tsx";
import css from "../../src/style.css";
const root = document.querySelector("#app")!.attachShadow({ mode: "open" });
const feed = {
  id: "abc",
  name: "Example",
  kind: "rss",
  url: "http://example.org",
  group: "Blog",
  updated: 0,
  attempt: 0,
  error: "",
};
const article = {
  id: "a",
  feed: "abc",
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
  feeds: [feed],
  prefs: { ...defaultPreferences, list: false, background: false },
});
window.marks = [];
window.requests = [];
const api: Partial<ReaderApi> = {
  snapshot: async () => structuredClone(state),
  article: async ({ id }) => ({
    ...state.posts.find((p) => p.id === id)!,
    body: [
      { text: "这是一段很长的中文内容。".repeat(4) },
      { text: "First English paragraph" },
      ...Array.from({ length: 35 }, (_, i) => ({ text: "Paragraph " + i })),
    ],
  }),
  mark: async (req) => {
    window.marks.push(req);
    return true;
  },
  translatePost: async (req) => {
    window.requests.push({ part: req.part!, offsets: req.offsets! });
    return Array(32).fill("翻译");
  },
};
createRoot(root).render(
  <>
    <style>{css}</style>
    <Reader api={api as ReaderApi} />
  </>,
);
