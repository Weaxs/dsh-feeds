type HtmlNode = {
  type: string;
  data?: string;
  name?: string;
  attribs?: Record<string, string>;
  children?: HtmlNode[];
  next?: unknown;
};
import type { Block, Item, ParsedFeed, Subscription } from "./types.ts";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { parseDocument } from "htmlparser2";
import { decodeHTML, escapeAttribute } from "entities";
import { createHash } from "node:crypto";
import { browserTypes, webUrl, address } from "./common.ts";
export const hash = (...parts: unknown[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);
const array = (v: unknown) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const val = (v: unknown): string =>
  String(
    Array.isArray(v)
      ? val(v[0])
      : typeof v === "object"
        ? ((v as Record<string, unknown>)?.["#text"] ?? "")
        : (v ?? ""),
  ).trim();
function parse(s: string) {
  if (/<!DOCTYPE/i.test(s) || XMLValidator.validate(s) !== true)
    throw Error("内容不是有效的订阅 XML");
  return new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@",
    parseTagValue: false,
    trimValues: true,
    stopNodes: [
      "feed.entry.content[type=xhtml]",
      "feed.entry.summary[type=xhtml]",
    ],
    processEntities: false,
    htmlEntities: false,
  }).parse(s);
}
const text = (v: unknown) => decodeHTML(val(v));
const clean = (t: string) => t.replace(/\s+/g, " ").trim();
export function extractArticle(html: string, base: string) {
  const root = parseDocument(html);
  const articles: HtmlNode[] = [],
    mains: HtmlNode[] = [],
    paragraphs: HtmlNode[] = [];
  function scan(node: HtmlNode, depth: number) {
    const a = node.attribs || {};
    if (
      depth > 100 ||
      /^(nav|aside|header|footer|form|script|style|noscript|button|iframe|svg|dialog|template)$/.test(
        node.name || "",
      ) ||
      a.hidden !== undefined ||
      a["aria-hidden"] === "true" ||
      /^(navigation|banner|complementary|contentinfo)$/.test(a.role)
    )
      return false;
    if (node.children)
      node.children = node.children.filter((c) => scan(c, depth + 1));
    if (
      node.name === "article" ||
      a.itemprop === "articleBody" ||
      /(?:^| )(?:entry-content|post-content|article-body)(?: |$)/.test(a.class)
    )
      articles.push(node);
    else if (node.name === "main" || a.role === "main") mains.push(node);
    else if (node.name === "p") paragraphs.push(node);
    return true;
  }
  scan(root, 0);
  const candidates = articles.length
    ? articles
    : mains.length
      ? mains
      : paragraphs.length >= 3
        ? [{ type: "root", children: paragraphs }]
        : [];
  let best: Block[] = [],
    size = 0;
  for (const node of candidates.slice(0, 40)) {
    const body = blocks(node, base);
    const length = body.reduce((n, b) => n + (b.text?.length || 0), 0);
    if (length > size) {
      size = length;
      best = body;
    }
  }
  return best;
}
export function blocks(
  html: string | HtmlNode,
  base: string,
  mode: "html" | "xhtml" | "legacy" = "html",
) {
  let out: Block[] = [],
    buf = "";
  let anchors: NonNullable<Block["anchors"]> = [];
  function flush() {
    if (clean(buf))
      out.push({ text: clean(buf), ...(anchors.length ? { anchors } : {}) });
    anchors = [];
    buf = "";
  }
  function walk(node: HtmlNode, parentBase = base) {
    if (node.type === "text") {
      buf += node.data ?? "";
      return;
    }
    const tag = node.name ?? "";
    const name = mode === "xhtml" ? tag.slice(tag.lastIndexOf(":") + 1) : tag;
    const a = node.attribs || {};
    const currentBase =
      mode === "xhtml" && a["xml:base"]
        ? webUrl(a["xml:base"], parentBase) || parentBase
        : parentBase;
    if (["style", "script", "noscript", "form", "iframe", "svg"].includes(name))
      return;
    if (name === "pre" || (name === "code" && !clean(buf) && !node.next)) {
      flush();
      const content = (n: HtmlNode): string =>
        n.type === "text"
          ? (n.data ?? "")
          : (n.children || []).map(content).join("");
      const code = content(node);
      if (code.trim()) out.push({ text: code, code: true });
      return;
    }
    if (name === "img" || name === "video") {
      let source = a["data-src"] || a.src || a.poster;
      let url = source && webUrl(source, currentBase);
      if (url && url.startsWith("https:")) {
        flush();
        out.push({ [a.src && name === "video" ? "video" : "image"]: url });
      }
      return;
    }
    const br =
      /^(p|div|br|li|h[1-6]|pre|blockquote|hr|tr|figure|section)$/.test(name);
    if (br) flush();
    if (name === "a" && a.href) {
      const url = webUrl(a.href, currentBase, mode !== "legacy");
      const start = buf.length;
      for (const child of node.children || []) walk(child, currentBase);
      if (url && buf.length > start && buf.slice(start).trim() !== url)
        anchors.push({ label: clean(buf.slice(start)), url });
      return;
    }
    if (name === "li") buf += "• ";
    const start = out.length;
    for (let child of node.children || []) walk(child, currentBase);
    if (br) flush();
    if (/^h[1-6]$/.test(name) && out[start]?.text) out[start].heading = true;
    if (name === "blockquote") for (const b of out.slice(start)) b.quote = true;
  }
  walk(typeof html === "string" ? parseDocument(html) : html);
  flush();
  return out;
}
export function parseFeed(
  xml: string,
  url: string,
  kind = "rss",
  identityUrl = url,
): ParsedFeed {
  const d = parse(xml),
    atom = d.feed,
    root = atom || d.rss?.channel || d["rdf:RDF"]?.channel;
  if (!root) throw Error("未识别到 RSS 或 Atom 内容，请确认地址及实例状态");
  const title = text(root.title) || new URL(url).hostname;
  const entries = array(atom ? root.entry : root.item || d["rdf:RDF"]?.item);
  const feedBase =
    atom && text(atom["@xml:base"]) ? webUrl(text(atom["@xml:base"]), url) : "";
  function readItem(e: (typeof entries)[number], legacy = false): Item {
    let link = atom
      ? array(e.link).find((l) => !l["@rel"] || l["@rel"] === "alternate")?.[
          "@href"
        ]
      : e.link;
    let href = text(link) ? webUrl(text(link), url, !legacy) : "";
    let name = text(e.title);
    const full = e["content:encoded"] || e.content;
    const summary = e.description || e.summary;
    function readBody(content: typeof full) {
      const xhtml = atom && content?.["@type"] === "xhtml";
      // Older XML parsing ignored nested elements and stripped URL fragments.
      if (legacy)
        return blocks(xhtml ? "" : text(content), href || url, "legacy");
      if (!xhtml) return blocks(text(content), href || url);
      let xmlBase = feedBase;
      for (const node of [e, content]) {
        const value = text(node["@xml:base"]);
        if (value) xmlBase = webUrl(value, xmlBase || url) || xmlBase;
      }
      return blocks(
        parseDocument(val(content), { xmlMode: true }),
        xmlBase || href || url,
        "xhtml",
      );
    }
    let body = readBody(full || summary);
    const summaryOnly = !full || body.length === 0;
    if (!legacy && full && !body.length && summary) body = readBody(summary);
    let raw = body
      .map((b) => (b.code ? "" : b.text))
      .filter(Boolean)
      .join("\n");
    let media = [
      ...array(e["media:thumbnail"]),
      ...array(e["media:content"]),
      ...array(e.enclosure),
    ].find(
      (m) => m?.["@url"] && (!m["@type"] || m["@type"].startsWith("image")),
    );
    let image =
      body.find((b) => b.image)?.image || webUrl(text(media?.["@url"]));
    if (image && !image.startsWith("https:")) image = "";
    if (!body.some((b) => b.image)) {
      const photos = [
        ...new Set(
          [...array(e["media:content"]), ...array(e.enclosure)]
            .filter(
              (m) =>
                m?.["@medium"] === "image" ||
                m?.["@type"]?.startsWith("image/"),
            )
            .map((m) => webUrl(text(m["@url"]), href || url))
            .filter((src): src is string => !!src?.startsWith("https:")),
        ),
      ];
      if (photos.length) body.unshift(...photos.map((image) => ({ image })));
      else if (image) body.unshift({ image });
    }
    const movie = array(e.enclosure)
      .concat(array(e["media:content"]))
      .find((m) => m?.["@type"]?.startsWith("video/"));
    const video = movie && webUrl(movie["@url"], href || url);
    if (video?.startsWith("https:") && !body.some((b) => b.video === video))
      body.push({ video });
    const social =
      ["x", "instagram", "jike", "zhihu"].includes(kind) ||
      /\/(twitter|instagram|jike)\/user\/|\/zhihu\/people\/activities\//i.test(
        url,
      ) ||
      /^https?:\/\/(?:www\.)?(?:twitter\.com|x\.com|m\.okjike\.com)\//i.test(
        href,
      );
    if (!raw && name) body.push({ text: name });
    const date =
      Date.parse(text(e.published || e.pubDate || e["dc:date"])) || 0;
    const guid = text(e.guid || e.id);
    const fallbackDate =
      Date.parse(text(e.published || e.pubDate || e.updated || e["dc:date"])) ||
      0;
    const id = hash(identityUrl, guid || href || [name, fallbackDate, raw]);
    let previous: Item["legacy"];
    if (!legacy && !guid) {
      const old = readItem(e, true);
      if (href || old.id !== id)
        previous = { id: old.id, title: old.title, bodyHash: hash(old.body) };
    }
    const excerpt = (raw || name).slice(0, social ? 600 : 180);
    return {
      id,
      title: name || excerpt.slice(0, 60) || "无标题",
      excerpt,
      date,
      href,
      ...(previous ? { legacy: previous } : {}),
      ...(href && (guid ? guid === href.split("#")[0] : !href.includes("#"))
        ? { exactHref: true }
        : {}),
      ...(!social && href ? { summaryOnly } : {}),
      image,
      social,
      video: body.some((b) => b.video),
      duration: text(e["itunes:duration"]),
      body,
      author: text(e.author?.name || e["dc:creator"] || e.author),
    };
  }
  const items = entries.map((e) => readItem(e));
  const home = text(
    atom
      ? array(root.link).find((l) => !l["@rel"] || l["@rel"] === "alternate")?.[
          "@href"
        ]
      : root.link,
  );
  const icon = webUrl(text(root.icon || root.logo || root.image?.url), url);
  return {
    title,
    site: (home && webUrl(home, url)) || new URL("/", url).href,
    icon:
      icon?.startsWith("https:") &&
      text(root.icon || root.logo || root.image?.url)
        ? icon
        : undefined,
    items: [...new Map(items.map((e) => [e.id, e])).values()],
  };
}
const hubKinds = ["hub", "instagram", "x", "jike", "zhihu", "answers", "posts"];
export function readOPML(xml: string, hub?: string) {
  const out: Subscription[] = [];
  function walk(nodes: unknown, group = "") {
    for (let n of array(nodes)) {
      if (!n) continue;
      const name = text(n["@title"] || n["@text"]);
      const raw = text(n["@xmlUrl"] || n["@xmlurl"]);
      const savedKind = hubKinds.includes(n["@dshKind"])
        ? n["@dshKind"]
        : undefined;
      const kind =
        savedKind ??
        Object.keys(browserTypes).find((k) => browserTypes[k] === n["@type"]) ??
        (raw.startsWith("rsshub://") ? "hub" : "rss");
      const url =
        kind === "rss" || savedKind ? webUrl(raw) : address(kind, raw, hub);
      if (url) out.push({ name, group, url, kind });
      if (n.outline) walk(n.outline, name || group);
    }
  }
  walk(parse(xml).opml?.body?.outline);
  if (!out.length) throw Error("未发现可导入的订阅");
  return [...new Map(out.map((a) => [a.url, a])).values()];
}
export function exportOPML(feeds: Subscription[]) {
  const groups = Map.groupBy(feeds, (f) => f.group);
  return (
    '<?xml version="1.0" encoding="UTF-8"?><opml version="2.0"><head><title>订阅 / Feeds</title></head><body>' +
    [...groups]
      .map(
        ([g, fs]) =>
          (g ? '<outline text="' + escapeAttribute(g) + '">' : "") +
          fs
            .map(
              (f) =>
                '<outline type="' +
                (Object.hasOwn(browserTypes, f.kind)
                  ? browserTypes[f.kind]
                  : hubKinds.includes(f.kind)
                    ? 'rss" dshKind="' + f.kind
                    : "rss") +
                '" text="' +
                escapeAttribute(f.name) +
                '" xmlUrl="' +
                escapeAttribute(f.url) +
                '"/>',
            )
            .join("") +
          (g ? "</outline>" : ""),
      )
      .join("") +
    "</body></opml>"
  );
}

type JikePost = {
  type: string;
  id: string;
  user?: { username: string };
  content?: string;
  createdAt: string;
  pictures?: { picUrl?: string }[];
  video?: { image?: { picUrl?: string } };
};
export function parseJike(html: string, url: string, id: string): ParsedFeed {
  const json = html.match(
    /<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i,
  )?.[1];
  const data = json && JSON.parse(json)?.props?.pageProps;
  if (data?.user?.username !== id || !Array.isArray(data.posts))
    throw Error("请检查主页地址和平台");
  const author = String(data.user.screenName || id);
  const items = (data.posts as JikePost[]).flatMap((post) => {
    const path =
      post?.type === "ORIGINAL_POST"
        ? "originalPosts"
        : post?.type === "REPOST"
          ? "reposts"
          : "";
    if (!path || post.user?.username !== id || !/^[\w-]+$/.test(post.id))
      return [];
    const href = "https://m.okjike.com/" + path + "/" + post.id;
    const text = typeof post.content === "string" ? post.content.trim() : "";
    const body: Block[] = text ? [{ text }] : [];
    const pictures = post.pictures?.length
      ? post.pictures
      : [post.video?.image];
    for (const pic of pictures) {
      const image = webUrl(pic?.picUrl || "");
      if (image) body.push({ image });
    }
    if (!body.length) return [];
    return [
      {
        id: hash(url, href),
        title: text.slice(0, 60) || author,
        excerpt: text.slice(0, 600),
        date: Date.parse(post.createdAt) || 0,
        author,
        href,
        body,
        image: body.find((b) => b.image)?.image,
        social: true,
      },
    ];
  });
  if (!items.length) throw Error("未读到即刻动态 / No public Jike posts found");
  return {
    title: author + "的即刻动态",
    site: "https://m.okjike.com/users/" + id,
    icon: webUrl(data.user.avatarImage?.thumbnailUrl || ""),
    items,
  };
}
