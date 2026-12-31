import type { Page } from "playwright-core";
import { address, checkBrowserStatus } from "../common.ts";
import { expandText } from "../social.ts";
import { extractPosts, xExpand, navigateX } from "./x.ts";
import { weibo } from "./weibo.ts";
import { captionForPost } from "./instagram.ts";
import { profiles } from "./index.ts";

export async function readPostText(
  page: Page,
  kind: string,
  profile: string,
  href: string,
) {
  const url = new URL(href);
  const target = new URL(href);
  const fail = () => new Error("无法提取全文");
  if (
    address(kind, profile) !== profile ||
    href !== "https://" + url.hostname + url.pathname
  )
    throw fail();
  if (kind === "xBrowser") {
    if (
      !/^\/\w+\/status\/\d+$/.test(url.pathname) ||
      !href.toLowerCase().startsWith(profile + "/status/")
    )
      throw fail();
  } else if (
    !Object.hasOwn(profiles, kind) ||
    !profiles[kind].normalize(target, profile, { href }) ||
    target.href !== href
  )
    throw fail();

  const paths = new Set([href]);
  if (kind === "instagramBrowser") paths.add(href.replace("/reel/", "/reels/"));
  // Do not follow a sign-in redirect or read another post's recommendation.
  await page.route("**/*", (route) => {
    const r = route.request();
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) {
      const u = new URL(r.url());
      if (
        !paths.has(u.origin + u.pathname) &&
        !(kind === "xhsBrowser" && u.origin + u.pathname === profile)
      )
        return route.abort();
    }
    return route.fallback();
  });
  async function open(destination: URL) {
    const response = await page
      .goto(destination.href, {
        waitUntil: "domcontentloaded",
        timeout: 15000,
      })
      .catch(() => null);
    checkBrowserStatus(response?.status());
    if (!response) throw fail();
  }
  if (kind === "xhsBrowser") {
    // Resolve the current note link in Chrome. Never persist its query string.
    await open(new URL(profile));
    const id = url.pathname.split("/")[2];
    const link = page.locator(`section.note-item a[href*="/${id}"]`).first();
    for (let i = 0; i < 3 && !(await link.count()); i++) {
      if (i) await page.mouse.wheel(0, 800);
      await link
        .waitFor({ state: "attached", timeout: i ? 800 : 3500 })
        .catch(() => {});
    }
    if (await link.count()) {
      const source = new URL(
        await link.evaluate((el) => (el as HTMLAnchorElement).href),
      );
      if (source.origin === url.origin && source.pathname.endsWith("/" + id))
        for (const key of ["xsec_token", "xsec_source"]) {
          const value = source.searchParams.get(key);
          if (value) url.searchParams.set(key, value);
        }
    }
  }
  if (kind === "xBrowser") await navigateX(page, href);
  else await open(url);
  let text = "";
  if (kind === "xBrowser") {
    const card = page
      .locator("article")
      .filter({
        has: page.locator(`a[href="${url.pathname}" i],a[href="${href}" i]`),
      })
      .first();
    await card.waitFor({ timeout: 6000 });
    await expandText(card.locator(xExpand));
    const post = (await page.evaluate(extractPosts)).find(
      (p) => p.path?.toLowerCase() === url.pathname.toLowerCase(),
    );
    if (post && !post.folded) text = post.text;
  } else if (kind === "weiboBrowser") {
    const card = page.locator("article").first();
    await card
      .locator('[class*="wbtext"],[class*="wbpro-feed-content"]')
      .first()
      .waitFor({ timeout: 6000 });
    if (weibo.expand) await expandText(card.locator(weibo.expand));
    const [post] = await card.evaluateAll(weibo.extract);
    if (
      post &&
      !post.folded &&
      post.href &&
      new URL(post.href).pathname.split("/").pop() ===
        url.pathname.split("/").pop()
    )
      text = post.text || "";
  } else if (kind === "instagramBrowser") {
    const caption = await page.waitForFunction(
      captionForPost,
      url.pathname.split("/")[2],
      { timeout: 6000, polling: 500 },
    );
    text = (await caption.jsonValue()) || "";
  } else {
    const selector =
      kind === "xhsBrowser"
        ? "#detail-desc, .note-detail-mask .note-content .desc"
        : url.hostname === "zhuanlan.zhihu.com"
          ? ".Post-RichTextContainer .RichText,.Post-RichText"
          : url.pathname.startsWith("/pin/")
            ? ".PinItem-content"
            : url.pathname.includes("/answer/")
              ? ".QuestionAnswer-content .RichContent-inner .RichText"
              : ".QuestionRichText";
    const content = page.locator(selector).first();
    await content.waitFor({ timeout: 6000 });
    text = (await content.innerText()).trim();
    if (kind === "xhsBrowser" && text) {
      const title = await page
        .locator("#detail-title")
        .first()
        .innerText({ timeout: 500 })
        .catch(() => "");
      if (title && title !== text) text = title + "\n\n" + text;
    }
  }
  const current = new URL(page.url());
  if (!paths.has(current.origin + current.pathname) || !text) throw fail();
  return text;
}
