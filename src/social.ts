import type { Block, ParsedFeed } from "./types.ts";
type SocialCard = {
  href: string;
  title?: string;
  text?: string;
  author?: string;
  folded?: boolean;
  date?: number | string;
  duration?: string;
  image?: string;
  images?: string[];
};
import { browserIssues, checkBrowserStatus } from "./common.ts";
import { hash } from "./feed.ts";
import type { Page, Locator } from "playwright-core";

// Call only on site-specific text controls, never on arbitrary "more" links.
export async function expandText(controls: Locator) {
  const buttons = controls.filter({
    hasText:
      /^\s*(?:展开(?:全文)?|全文|阅读全文|显示更多|顯示更多|Show more|more)[.…。\s]*$/i,
  });
  const clicked = await buttons.evaluateAll((nodes) => {
    let count = 0;
    for (const node of nodes) {
      if (!(node instanceof HTMLElement) || node.dataset.feedsExpanding)
        continue;
      node.dataset.feedsExpanding = "1";
      node.click();
      count++;
    }
    return count;
  });
  if (clicked)
    await buttons
      .first()
      .waitFor({ state: "hidden", timeout: 2500 })
      .catch(() => {});
  return clicked;
}

// Both timeline readers take overlapping snapshots. A recycled card can be
// folded again after we already captured the full post.
export function postTextState(
  previous: { summaryOnly?: boolean } | undefined,
  folded = false,
) {
  if (folded && previous?.summaryOnly === false) return;
  return { folded, summaryOnly: folded };
}

export interface ProfileAdapter {
  selector: string;
  avatar: string;
  extract: (nodes: Element[]) => SocialCard[];
  normalize: (
    post: URL,
    profile: string,
    card: SocialCard,
  ) =>
    | {
        content?: string;
        folded?: boolean;
        photos?: string[];
        image?: string;
        video?: boolean;
      }
    | undefined;
  matches?: (current: URL, url: URL) => boolean;
  author?: (url: URL) => string;
  expand?: string;
  capture?: (page: Page) => (feed: ParsedFeed) => Promise<void>;
}
export function socialFeed(
  adapter: ProfileAdapter,
  url: string,
  author: string,
  posts: SocialCard[],
): ParsedFeed {
  const items = new Map();
  for (const p of posts) {
    if (!p.href || !(p.text || p.title || p.images?.length)) continue;
    let u;
    try {
      u = new URL(p.href, url);
    } catch {
      continue;
    }

    const normalized = adapter.normalize(u, url, p);
    if (!normalized) continue;
    const href = "https://" + u.hostname + u.pathname;
    const photos = normalized.photos ?? [];
    const image = photos[0] || normalized.image || "";
    const original = p.text || p.title || "";
    const content = normalized.content ?? original;
    if (!content && !image) continue;
    const body: Block[] = content ? [{ text: content }] : [];
    if (photos.length) body.push(...photos.map((image) => ({ image })));
    else if (image) body.unshift({ image });
    const date =
      typeof p.date === "number"
        ? Number.isFinite(p.date) && p.date > 0 && p.date <= Date.now()
          ? p.date
          : 0
        : Date.parse(p.date ?? "") || 0;
    const state = postTextState(items.get(href), normalized.folded);
    if (!state) continue;
    items.set(href, {
      id: hash(url, href),
      href,
      author: p.author || author,
      ...state,
      date,
      social: true,
      duration: p.duration,
      video: !!normalized.video || !!p.duration,
      title: p.title || original.slice(0, 60),
      excerpt: content.slice(0, 600),
      body,
      image,
    });
  }
  if (!items.size) throw Error(browserIssues.empty);
  return { title: author, items: [...items.values()] };
}

export async function readProfile(
  page: Page,
  url: string,
  adapter: ProfileAdapter,
) {
  const finish = adapter.capture?.(page);
  const response = await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: 20000,
  });
  checkBrowserStatus(response?.status());
  if (new URL(page.url()).pathname.startsWith("/accounts/login"))
    throw Error(browserIssues.login);
  const selector = adapter.selector;
  await page
    .locator(selector)
    .first()
    .waitFor({ timeout: 10000 })
    .catch(() => {});
  if (await page.getByText(/当前网络存在风险|安全限制|请完成安全验证/).count())
    throw Error(browserIssues.blocked);
  if (
    /^\/(?:accounts\/login|login|signin|passport)(?:[./]|$)/.test(
      new URL(page.url()).pathname,
    )
  )
    throw Error(browserIssues.login);
  if (
    new URL(page.url()).origin !== new URL(url).origin ||
    !(
      adapter.matches?.(new URL(page.url()), new URL(url)) ??
      page.url().startsWith(url)
    ) ||
    !(await page.locator(selector).count())
  )
    throw Error(browserIssues.empty);
  const author =
    adapter.author?.(new URL(url)) ??
    (await page.title())
      .replace(/^\(\d+[^)]*\)\s*/, "")
      .split(/ - | 的个人主页/)[0]
      .replace(/^@/, "")
      .trim();
  const rows = [];
  const cards = page.locator(selector);
  for (let i = 0; i < 3; i++) {
    rows.push(...(await cards.evaluateAll(adapter.extract)));
    if (i < 2) {
      await page.mouse.wheel(0, 800);
      await page.waitForTimeout(650);
    }
  }

  // Expand after scrolling so a single long post cannot crowd out later cards.
  if (adapter.expand && (await expandText(cards.locator(adapter.expand))))
    rows.push(...(await cards.evaluateAll(adapter.extract)));
  const feed = socialFeed(adapter, url, author, rows);
  const avatar = await page
    .locator(adapter.avatar)
    .first()
    .getAttribute("src", { timeout: 800 })
    .catch(() => "");
  if (avatar?.startsWith("https://")) feed.icon = avatar;
  await finish?.(feed);
  return feed;
}
