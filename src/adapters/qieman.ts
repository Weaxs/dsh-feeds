import type { Page } from "playwright-core";
import { browserIssues, webUrl } from "../common.ts";
import { blocks, hash } from "../feed.ts";
import type { Block, Item, ParsedFeed } from "../types.ts";

export const qiemanLogin = "header .ant-badge .ant-avatar";

function media(value: unknown) {
  if (typeof value !== "string") return;
  const url = webUrl(value);
  if (/^https:\/\/[\w.-]+\.qieman\.com\//.test(url)) return url;
}

export function qiemanFeed(url: string, rows: unknown): ParsedFeed {
  const user = new URL(url).searchParams.get("spaceUserId");
  const items = new Map<number, Item>();
  let denied = false,
    icon: string | undefined;
  if (!Array.isArray(rows)) throw Error(browserIssues.empty);
  for (const post of rows) {
    if (
      !post ||
      String(post.brokerUserId) !== user ||
      !Number.isSafeInteger(post.id) ||
      post.id <= 0
    )
      continue;
    if (post.canView !== true) {
      if (post.canViewReason === "POST_PERMISSION") denied = true;
      continue;
    }
    const href = "https://qieman.com/content/content-detail?postId=" + post.id;
    const body: Block[] = [];
    if (typeof post.richContent === "string" && post.richContent.trim()) {
      for (const block of blocks(post.richContent, href)) {
        if (block.text || media(block.image ?? block.video)) body.push(block);
      }
    } else if (Array.isArray(post.content?.contents)) {
      for (const part of post.content.contents) {
        if (typeof part?.detail !== "string") continue;
        if (part.contentType === 1 && part.detail.trim())
          body.push({ text: part.detail.trim() });
        if (part.contentType === 2 && media(part.detail))
          body.push({ image: part.detail });
      }
    }
    if (!body.length) continue;
    const text = body
      .map((b) => b.text)
      .filter(Boolean)
      .join("\n");
    const title = post.title || post.content?.title;
    const date = typeof post.createdAt === "string" ? post.createdAt : "";
    const author =
      (typeof post.userName === "string" && post.userName) || "且慢 " + user;
    icon ??= media(post.userAvatarUrl);
    items.set(post.id, {
      id: hash(url, href),
      href,
      author,
      body,
      title:
        (typeof title === "string" && title.trim()) ||
        text.slice(0, 60) ||
        author,
      date:
        Date.parse(
          /^\d{4}-\d\d-\d\dT[\d:.]+$/.test(date) ? date + "+08:00" : date,
        ) || 0,
      excerpt: text.slice(0, 600),
      image: body.find((b) => b.image)?.image,
      social: post.contentVersion !== 1,
    });
  }
  if (!items.size)
    throw Error(denied ? browserIssues.permission : browserIssues.empty);
  const entries = [...items.values()];
  return { title: entries[0].author!, icon, items: entries };
}

export async function readQieman(page: Page, url: string) {
  const profile = new URL(url);
  const user = profile.searchParams.get("spaceUserId");
  const [response] = await Promise.all([
    page
      .waitForResponse(
        (r) => {
          const u = new URL(r.url());
          return (
            u.origin === profile.origin &&
            u.pathname === "/pmdj/v2/community/space/userCenterPost/list" &&
            u.searchParams.get("spaceUserId") === user &&
            u.searchParams.get("pageNum") === "1" &&
            !u.searchParams.has("contentVersion")
          );
        },
        { timeout: 20000 },
      )
      .catch(() => null),
    page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 }),
  ]);
  const current = new URL(page.url());
  if (
    current.origin !== profile.origin ||
    current.pathname !== profile.pathname ||
    current.searchParams.get("spaceUserId") !== user ||
    response?.status() === 401
  )
    throw Error(browserIssues.login);
  if (response?.status() === 403 || response?.status() === 429)
    throw Error(browserIssues.limited);
  if (!response?.ok()) throw Error("且慢暂时无法加载动态，请稍后重试。");
  return qiemanFeed(url, await response.json());
}
