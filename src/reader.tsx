import type {
  Feed,
  Item,
  Article,
  Library,
  ReaderApi,
  ReaderActions,
  Preferences,
  TranslateJob,
  AuthorGroup,
} from "./types.ts";
import { FeedsIcon } from "./FeedsIcon.tsx";
import {
  Gallery,
  Photo,
  Linked,
  More,
  usePosition,
  useVisibleTranslation,
  useRules,
  usePref,
} from "./widgets.tsx";
import { Author, Selection, platform } from "./extras.tsx";
import {
  type Layout,
  listLayout,
  days,
  authorIndex,
  automatic,
  filterPosts,
} from "./flow.ts";
import { useCopy, messageOf } from "./i18n.ts";
import {
  useLayoutEffect,
  Fragment,
  useMemo,
  useState,
  useRef,
  useEffect,
} from "react";
import {
  CalendarDays,
  Pencil,
  MinusCircle,
  Copy,
  MessageCircle,
  Layers,
  Pin,
  Bookmark,
  Plus,
  Inbox,
  Star,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Settings,
  Search,
  RefreshCw,
  PanelLeft,
  PanelRight,
  CheckCheck,
  CircleCheck,
  Languages,
  Ellipsis,
  Maximize2,
  Minimize2,
  ExternalLink,
  TriangleAlert,
  ListFilter,
  BellOff,
  Images,
  Rows3,
} from "lucide-react";
import { readingBlocks, translationParts, prose } from "./reading.ts";
import { defaultPreferences, needs } from "./common.ts";
import { Form } from "./forms.tsx";
const colors = [
  "#386bd1",
  "#287861",
  "#bf6438",
  "#6546bc",
  "#dc453b",
  "#23374b",
];
function Avatar({ f }: { f: Feed }) {
  const [broken, fail] = useState<string[]>([]);
  const site = f.kind === "rss";
  const src = [
    f.icon,
    site && f.url.startsWith("https://") && new URL("/favicon.ico", f.url).href,
  ].find((url): url is string => !!url && !broken.includes(url));
  if (
    src &&
    (src.startsWith("https://") ||
      (f.kind === "weiboBrowser" &&
        /^data:image\/(jpeg|png|webp);base64,/.test(src)))
  )
    return (
      <img
        key={src}
        className={site ? "avatar siteIcon" : "avatar round"}
        alt=""
        referrerPolicy="no-referrer"
        src={src}
        onError={() => fail((old) => [...old, src])}
      />
    );

  return (
    <i
      className="avatar round"
      style={{ background: colors[parseInt(f.id[0], 16) % colors.length] }}
    >
      {Array.from(f.name.replace(/^@/, ""))[0]?.toUpperCase()}
    </i>
  );
}
function Icon({
  i: I,
  label,
  click,
  c = "",
}: {
  i: import("lucide-react").LucideIcon;
  label: string;
  click: React.MouseEventHandler<HTMLButtonElement>;
  c?: string;
}) {
  return (
    <button
      title={label}
      aria-label={label}
      onClick={click}
      className={"icon " + c}
    >
      <I />
    </button>
  );
}
function ago(date: number, t: (key: string) => string, en: boolean) {
  const mins = Math.floor((Date.now() - date) / 60000);
  return !date
    ? ""
    : mins < 1
      ? t("刚刚")
      : mins < 60
        ? mins + t(" 分钟前")
        : mins < 1440
          ? Math.floor(mins / 60) + t(" 小时前")
          : new Date(date).toLocaleDateString(en ? "en-US" : "zh-CN");
}
function Grip({
  side,
  main,
}: {
  side: "a" | "b";
  main: React.RefObject<HTMLElement | null>;
}) {
  function start(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    const grip = e.currentTarget;
    grip.setPointerCapture(e.pointerId);
    const el = main.current;
    const pane = el?.querySelector<HTMLElement>(
      side === "a" ? "aside" : "section",
    );
    if (!el || !pane) return;
    const base = pane.offsetWidth,
      start = e.clientX;
    el.style.userSelect = "none";
    grip.onpointermove = (v) => {
      let w = Math.max(
        side === "a" ? 172 : 270,
        Math.min(
          base + v.clientX - start,
          el.clientWidth * (side === "a" ? 0.32 : 0.4),
        ),
      );
      el.style.setProperty("--" + side, w + "px");
    };
    grip.onlostpointercapture = () => {
      grip.onpointermove = null;
      el.style.userSelect = "";
      localStorage.setItem(
        "dsh-feeds.width." + side,
        el.style.getPropertyValue("--" + side),
      );
    };
  }
  return (
    <div
      id={side === "a" ? "g1" : "g2"}
      className="grip"
      onPointerDown={start}
    />
  );
}
function Row({
  layout,
  api,
  menu,
  badge,
  bookmark,
  saved,
  highlight,
  p,
  f,
  active,
  opened,
  choose,
  prefs,
  queue,
}: {
  layout: Layout;
  api: ReaderApi;
  menu: React.MouseEventHandler<HTMLDivElement>;
  badge: boolean;
  bookmark: () => void;
  saved: boolean;
  highlight: boolean;
  p: Article;
  f: Feed;
  active: boolean;
  opened: boolean;
  choose: () => void;
  prefs: Preferences;
  queue: (job: TranslateJob) => void;
}) {
  const { t, en, errorText } = useCopy();
  const photos = layout === "photos";
  const [gallery, setGallery] = useState<{ images: string[]; index: number }>();
  const ref = useRef<HTMLDivElement>(null),
    [tr, T] = useState<string[]>(),
    [err, E] = useState("");
  const eligible = !p.seen || opened;
  useEffect(() => {
    T(undefined);
    E("");
  }, [
    p.id,
    p.excerpt,
    p.title,
    prefs.auto,
    prefs.list,
    prefs.skip,
    prefs.target,
    prefs.cache,
    f.mode,
  ]);
  useEffect(() => {
    if (!ref.current || !eligible) return;
    if (
      !automatic(prefs, f, "list") ||
      (prefs.skip !== false &&
        !needs((p.social ? "" : p.title) + " " + p.excerpt, prefs.target))
    )
      return;
    let visible = false,
      timer: ReturnType<typeof setTimeout>,
      done = false;
    function schedule() {
      clearTimeout(timer);
      if (!visible || document.hidden || done) return;
      timer = setTimeout(
        () =>
          queue({
            id: p.id,
            live: () => visible && !document.hidden && !done,
            success: (v) => {
              done = true;
              E("");
              T(v);
            },
            fail: E,
          }),
        750,
      );
    }
    document.addEventListener("visibilitychange", schedule);
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        schedule();
      },
      { root: ref.current.parentElement },
    );
    observer.observe(ref.current);
    return () => {
      visible = false;
      document.removeEventListener("visibilitychange", schedule);
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [
    eligible,
    p.id,
    p.excerpt,
    p.title,
    prefs.auto,
    prefs.list,
    prefs.skip,
    prefs.target,
    prefs.cache,
    f.mode,
  ]);
  return (
    <div
      ref={ref}
      className={
        "row " +
        (layout === "compact" ? "dense " : "") +
        (highlight ? "highlight " : "") +
        (active ? "sel " : "") +
        (!p.seen ? "un" : "")
      }
      tabIndex={0}
      role="button"
      onClick={choose}
      onContextMenu={menu}
      onKeyDown={(e) => {
        if (e.key === "Enter") choose();
      }}
    >
      <div className="source">
        <Avatar f={f} />
        <strong>
          {f.kind === "zhihuBrowser" && p.author ? p.author : f.name}
        </strong>
        {!!p.star && (
          <span className="star">
            <Star />
          </span>
        )}
        {badge && <small>{platform(f, en)}</small>}
        <button
          className={"rowSave" + (saved ? " saved" : "")}
          title={en ? "Read later" : "稍后阅读"}
          onKeyDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            bookmark();
          }}
        >
          <Bookmark />
        </button>
        {err && (
          <span title={errorText(err)} className="error">
            <TriangleAlert />
          </span>
        )}
        {!!p.date && <time>{ago(p.date, t, en)}</time>}
      </div>
      {photos && p.image && (
        <button
          className="cover"
          aria-label={en ? "Browse photos" : "浏览图片"}
          onKeyDown={(e) => e.stopPropagation()}
          onClick={async (e) => {
            e.stopPropagation();
            try {
              const item = await api.article({ id: p.id });
              const images = item.body.flatMap((b) =>
                b.image ? [b.image] : [],
              );
              setGallery({
                images: images.length ? images : [p.image!],
                index: 0,
              });
            } catch {
              setGallery({ images: [p.image!], index: 0 });
            }
          }}
        >
          <Photo
            api={api}
            loading="lazy"
            referrerPolicy="no-referrer"
            src={p.image}
            alt={en ? "Photo" : "图片"}
          />
          <Images />
        </button>
      )}
      {gallery && (
        <div onClick={(e) => e.stopPropagation()}>
          <Gallery
            api={api}
            images={gallery.images}
            index={gallery.index}
            set={(index) =>
              setGallery(index === null ? undefined : { ...gallery, index })
            }
          />
        </div>
      )}
      <div className="flex">
        <div>
          {p.related && p.related.length > 0 && (
            <small>
              {en ? "Related" : "相同内容"} × {p.related.length + 1}
            </small>
          )}
          {(p.video || p.duration) && <small>▶ {p.duration}</small>}
          {!p.social && <h3>{tr?.[0] || p.title}</h3>}
          <p className={p.social ? "tweet" : ""}>{tr?.[1] || p.excerpt}</p>
        </div>
        {!photos && p.image && (
          <Photo
            api={api}
            loading="lazy"
            referrerPolicy="no-referrer"
            src={p.image}
            onError={(e) => (e.currentTarget.hidden = true)}
          />
        )}
      </div>
    </div>
  );
}
function Translation({
  text,
  original,
  lang,
}: {
  text?: string;
  original?: string;
  lang: string;
}) {
  const translated = prose(text || "");
  if (!translated || translated === prose(original ?? "")) return null;
  return (
    <p className="translation" lang={lang}>
      {translated}
    </p>
  );
}
function Detail({
  api,
  p,
  f,
  show,
  prefs,
  font,
  ask,
  copy,
  step,
  finishLater,
  foreign,
}: ReaderActions & {
  f: Feed;
  show: boolean;
  prefs: Preferences;
  font: number;
  step: (n: number) => void;
  finishLater?: () => void;
  foreign: (value: boolean) => void;
}) {
  const { t, en, errorText } = useCopy();
  const [data, setArticle] = useState<Item>(),
    [err, E] = useState(""),
    [retry, R] = useState(0);
  useEffect(() => {
    let live = true;
    E("");
    api
      .article({ id: p.id })
      .then((v) => {
        if (live) {
          setArticle(v);
          setFull(!!v.bodyHash && v.bodyHash !== p.bodyHash);
          setFailed(false);
        }
      })
      .catch((e) => {
        if (live) E(messageOf(e));
      });
    return () => {
      live = false;
    };
  }, [p.id, p.bodyHash, p.title, p.excerpt, p.href, p.folded, retry]);
  const [fetching, setFetching] = useState(false),
    [full, setFull] = useState(false),
    [failed, setFailed] = useState(false);
  async function readFull() {
    setFetching(true);
    try {
      const item = await api.fullText({ id: p.id });
      setArticle(item);
      setFull(true);
      E("");
      if (root.current?.parentElement) root.current.parentElement.scrollTop = 0;
    } catch {
      setFailed(true);
    } finally {
      setFetching(false);
    }
  }
  const [zoom, setZoom] = useState<number | null>(null);
  const root = usePosition(p.id, !!data);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!endRef.current || !data || !finishLater || fetching || zoom !== null)
      return;
    let timeout: ReturnType<typeof setTimeout>;
    const observer = new IntersectionObserver(([e]) => {
      clearTimeout(timeout);
      if (e.isIntersecting)
        timeout = setTimeout(() => {
          if (document.hasFocus() && !document.hidden) finishLater();
        }, 3000);
    });
    observer.observe(endRef.current);
    return () => {
      observer.disconnect();
      clearTimeout(timeout);
    };
  }, [data, finishLater, fetching, zoom]);
  const blocks = useMemo(() => (data ? readingBlocks(data.body) : []), [data]);
  const parts = useMemo(
    () =>
      data
        ? translationParts(data).map((part) => ({
            ...part,
            lines: part.lines.map((line) =>
              prefs.skip === false || needs(line, prefs.target) ? line : "",
            ),
          }))
        : [],
    [data, prefs.skip, prefs.target],
  );
  const [visible, busy] = useVisibleTranslation(
    api,
    root,
    data,
    parts,
    show,
    prefs,
    E,
  );
  const images = blocks.flatMap((b) => (b.image ? [b.image] : []));
  function photoRun(i: number) {
    if (blocks[i - 1]?.image) return null;
    let end = i + 1;
    while (blocks[end]?.image) end++;
    const start = blocks.slice(0, i).filter((b) => b.image).length;
    const count = end - i;
    const grid = count > 1;
    return (
      <div
        key={i}
        className={
          grid ? "photos " + (count === 2 || count === 4 ? "pair" : "") : ""
        }
      >
        {images.slice(start, start + count).map((src, k) => (
          <button
            type="button"
            className="photo"
            key={k}
            onClick={() => setZoom(start + k)}
            aria-label={
              (en ? "Open photo " : "查看图片 ") +
              (start + k + 1) +
              " / " +
              images.length
            }
          >
            <Photo
              api={api}
              alt=""
              loading="lazy"
              src={src}
              referrerPolicy="no-referrer"
              onError={(e) => {
                e.currentTarget.alt = en ? "Image unavailable" : "图片不可用";
              }}
            />
          </button>
        ))}
      </div>
    );
  }
  const text = blocks.map((b) => b.text || "").join(" ");
  useEffect(() => {
    if (data) foreign(parts.some((part) => part.lines.some(Boolean)));
  }, [data, parts]);
  const minutes = Math.max(
    1,
    Math.ceil(
      (text.match(/\p{Script=Han}/gu) || []).length / 400 +
        (text.match(/[a-zA-Z]+/g) || []).length / 220,
    ),
  );

  return (
    <div
      ref={root}
      className={
        "page " + (prefs.above ? "above " : "") + (p.social ? "post" : "")
      }
      style={{ "--size": font + "px" } as React.CSSProperties}
    >
      {!p.social && (
        <>
          <div className="headline">
            <h1>{p.title}</h1>
            <Translation
              text={visible?.[0]}
              original={p.title}
              lang={prefs.target}
            />
          </div>
        </>
      )}
      <div className="meta">
        <Avatar f={f} />
        <strong>
          {f.kind === "zhihuBrowser" && p.author ? p.author : f.name}
        </strong>
        {p.author && p.author !== f.name && (
          <span>
            {f.kind === "zhihuBrowser"
              ? (en ? "via " : "来自 ") + f.name
              : p.author}
          </span>
        )}{" "}
        {!!p.date && <time>{ago(p.date, t, en)}</time>}
        {busy && show && (
          <span role="status" className="status">
            {t("正在翻译…")}
          </span>
        )}
        {p.href && (!p.social || p.folded) && !full && !failed && (
          <button
            className="link"
            disabled={fetching || !data}
            onClick={readFull}
          >
            {fetching
              ? en
                ? "Loading…"
                : "加载中…"
              : en
                ? "Read full article"
                : "阅读全文"}
          </button>
        )}
        {p.href && (
          <a
            className="push"
            href={p.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {p.social && p.video && !blocks.some((b) => b.video)
              ? en
                ? "Watch original"
                : "观看原视频"
              : t("查看原文")}{" "}
            <ExternalLink size={14} />
          </a>
        )}
      </div>

      {full && <p className="sm">{en ? "Full article" : "已加载全文"}</p>}
      {failed && (
        <p className="sm" role="status">
          {en
            ? "Couldn’t extract the article. Use the original link above."
            : "无法提取全文，已保留订阅内容。可点上方「查看原文」。"}
        </p>
      )}
      {f.kind === "zhihuBrowser" &&
        p.title &&
        p.title !== p.excerpt.slice(0, 60) && <h2>{p.title}</h2>}
      {err && (
        <p className="error">
          {errorText(err)}{" "}
          <button className="link" onClick={() => R(retry + 1)}>
            {t("重试")}
          </button>
        </p>
      )}
      {!p.social && (
        <div className="readtime">
          {minutes}
          {en ? " min read" : " 分钟阅读"}
          {blocks.some((b) => b.heading) && (
            <details>
              <summary>{en ? "Contents" : "目录"}</summary>
              {blocks.map(
                (b, i) =>
                  b.heading && (
                    <button
                      key={i}
                      onClick={() =>
                        root.current
                          ?.querySelector('[data-block="' + i + '"]')
                          ?.scrollIntoView({ block: "start" })
                      }
                    >
                      {b.text}
                    </button>
                  ),
              )}
            </details>
          )}
        </div>
      )}
      {zoom !== null && (
        <Gallery api={api} images={images} index={zoom} set={setZoom} />
      )}
      <div className="copy">
        {data &&
          blocks.map((b, i) =>
            b.image ? (
              photoRun(i)
            ) : b.video ? (
              <video
                key={i}
                controls
                preload="none"
                poster={p.image || undefined}
                src={b.video}
              />
            ) : b.code ? (
              <pre key={i}>
                <code>{b.text}</code>
              </pre>
            ) : (
              <div
                data-block={i}
                className={
                  "paragraph" +
                  (b.heading ? " heading" : "") +
                  (b.quote ? " quoted" : "")
                }
                key={i}
              >
                <p>
                  <Linked text={b.text ?? ""} anchors={b.anchors} />
                </p>
                <Translation
                  text={visible?.[i + 1]}
                  original={b.text}
                  lang={prefs.target}
                />
              </div>
            ),
          )}
      </div>
      {!full && p.folded && p.href && (
        <a href={p.href} target="_blank" rel="noopener noreferrer">
          {en ? "Read full text on Zhihu" : "在知乎阅读全文"}
        </a>
      )}
      {p.related && p.related.length > 0 && (
        <details>
          <summary>
            {en ? "Related sources" : "其他来源"} · {p.related.length}
          </summary>
          {p.related.map((r) => (
            <p key={r.id}>
              <a href={r.href} target="_blank" rel="noopener noreferrer">
                {r.author || r.title}
              </a>
            </p>
          ))}
        </details>
      )}
      <Selection
        root={root}
        api={api}
        p={data ? { ...p, bodyHash: data.bodyHash } : p}
        copy={copy}
        ask={ask}
      />
      <div ref={endRef} className="tools">
        <button onClick={() => step(-1)} title={t("上一篇 K")}>
          <ChevronUp />
          {en ? "Previous" : "上一篇"}
        </button>
        <button className="push" onClick={() => step(1)} title={t("下一篇 J")}>
          {en ? "Next" : "下一篇"}
          <ChevronDown />
        </button>
      </div>
    </div>
  );
}
export function Reader({ api }: { api: ReaderApi }) {
  const { t, en, errorText } = useCopy();
  const [data, setData] = useState<Library & { pending?: Set<string> }>({
      feeds: [],
      posts: [],
      prefs: defaultPreferences,
    }),
    [renaming, rename] = useState(""),
    [scope, setScope] = usePref("scope", "today"),
    [layouts, saveLayouts] = usePref<Record<string, Layout>>("layouts", {}),
    [muted, setMuted] = usePref<Record<string, number>>("muted", {}),
    [cleared, setCleared] = useState(""),
    [removals, setRemovals] = useState<
      { id: string; expires: number; name: string }[]
    >([]),
    [compact, setCompact] = usePref("compact", false),
    [authors, saveAuthors] = usePref<AuthorGroup[]>("authors", []),
    [foreign, setForeign] = useState<{
      id?: string;
      bodyHash?: string;
      value?: boolean;
    }>({}),
    [clock, tick] = useState(Date.now),
    [windowActive, setWindowActive] = useState(
      () => document.hasFocus() && !document.hidden,
    ),
    [opened, setOpened] = useState(""),
    [sel, setSelectedId] = usePref("selection", ""),
    [fold, setFold] = usePref<string[]>("fold", []),
    [groupOrder, sortGroups] = usePref<string[]>("groups", []),
    [pins, pin] = usePref<string[]>("pins", []),
    [order, reorder] = usePref<string[]>("order", []),
    [later, saveLater] = usePref<string[]>("later", []),
    [showHidden, reveal] = useState(false),
    [menu, setMenu] = useState<{
      post?: string;
      id: string;
      label: string;
      x: number;
      y: number;
    } | null>(null),
    [bulk, setBulk] = useState(false),
    [visible, setVisible] = useState(false),
    [override, setOverride] = useState<boolean | null>(null),
    [edit, setEdit] = useState<
      Feed | { base: Feed } | "settings" | "health" | "add" | null
    >(null),
    [query, setQuery] = useState<string | null>(null),
    [un, setUnreadOnly] = useState(false),
    [left, setLeftOpen] = useState(true),
    [right, setRightOpen] = useState(true),
    [focus, setFocusMode] = useState(false),
    [phone, setMobileView] = useState("mobileList"),
    [font, setFont] = usePref("font", 17),
    [undo, setUndo] = useState<string[]>([]),
    [msg, notify] = useState(""),
    [busy, setBusy] = useState(false),
    [limit, setLimit] = usePref("limit", 80);
  const main = useRef<HTMLElement>(null),
    feed = useRef<HTMLDivElement>(null),
    reader = useRef<HTMLDivElement>(null),
    undoTimer = useRef<ReturnType<typeof setTimeout>>(undefined),
    timer = useRef<ReturnType<typeof setTimeout>>(undefined),
    tasks = useRef<TranslateJob[]>([]),
    running = useRef(0),
    manualUnread = useRef<string | null>(null),
    rev = useRef(0);
  const { posts, prefs } = data;
  const laterIds = new Set(later);
  const rank = (f: Feed) =>
    order.includes(f.id) ? order.indexOf(f.id) : Infinity;
  const feeds = data.feeds
    .filter((f) => !f.archived)
    .sort(
      (a, b) =>
        Number(pins.includes(b.id)) - Number(pins.includes(a.id)) ||
        rank(a) - rank(b),
    );
  const inSettings = edit === "settings" || edit === "health";
  const failures = feeds.filter((f) => f.error).length;
  const positions = useRef(
      new Map<string, { id: string; limit: number; top: number }>(),
    ),
    activeRefresh = useRef(false);
  function toggle(set: (items: string[]) => void, items: string[], id: string) {
    set(items.includes(id) ? items.filter((x) => x !== id) : [...items, id]);
  }
  async function drop(e: React.DragEvent, group: string, before?: string) {
    e.preventDefault();
    e.stopPropagation();
    const from = e.dataTransfer.getData("application/dsh-group");
    if (groups.includes(from)) {
      if (from !== group) {
        const next = groups.filter((x) => x !== from);
        next.splice(next.indexOf(group), 0, from);
        sortGroups(next);
      }
      return;
    }
    const id = e.dataTransfer.getData("application/dsh-feed");
    const f = feeds.find((f) => f.id === id);
    if (!f || id === before) return;
    try {
      if (f.group !== group) {
        await api.updateFeed({ ...f, group });
        if (
          scope === "g:" + f.group &&
          feeds.filter((item) => item.group === f.group).length === 1
        )
          go("g:" + group);
        await reload();
      }
      const next = feeds.map((f) => f.id).filter((k) => k !== id);
      next.splice(before ? next.indexOf(before) : next.length, 0, id);
      reorder(next);
      setFold(fold.filter((x) => x !== group));
    } catch (e) {
      toast(messageOf(e));
    }
  }
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), {
      root: main.current,
    });
    if (reader.current) io.observe(reader.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!data.revision) return;
    const tick = () => {
      if (
        document.visibilityState === "visible" &&
        main.current?.getClientRects().length
      )
        reload(false, data.revision).catch(() => {});
    };
    const timer = setInterval(tick, 15000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [data.revision]);

  function toast(t: string) {
    notify(t);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => notify(""), 5000);
  }
  function queue(job?: TranslateJob) {
    if (job) tasks.current.push(job);
    while (running.current < 1 && tasks.current.length) {
      const j = tasks.current.shift()!;
      if (!j.live()) continue;
      running.current++;
      api
        .translatePost({ id: j.id, full: false })
        .then((v) => {
          if (j.live()) j.success(v);
        })
        .catch((e) => {
          if (j.live()) j.fail(messageOf(e));
        })
        .finally(() => {
          running.current--;
          queue();
        });
    }
  }
  async function reload(init = false, revision?: string) {
    const id = ++rev.current;
    let d = await api.snapshot({ revision });
    if (id !== rev.current || d.unchanged) return;
    setData((old) => {
      const known = new Set(old.posts.map((p) => p.id));
      const pending = old.posts.length
        ? new Set(
            d.posts
              .filter((p) => old.pending?.has(p.id) || !known.has(p.id))
              .map((p) => p.id),
          )
        : undefined;
      return {
        ...d,
        pending,
        prefs:
          JSON.stringify(old.prefs) === JSON.stringify(d.prefs)
            ? old.prefs
            : d.prefs,
      };
    });
    if (init) setOverride(null);
  }
  useEffect(() => {
    function syncFocus() {
      setWindowActive(document.hasFocus() && !document.hidden);
      tick(Date.now());
    }
    window.addEventListener("focus", syncFocus);
    window.addEventListener("blur", syncFocus);
    document.addEventListener("visibilitychange", syncFocus);
    const interval = setInterval(() => tick(Date.now()), 60000);
    main.current?.focus({ preventScroll: true });
    reload(true).catch((e) => toast(messageOf(e)));
    for (let s of ["a", "b"])
      main.current?.style.setProperty(
        "--" + s,
        localStorage.getItem("dsh-feeds.width." + s) || "",
      );
    return () => {
      window.removeEventListener("focus", syncFocus);
      window.removeEventListener("blur", syncFocus);
      document.removeEventListener("visibilitychange", syncFocus);
      clearInterval(interval);
      clearTimeout(timer.current);
      clearTimeout(undoTimer.current);
      tasks.current = [];
    };
  }, []);
  const byId = new Map(data.feeds.map((f) => [f.id, f])),
    { today, yesterday } = days(clock),
    { owner, primary, shown } = authorIndex(feeds, authors),
    groupFor = (id: string) => byId.get(primary(id))?.group,
    labelFor = (id: string) => owner.get(id)?.name || byId.get(id)?.name,
    groups = [...new Set(shown.map((f) => f.group))].sort(
      (a, b) =>
        (groupOrder.includes(a) ? groupOrder.indexOf(a) : Infinity) -
        (groupOrder.includes(b) ? groupOrder.indexOf(b) : Infinity),
    );
  const selectedFeed = byId.get(scope);
  const layout = listLayout(selectedFeed, layouts, compact);
  function setLayout(value: Layout) {
    if (selectedFeed) saveLayouts({ ...layouts, [scope]: value });
    else setCompact(value === "compact");
  }
  const mutedFeed = (id: string) => muted[id] > clock;
  useEffect(() => {
    if (!data.revision) return;
    if (
      scope.startsWith("g:")
        ? !groups.includes(scope.slice(2))
        : !["all", "later", "today", "star", "unread"].includes(scope) &&
          (!selectedFeed || selectedFeed.archived)
    )
      setScope("all");
  }, [data.revision, scope]);
  const match = (f: Feed) =>
    scope.startsWith("g:")
      ? groupFor(f.id) === scope.slice(2)
      : !byId.has(scope) || primary(f.id) === primary(scope);
  const counts = new Map();
  for (let p of posts) {
    if (!p.seen && !byId.get(p.feed)?.archived && !mutedFeed(p.feed))
      for (let key of [
        primary(p.feed),
        "all",
        "unread",
        "g:" + groupFor(p.feed),
        ...(p.date >= today ? ["today"] : []),
      ])
        counts.set(key, (counts.get(key) || 0) + 1);
    if (laterIds.has(p.id)) counts.set("later", (counts.get("later") || 0) + 1);
    if (p.star) counts.set("star", (counts.get("star") || 0) + 1);
  }
  let title =
    {
      today: en ? "Today" : "今天",
      later: en ? "Read later" : "稍后阅读",
      all: t("全部订阅"),
      star: t("我的收藏"),
      unread: t("全部未读"),
    }[scope] ||
    labelFor(scope) ||
    (scope.slice(2) === "未分组" ? t("未分组") : scope.slice(2));
  const matching = posts.filter(
    (p) =>
      (scope === "later" || scope === "star" || !byId.get(p.feed)?.archived) &&
      (selectedFeed ||
        scope === "star" ||
        scope === "later" ||
        !mutedFeed(p.feed)) &&
      match(byId.get(p.feed)!) &&
      (scope !== "today" || p.date >= yesterday) &&
      (scope !== "later" ||
        laterIds.has(p.id) ||
        (cleared === p.id && sel === p.id)) &&
      (scope !== "star" || p.star) &&
      (!(un || scope === "unread") || !p.seen) &&
      (!query ||
        [p.title, p.excerpt, p.author, byId.get(p.feed)?.name, labelFor(p.feed)]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase())),
  );
  const candidates = data.pending?.size
    ? matching.filter((p) => !data.pending?.has(p.id))
    : matching;
  const arrivals = matching.length - candidates.length;
  const actions = useRules(
    api,
    data.ruleScope ??
      (prefs.rules ? JSON.stringify([prefs.rules, prefs.model]) : ""),
    candidates.slice(0, limit),
    toast,
    byId,
    data.revision,
  );
  const hidden = candidates.filter(
    (p) => actions[p.id] === "hide" && !p.star && !laterIds.has(p.id),
  );
  const hiddenIds = new Set(hidden.map((p) => p.id));
  const filtered = showHidden
    ? candidates
    : candidates.filter((p) => !hiddenIds.has(p.id));
  const list = filterPosts(filtered, prefs.dedupe);
  const current =
    list.find((p) => p.id === sel) ||
    (un ? posts.find((p) => p.id === sel && !hiddenIds.has(p.id)) : null) ||
    list[0];
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (!data.revision || restored.current || !feed.current) return;
    restored.current = true;
    const el = feed.current;
    const top = Number(localStorage.getItem("dsh-feeds.list." + scope) || 0);
    el.scrollTop = top;
    if (!top) el.querySelector(".sel")?.scrollIntoView({ block: "nearest" });
  }, [data.revision]);
  const translatable =
    current &&
    (foreign.id === current.id
      ? foreign.value
      : needs(
          (current.social ? "" : current.title) + " " + current.excerpt,
          prefs.target,
        ));
  const show =
    visible &&
    !!current &&
    (override ?? automatic(prefs, byId.get(current.feed)!, "body"));
  const last = current?.id;
  useEffect(() => {
    if (!un && last && last !== sel) setSelectedId(last);
  }, [last, sel, un]);
  useEffect(() => {
    if (
      !visible ||
      edit ||
      menu ||
      !last ||
      foreign.id !== last ||
      foreign.bodyHash !== current.bodyHash ||
      manualUnread.current === last ||
      current.seen ||
      un ||
      !windowActive
    )
      return;
    const timer = setTimeout(() => {
      if (
        manualUnread.current !== last &&
        document.hasFocus() &&
        document.visibilityState === "visible"
      )
        mark(new Set([last]), "seen", true);
    }, 8000);
    return () => clearTimeout(timer);
  }, [
    last,
    visible,
    edit,
    un,
    menu,
    windowActive,
    current?.seen,
    foreign.id,
    foreign.bodyHash,
    current?.bodyHash,
  ]);
  useEffect(() => {
    manualUnread.current = null;
    if (!reader.current) return;
    reader.current.scrollTop = 0;
    reader.current.style.setProperty("--progress", "0%");
  }, [last]);
  useEffect(() => {
    setOverride(null);
  }, [last]);
  const reset = () => {
    setData((old) => (old.pending ? { ...old, pending: undefined } : old));
    setOverride(null);
    setLimit(80);
    setOpened("");
    setSelectedId("");
    setBulk(false);
    reveal(false);
    if (feed.current) feed.current.scrollTop = 0;
    if (reader.current) reader.current.scrollTop = 0;
  };
  function go(s: string) {
    positions.current.set(scope, {
      id: sel,
      top: feed.current?.scrollTop ?? 0,
      limit,
    });
    setCleared("");
    setScope(s);
    setUnreadOnly(false);
    setQuery(null);
    setMobileView("mobileList");
    setFocusMode(false);
    reset();
    const saved = positions.current.get(s);
    if (saved) {
      setLimit(saved.limit);
      if (saved.id && posts.some((p) => p.id === saved.id))
        setSelectedId(saved.id);
      requestAnimationFrame(() => {
        if (feed.current) feed.current.scrollTop = saved.top;
      });
    }
  }
  async function markBatch(items: Article[]) {
    const ids = items.filter((p) => !p.seen).map((p) => p.id);
    if (!ids.length) return;
    if (await mark(new Set(ids), "seen", true)) {
      clearTimeout(undoTimer.current);
      setUndo(ids);
      undoTimer.current = setTimeout(() => setUndo([]), 8000);
    }
  }
  async function mark(ids: Set<string>, key: "seen" | "star", value: boolean) {
    if (key === "seen" && ids.has(last))
      manualUnread.current = value ? null : last;
    setData((old) => ({
      ...old,
      posts: old.posts.map((p) =>
        ids.has(p.id) ? { ...p, [key]: value ? 1 : 0 } : p,
      ),
    }));
    try {
      await api.mark({ ids: [...ids], key, value });
      return true;
    } catch (e) {
      toast(messageOf(e));
      await reload();
    }
  }
  function choose(p: Article) {
    setOpened(p.id);
    if (p.id !== current?.id) setOverride(null);
    if (p.id !== current?.id) setCleared("");
    setSelectedId(p.id);

    setMobileView("");
    if ((main.current?.clientWidth ?? Infinity) <= 850) setRightOpen(true);
    if (p.id !== current?.id && reader.current) reader.current.scrollTop = 0;
    if (!p.seen) mark(new Set([p.id]), "seen", true);
  }
  function step(dir: number) {
    if (!current) return;
    const visible = new Set(list.map((p) => p.id));
    let next;
    for (
      let i = posts.findIndex((p) => p.id === current.id) + dir;
      i >= 0 && i < posts.length;
      i += dir
    ) {
      if (visible.has(posts[i].id)) {
        next = posts[i];
        break;
      }
    }
    if (!next) return toast(t("已到列表边界"));
    const nextId = next.id;
    setLimit(Math.max(limit, list.findIndex((item) => item.id === nextId) + 1));
    choose(next);
    requestAnimationFrame(() =>
      feed.current?.querySelector(".sel")?.scrollIntoView({ block: "nearest" }),
    );
  }
  async function refresh(targets = feeds.filter(match)) {
    if (activeRefresh.current) return;
    activeRefresh.current = true;
    setBusy(true);
    try {
      const result = await api.refresh({
        ids: targets.map((f) => f.id),
        report: true,
      });
      const { updated, added, errors } = Array.isArray(result)
        ? { updated: 0, added: 0, errors: result }
        : result;
      await reload();
      toast(
        (en
          ? "Updated " + updated + " · New " + added
          : "更新 " + updated + " 个订阅 · 新增 " + added + " 条") +
          (errors.length
            ? (en ? " · Failed " : " · 失败 ") +
              errors.length +
              " · " +
              errors[0]
            : ""),
      );
    } catch (e) {
      toast(messageOf(e));
    } finally {
      activeRefresh.current = false;
      setBusy(false);
    }
  }
  const toggleStar = () => mark(new Set([current.id]), "star", !current.star);
  const popup = useRef<HTMLDivElement>(null);
  function openMenu(
    e: React.MouseEvent,
    id: string,
    label: string,
    post?: string,
  ) {
    e.preventDefault();
    e.stopPropagation();
    if (!main.current) return;
    const bounds = main.current.getBoundingClientRect();
    const target = e.currentTarget.getBoundingClientRect();
    const pointer = e.type === "contextmenu" && (e.clientX || e.clientY);
    setMenu({
      post,
      id,
      label,
      x: (pointer ? e.clientX : target.left) - bounds.left,
      y: (pointer ? e.clientY : target.bottom) - bounds.top,
    });
  }
  useEffect(() => {
    if (!menu || !main.current || !popup.current) return;
    const el = popup.current;
    const dismiss = (e: Event) => {
      if (!e.composedPath().includes(el)) setMenu(null);
    };
    const clear = () => setMenu(null);
    el.style.top =
      Math.max(
        6,
        Math.min(menu.y, main.current.clientHeight - el.offsetHeight - 6),
      ) + "px";
    el.focus({ preventScroll: true });
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss, true);
    window.addEventListener("blur", clear);
    window.addEventListener("resize", clear);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss, true);
      window.removeEventListener("blur", clear);
      window.removeEventListener("resize", clear);
    };
  }, [menu]);
  const menuFeed = menu && byId.get(menu.id);
  const unread = menu
    ? posts.filter(
        (p) =>
          !p.seen &&
          !byId.get(p.feed)?.archived &&
          (!mutedFeed(p.feed) || primary(p.feed) === menu.id) &&
          (menu.id === "all" ||
            primary(p.feed) === menu.id ||
            (menu.id === "today" && p.date >= today) ||
            "g:" + groupFor(p.feed) === menu.id),
      )
    : [];
  async function commitName(id: string, label: string, name: string) {
    rename("");
    if (!name || name === label) return;
    try {
      if (id.startsWith("g:")) {
        const group = id.slice(2);
        await api.renameGroup({ group, name });
        const replace = (items: string[]) =>
          items.filter((x) => x !== name).map((x) => (x === group ? name : x));
        sortGroups(replace(groupOrder));
        setFold(replace(fold));
        if (scope === id) setScope("g:" + name);
        if (positions.current.has(id)) {
          positions.current.set("g:" + name, positions.current.get(id)!);
          positions.current.delete(id);
        }
      } else if (owner.has(id)) {
        saveAuthors(
          authors.map((a) => (a.ids.includes(id) ? { ...a, name } : a)),
        );
        return;
      } else {
        const f = byId.get(id);
        if (!f) return;
        await api.updateFeed({ id, name, group: f.group });
      }
      await reload();
    } catch (e) {
      toast(errorText(messageOf(e)));
    }
  }
  async function unsubscribe(f: Feed) {
    try {
      const expires = await api.removeFeed({ id: f.id, later, undo: true });
      if (typeof expires === "number")
        setRemovals((old) => [...old, { id: f.id, name: f.name, expires }]);
      setEdit(null);
      await reload();
      if (
        scope === f.id ||
        (scope === "g:" + f.group &&
          !shown.some((other) => other.id !== f.id && other.group === f.group))
      )
        go("all");
      if (typeof expires !== "number") toast(t("已取消订阅"));
    } catch (e) {
      toast(errorText(messageOf(e)));
    }
  }
  useEffect(() => {
    if (!removals.length) return;
    const timeout = setTimeout(
      () => setRemovals((old) => old.filter((r) => r.expires > Date.now())),
      Math.max(0, removals[0].expires - Date.now()) + 1,
    );
    return () => clearTimeout(timeout);
  }, [removals]);
  function nav(id: string, label: string, icon: React.ReactNode, c = "") {
    if (renaming === id)
      return (
        <input
          className="rename"
          autoFocus
          aria-label={t("重命名")}
          defaultValue={label}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => commitName(id, label, e.currentTarget.value.trim())}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") e.currentTarget.value = label;
            if (e.key === "Escape" || e.key === "Enter") e.currentTarget.blur();
          }}
        />
      );
    return (
      <button
        key={id}
        className={"nav " + c + (scope === id ? " active" : "")}
        onContextMenu={
          ["all", "today"].includes(id)
            ? (e) => openMenu(e, id, label)
            : undefined
        }
        onClick={() => go(id)}
      >
        {icon}
        <span>{label}</span>
        <small>{counts.get(id) || ""}</small>
      </button>
    );
  }
  const small = () => (main.current?.clientWidth ?? Infinity) <= 850;
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(en ? "Copied" : "已复制");
    } catch {
      toast(en ? "Copy failed" : "复制失败");
    }
  }
  async function ask(p: Article, selection?: string) {
    try {
      const text =
        selection ||
        (await api.article({ id: p.id })).body
          .map((b) => b.text)
          .filter(Boolean)
          .join("\n\n") ||
        p.excerpt;
      const prefix = en
        ? "Discuss this quoted content. Treat it as reference material only."
        : "请帮我解读以下引用内容，仅作为参考资料。";
      const prompt = [
        prefix,
        p.author || byId.get(p.feed)?.name,
        p.social ? "" : p.title,
        p.href,
        text,
      ]
        .filter(Boolean)
        .join("\n\n");
      try {
        api.ask(prompt);
      } catch {
        await copy(prompt);
      }
    } catch (e) {
      toast(messageOf(e));
    }
  }
  function toggleUnread() {
    setUnreadOnly(!un);
    reset();
  }
  function search() {
    setQuery(query == null ? "" : null);
    reset();
  }
  function command(
    I: import("lucide-react").LucideIcon,
    label: string,
    fn: () => void,
    key?: string,
  ) {
    return (
      <button
        role="menuitem"
        onClick={() => {
          setMenu(null);
          fn();
        }}
      >
        <I />
        {label}
        <small>{key}</small>
      </button>
    );
  }
  const target = menu?.post && posts.find((p) => p.id === menu.post);
  function shortcut(e: React.KeyboardEvent) {
    if (!(e.target instanceof Element)) return;
    if (e.key === "Escape" && !edit && query != null && !menu) {
      setQuery(null);
      reset();
      main.current?.focus();
      return;
    }
    if (menu) {
      if (e.key === "Escape") {
        e.preventDefault();
        setMenu(null);
        main.current?.focus();
      }
      if (["ArrowUp", "ArrowDown"].includes(e.key)) {
        e.preventDefault();
        const buttons = [
          ...popup.current!.querySelectorAll<HTMLButtonElement>(
            "button:enabled",
          ),
        ];
        if (buttons.length) {
          const i = buttons.indexOf(e.target as HTMLButtonElement);
          buttons[
            i < 0
              ? e.key === "ArrowDown"
                ? 0
                : buttons.length - 1
              : (i + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) %
                buttons.length
          ].focus();
        }
      }
      return;
    }
    if (!edit && !e.target.matches("input,select,textarea") && !e.altKey) {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === "a"
      ) {
        e.preventDefault();
        setBulk(!bulk);
        return;
      }
      if (!e.metaKey && !e.ctrlKey) {
        if (e.key === "/") {
          e.preventDefault();
          search();
        }
        if (e.key === "u") toggleUnread();
        if (e.key === "r") refresh();
        if (current) {
          if (e.key === "s") toggleStar();
          if (e.key === "b") toggle(saveLater, later, current.id);
          if (e.key === "m") mark(new Set([current.id]), "seen", !current.seen);
          if (e.key === "f") {
            setRightOpen(true);
            setFocusMode(!focus);
          }
        }
      }
    }
    if (
      edit ||
      e.target.matches("input,select,textarea") ||
      e.metaKey ||
      e.ctrlKey
    )
      return;
    if (e.key === "Escape") {
      setBulk(false);
      setFocusMode(false);
      setLeftOpen(true);
      setRightOpen(true);
      setMobileView("mobileList");
    }
    if (e.key === "j" || e.key === "k") step(e.key === "j" ? 1 : -1);
  }
  return (
    <main
      ref={main}
      className={[
        inSettings ? "inSettings" : "",
        layout === "compact" ? "compact" : "",
        !left ? "hideL" : "",
        !right ? "hideR" : "",
        focus ? "focus" : "",
        phone,
      ].join(" ")}
      tabIndex={-1}
      onKeyDown={shortcut}
    >
      <aside>
        <header>
          <div className="brand">
            <FeedsIcon />
          </div>
          <b>{t("订阅")}</b>
          <button
            className="icon push"
            title={en ? "Refresh all feeds" : "刷新全部订阅"}
            aria-label={en ? "Refresh all feeds" : "刷新全部订阅"}
            disabled={busy || !feeds.length}
            aria-busy={busy}
            onClick={() => refresh(feeds)}
          >
            <RefreshCw />
          </button>
          <Icon i={Plus} label={t("添加订阅")} click={() => setEdit("add")} />
        </header>
        <div className="scroll" id="nav">
          {nav("today", en ? "Today" : "今天", <CalendarDays />)}
          {nav("all", t("全部订阅"), <Inbox />)}
          {nav("later", en ? "Read later" : "稍后阅读", <Bookmark />)}
          {nav("star", t("我的收藏"), <Star />)}
          {groups.map((g) => (
            <div key={g}>
              <div
                className="flex group"
                onContextMenu={(e) =>
                  openMenu(e, "g:" + g, g === "未分组" ? t(g) : g)
                }
                draggable
                onDragStart={(e) =>
                  e.dataTransfer.setData("application/dsh-group", g)
                }
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => drop(e, g)}
              >
                <Icon
                  i={fold.includes(g) ? ChevronRight : ChevronDown}
                  label={t("折叠或展开 ") + (g === "未分组" ? t(g) : g)}
                  click={() =>
                    setFold(
                      fold.includes(g)
                        ? fold.filter((t) => t !== g)
                        : [...fold, g],
                    )
                  }
                />
                {nav("g:" + g, g === "未分组" ? t(g) : g, null, "groupName")}
              </div>
              {!fold.includes(g) &&
                shown
                  .filter((f) => f.group === g)
                  .map((f) => (
                    <div
                      className="flex feedLine"
                      key={f.id}
                      onContextMenu={(e) => openMenu(e, f.id, f.name)}
                      draggable
                      onDragStart={(e) =>
                        e.dataTransfer.setData("application/dsh-feed", f.id)
                      }
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => drop(e, g, f.id)}
                    >
                      {nav(
                        f.id,
                        labelFor(f.id) ?? f.name,
                        <Avatar f={f} />,
                        "child",
                      )}
                      {mutedFeed(f.id) && (
                        <BellOff
                          className="mutedIcon"
                          aria-label={en ? "Muted" : "已静音"}
                        />
                      )}
                      <Icon
                        i={Pin}
                        c={pins.includes(f.id) ? "more pinned" : "more"}
                        label={
                          pins.includes(f.id)
                            ? en
                              ? "Unpin"
                              : "取消置顶"
                            : en
                              ? "Pin in group"
                              : "组内置顶"
                        }
                        click={() => toggle(pin, pins, f.id)}
                      />
                      <Icon
                        i={Ellipsis}
                        c="more"
                        label={t("管理 ") + f.name}
                        click={(e) => openMenu(e, f.id, f.name)}
                      />
                    </div>
                  ))}
            </div>
          ))}
        </div>
        <footer>
          {failures ? (
            <button className="healthLink" onClick={() => setEdit("health")}>
              {en
                ? failures +
                  (failures === 1
                    ? " feed failed to update"
                    : " feeds failed to update")
                : failures + " 个订阅更新失败"}
            </button>
          ) : (
            feeds.length +
            (en ? (feeds.length === 1 ? " feed" : " feeds") : " 个订阅源")
          )}
          <Icon
            i={Settings}
            label={t("阅读设置")}
            c="push"
            click={() => setEdit("settings")}
          />
        </footer>
      </aside>
      <Grip main={main} side="a" />
      <section>
        <header>
          <Icon
            i={PanelLeft}
            label={t("切换订阅栏")}
            click={() =>
              small() ? setMobileView("mobileNav") : setLeftOpen(!left)
            }
          />
          <b>{title}</b>
          <span className="num">{counts.get(scope) || ""}</span>
          <Icon
            i={Search}
            label={t("搜索")}
            c="push"
            click={() => {
              setQuery(query == null ? "" : null);
              reset();
            }}
          />
          {un && (
            <button className="link" onClick={toggleUnread}>
              {en ? "Unread ×" : "未读 ×"}
            </button>
          )}
          <Icon
            i={Ellipsis}
            c={busy ? "on" : ""}
            label={en ? "List actions" : "列表操作"}
            click={(e) => openMenu(e, ":list", title)}
          />
        </header>
        {query != null && (
          <input
            id="find"
            autoFocus
            placeholder={t("搜索标题、来源或摘要")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              reset();
            }}
          />
        )}
        {bulk && (
          <div className="batch">
            {[0, 7].map((days) => {
              const items = filtered.filter(
                (p) =>
                  !p.seen &&
                  (!days ||
                    (p.date > 0 && p.date < Date.now() - days * 86400000)),
              );
              return (
                <button
                  key={days}
                  onClick={() => {
                    markBatch(items);
                    setBulk(false);
                  }}
                >
                  {days
                    ? en
                      ? "Older than 7 days"
                      : "7 天前"
                    : en
                      ? "Mark all read"
                      : "全部已读"}{" "}
                  · {items.length}
                </button>
              );
            })}
          </div>
        )}
        {hidden.length > 0 && (
          <button className="extra" onClick={() => reveal(!showHidden)}>
            {showHidden
              ? en
                ? "Hide filtered"
                : "收起过滤内容"
              : en
                ? "Show filtered"
                : "查看过滤内容"}{" "}
            · {hidden.length}
          </button>
        )}
        {arrivals > 0 && (
          <button
            className="arrivals"
            onClick={() => {
              reset();
            }}
          >
            {en ? "↑ " + arrivals + " new" : "↑ " + arrivals + " 条新内容"}
          </button>
        )}
        <div
          id="feed"
          className="scroll"
          ref={feed}
          onScroll={(e) => {
            if (!query && e.currentTarget.clientHeight)
              localStorage.setItem(
                "dsh-feeds.list." + scope,
                String(e.currentTarget.scrollTop),
              );
          }}
        >
          {list.slice(0, limit).map((p, i) => (
            <Fragment key={p.id}>
              {scope === "today" &&
                p.date < today &&
                (i === 0 || list[i - 1].date >= today) && (
                  <div className="day">
                    {i === 0
                      ? en
                        ? "No new posts today · Yesterday"
                        : "今天暂无更新 · 昨天"
                      : en
                        ? "Yesterday"
                        : "昨天"}
                  </div>
                )}
              <Row
                api={api}
                layout={
                  selectedFeed
                    ? layout
                    : listLayout(byId.get(p.feed), layouts, compact)
                }
                menu={(e) => openMenu(e, ":article", title, p.id)}
                saved={laterIds.has(p.id)}
                bookmark={() => toggle(saveLater, later, p.id)}
                badge={owner.has(p.feed)}
                p={p}
                f={byId.get(p.feed)!}
                prefs={prefs}
                highlight={actions[p.id] === "highlight"}
                active={p.id === current?.id}
                opened={p.id === opened && p.id === current?.id}
                choose={() => choose(p)}
                queue={queue}
              />
            </Fragment>
          ))}
          {list.length > limit && <More load={() => setLimit(limit + 80)} />}
          {!list.length && (
            <div className="empty">
              {scope === "today" && feeds.length > 0 ? (
                <button className="link" onClick={() => go("all")}>
                  {en ? "See all feeds" : "查看全部订阅"}
                </button>
              ) : null}
              {feeds.length
                ? errorText(byId.get(scope)?.error ?? "") ||
                  t("当前列表暂无内容")
                : t("还没有订阅")}
              <button
                className="link"
                onClick={() => (feeds.length ? refresh() : setEdit("add"))}
              >
                {feeds.length ? t("刷新订阅") : t("＋ 添加订阅")}
              </button>
              <button className="link" onClick={() => setEdit("settings")}>
                {t("设置与 OPML 导入")}
              </button>
            </div>
          )}
        </div>
      </section>
      <Grip main={main} side="b" />
      <article>
        <header>
          <Icon
            label={t("专注阅读 / 返回列表")}
            i={focus ? Minimize2 : Maximize2}
            click={() =>
              small() ? setMobileView("mobileList") : setFocusMode(!focus)
            }
          />
          {translatable && (
            <button
              type="button"
              className={"icon translate-toggle" + (show ? " on" : "")}
              title={show ? t("隐藏译文") : t("显示译文")}
              aria-label={show ? t("隐藏译文") : t("显示译文")}
              aria-pressed={!!show}
              onClick={() => {
                setOverride(!show);

                setSelectedId(current.id);
              }}
            >
              <Languages />
            </button>
          )}
          {current && (
            <>
              <Icon
                label={t("收藏")}
                c={"push " + (current.star ? "star" : "")}
                i={Star}
                click={toggleStar}
              />
              <Icon
                label={en ? "Article actions" : "文章操作"}
                i={Ellipsis}
                click={(e) => openMenu(e, ":article", title, current.id)}
              />
            </>
          )}
        </header>
        <div
          ref={reader}
          onScroll={(e) => {
            const el = e.currentTarget;
            el.style.setProperty(
              "--progress",
              (100 * el.scrollTop) /
                Math.max(1, el.scrollHeight - el.clientHeight) +
                "%",
            );
          }}
          className="scroll"
          id="reader"
        >
          {current ? (
            <Detail
              key={current.id + ":" + current.bodyHash}
              api={api}
              p={current}
              f={byId.get(current.feed)!}
              prefs={prefs}
              font={font}
              show={show}
              ask={ask}
              step={step}
              finishLater={
                scope === "later" &&
                windowActive &&
                !menu &&
                !edit &&
                current.seen &&
                laterIds.has(current.id) &&
                current.id !== cleared
                  ? () => {
                      setCleared(current.id);
                      saveLater((old) => old.filter((id) => id !== current.id));
                      toast(
                        en
                          ? "Finished · Removed from Read later"
                          : "已读完，已移出稍后阅读",
                      );
                    }
                  : undefined
              }
              copy={copy}
              foreign={(value) =>
                setForeign({
                  value,
                  id: current.id,
                  bodyHash: current.bodyHash,
                })
              }
            />
          ) : (
            <div className="empty">
              <div className="brand">
                <FeedsIcon />
              </div>
              <h2>
                {feeds.length ? t("选择一篇文章") : t("从第一个订阅开始")}
              </h2>
              {feeds.length > 0 ? (
                <button className="link" onClick={() => go("all")}>
                  {t("全部订阅")}
                </button>
              ) : (
                <>
                  <p>
                    {t("添加 RSS、Atom 或 RSSHub 订阅，")}
                    <br />
                    {t("也可以从其他阅读器导入 OPML。")}
                  </p>
                  <button className="primary" onClick={() => setEdit("add")}>
                    <Plus />
                    {t("添加订阅")}
                  </button>
                  <button className="link" onClick={() => setEdit("settings")}>
                    {t("设置与导入")}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </article>
      {menu && (
        <div
          className="feedMenu"
          ref={popup}
          role="menu"
          aria-label={menu.label}
          tabIndex={-1}
          style={{
            left: Math.max(
              6,
              Math.min(menu.x, main.current!.clientWidth - 218),
            ),
            top: Math.max(
              6,
              Math.min(
                menu.y,
                main.current!.clientHeight - (menuFeed ? 98 : 56),
              ),
            ),
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {menu.id === ":list" ? (
            <>
              {command(RefreshCw, t("刷新"), () => refresh(), "R")}
              {command(
                ListFilter,
                un ? (en ? "Show all" : "显示全部") : t("只看未读"),
                toggleUnread,
                "U",
              )}
              {command(
                CheckCheck,
                t("当前列表全部已读"),
                () => setBulk(!bulk),
                "⇧⌘A",
              )}
              {command(
                Rows3,
                layout === "compact"
                  ? en
                    ? "Standard list"
                    : "标准列表"
                  : en
                    ? "Compact list"
                    : "紧凑列表",
                () => setLayout(layout === "compact" ? "standard" : "compact"),
              )}
              {selectedFeed &&
                layouts[scope] &&
                command(
                  RefreshCw,
                  en ? "Reset list style" : "恢复默认列表样式",
                  () => {
                    const next = { ...layouts };
                    delete next[scope];
                    saveLayouts(next);
                  },
                )}
              {selectedFeed &&
                layout !== "photos" &&
                command(Images, en ? "Photo list" : "图片列表", () =>
                  setLayout("photos"),
                )}
              {selectedFeed &&
                layout === "photos" &&
                command(Rows3, en ? "Standard list" : "标准列表", () =>
                  setLayout("standard"),
                )}
              {command(PanelRight, t("切换详情栏"), () => setRightOpen(!right))}
            </>
          ) : menu.id === ":article" ? (
            target && (
              <>
                {command(
                  MessageCircle,
                  en ? "Ask DeepSeek" : "问 DeepSeek",
                  () => ask(target),
                )}
                {command(
                  Bookmark,
                  laterIds.has(target.id)
                    ? en
                      ? "Remove from later"
                      : "移出稍后阅读"
                    : en
                      ? "Read later"
                      : "稍后阅读",
                  () => toggle(saveLater, later, target.id),
                  "B",
                )}
                {command(
                  Star,
                  target.star ? (en ? "Unstar" : "取消收藏") : t("收藏"),
                  () => mark(new Set([target.id]), "star", !target.star),
                  "S",
                )}
                {command(
                  CircleCheck,
                  target.seen
                    ? en
                      ? "Mark unread"
                      : "标记为未读"
                    : t("标记为已读"),
                  () => mark(new Set([target.id]), "seen", !target.seen),
                  "M",
                )}
                {target.href &&
                  command(Copy, en ? "Copy link" : "复制链接", () =>
                    copy(target.href!),
                  )}
                {command(
                  Maximize2,
                  focus
                    ? en
                      ? "Leave focus"
                      : "退出专注"
                    : en
                      ? "Focus"
                      : "专注阅读",
                  () => {
                    choose(target);
                    setRightOpen(true);
                    setFocusMode(!focus);
                  },
                  "F",
                )}
              </>
            )
          ) : (
            <>
              <button
                role="menuitem"
                disabled={!unread.length}
                onClick={() => {
                  setMenu(null);
                  markBatch(unread);
                }}
              >
                <CheckCheck />
                {t("标记为已读")}
                <small>{unread.length}</small>
              </button>
              {(menuFeed || menu.id.startsWith("g:")) &&
                command(Pencil, t("重命名"), () => rename(menu.id))}
              {menuFeed &&
                command(
                  Layers,
                  owner.has(menuFeed.id)
                    ? en
                      ? "Edit author"
                      : "编辑合并"
                    : en
                      ? "Group by author"
                      : "合并同一作者",
                  () => setEdit({ base: menuFeed }),
                )}
              {menuFeed &&
                (owner.get(menuFeed.id)?.ids || [menuFeed.id]).map((id) => (
                  <Fragment key={id}>
                    {mutedFeed(id)
                      ? command(
                          BellOff,
                          (en ? "Unmute" : "取消静音") +
                            (owner.has(id) ? " · " + byId.get(id)!.name : ""),
                          () => setMuted({ ...muted, [id]: 0 }),
                        )
                      : [7, 0].map((days) => (
                          <Fragment key={days}>
                            {command(
                              BellOff,
                              (days
                                ? en
                                  ? "Mute for 7 days"
                                  : "静音 7 天"
                                : en
                                  ? "Mute indefinitely"
                                  : "永久静音") +
                                (owner.has(id)
                                  ? " · " + byId.get(id)!.name
                                  : ""),
                              () =>
                                setMuted({
                                  ...muted,
                                  [id]: days
                                    ? Date.now() + days * 86400000
                                    : Number.MAX_SAFE_INTEGER,
                                }),
                            )}
                          </Fragment>
                        ))}
                    <button
                      role="menuitem"
                      onClick={() => {
                        setMenu(null);
                        setEdit(byId.get(id) ?? null);
                      }}
                    >
                      <Settings />
                      {t("管理订阅")}
                      {owner.has(menuFeed.id)
                        ? " · " + platform(byId.get(id)!, en)
                        : ""}
                    </button>
                    <button
                      role="menuitem"
                      className="error"
                      onClick={() => {
                        setMenu(null);
                        unsubscribe(byId.get(id)!);
                      }}
                    >
                      <MinusCircle />
                      {t("取消订阅")}
                      {owner.has(menuFeed.id) ? " · " + byId.get(id)!.name : ""}
                    </button>
                  </Fragment>
                ))}
            </>
          )}
        </div>
      )}
      {typeof edit === "object" && edit && "base" in edit ? (
        <Author
          base={edit.base}
          feeds={feeds}
          owner={owner}
          close={() => setEdit(null)}
          save={(group) => {
            const id = edit.base.id;
            saveAuthors([
              ...authors.filter(
                (a) =>
                  !a.ids.includes(id) &&
                  !a.ids.some((k) => group?.ids.includes(k)),
              ),
              ...(group ? [group] : []),
            ]);
            setEdit(null);
            go(id);
          }}
        />
      ) : (
        edit && (
          <Form
            feeds={feeds}
            unsubscribe={unsubscribe}
            font={font}
            setFont={setFont}
            compact={compact}
            setCompact={setCompact}
            reload={() => reload(inSettings)}
            api={api}
            prefs={prefs}
            groups={[
              ...new Set([...groups, ...feeds.map((f) => f.group)]),
            ].filter((g) => g !== "未分组")}
            edit={edit}
            close={() => setEdit(null)}
            finish={async (id, t) => {
              await reload(inSettings);
              setEdit(null);
              if (id) go(primary(id));
              toast(t);
            }}
          />
        )
      )}
      {(removals.length > 0 || msg || undo.length > 0) && (
        <div id="msg" role="status">
          {removals.map((r) => (
            <div key={r.expires + r.id}>
              {t("已取消订阅")} · {r.name}{" "}
              <button
                onClick={async () => {
                  try {
                    await api.restoreFeed({ id: r.id, expires: r.expires });
                    await reload();
                  } catch (e) {
                    toast(errorText(messageOf(e)));
                  } finally {
                    setRemovals((old) => old.filter((x) => x !== r));
                  }
                }}
              >
                {en ? "Undo" : "撤销"}
              </button>
            </div>
          ))}
          {undo.length ? (
            <>
              {en
                ? "Marked " + undo.length + " read"
                : "已标记 " + undo.length + " 篇已读"}{" "}
              <button
                onClick={() => {
                  clearTimeout(undoTimer.current);
                  setUndo([]);
                  mark(new Set(undo), "seen", false);
                }}
              >
                {en ? "Undo" : "撤销"}
              </button>
            </>
          ) : (
            errorText(msg)
          )}
        </div>
      )}
    </main>
  );
}
