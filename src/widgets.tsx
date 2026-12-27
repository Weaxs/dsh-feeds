import { packageName } from "./platform.ts";
import type {
  Feed,
  Article,
  Block,
  Item,
  Preferences,
  ReaderApi,
} from "./types.ts";
import { type ComponentProps, useEffect, useState, useRef } from "react";
import { weiboPhoto } from "./common.ts";
import { translateVisible } from "./translation.ts";
import { links } from "./reading.ts";
import { useCopy, messageOf } from "./i18n.ts";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
export function Linked({
  text,
  anchors = [],
}: {
  text: string;
  anchors?: Block["anchors"];
}) {
  if (anchors.length) {
    const nodes = [];
    let cursor = 0;
    for (const { label, url } of anchors) {
      const index = text.indexOf(label, cursor);
      if (!label || index < 0 || !/^https?:\/\//i.test(url)) continue;
      nodes.push(
        <Linked key={"text" + index} text={text.slice(cursor, index)} />,
        <a key={index} href={url} target="_blank" rel="noopener noreferrer">
          {label}
        </a>,
      );
      cursor = index + label.length;
    }
    return (
      <>
        {nodes}
        <Linked text={text.slice(cursor)} />
      </>
    );
  }
  const out = [];
  let start = 0;
  for (const match of text.matchAll(links)) {
    const label = match[0].replace(/[.,，。；!?）)]+$/, "");
    out.push(text.slice(start, match.index));
    const href = /^https?:\/\//i.test(label) ? label : "https://" + label;
    out.push(
      label.endsWith("…") || match[0].endsWith("...") ? (
        label
      ) : (
        <a
          key={match.index}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
        >
          {label}
        </a>
      ),
    );
    start = match.index + label.length;
  }
  return (
    <>
      {out}
      {text.slice(start)}
    </>
  );
}
type PhotoProps = ComponentProps<"img"> & { src: string };
export function Photo({ api, src, ...props }: PhotoProps & { api: ReaderApi }) {
  const load = weiboPhoto(src) ? api.weiboImage : api.image;
  if (!load || src.startsWith("data:"))
    return <img {...props} src={src} />;
  return <RemotePhoto key={src} load={load} src={src} {...props} />;
}
const pendingPhotos = new Map<string, Promise<string>>();
function RemotePhoto({
  load,
  src,
  ...props
}: PhotoProps & { load: ReaderApi["weiboImage"] }) {
  const ref = useRef<HTMLImageElement>(null);
  const [data, setData] = useState<string>();
  useEffect(() => {
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting) || !active) return;
        observer.disconnect();
        let job = pendingPhotos.get(src);
        if (!job) {
          job = load({ url: src })
            .catch(() => "")
            .finally(() => pendingPhotos.delete(src));
          pendingPhotos.set(src, job);
        }
        job.then((value) => {
          if (active) setData(value);
        });
      },
      { rootMargin: "200px" },
    );
    observer.observe(ref.current!);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [load, src]);
  return <img {...props} ref={ref} src={data === "" ? "data:," : data} />;
}
export function Gallery({
  api,
  images,
  index,
  set,
}: {
  api: ReaderApi;
  images: string[];
  index: number;
  set: (index: number | null) => void;
}) {
  const { t, en } = useCopy();
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const [expanded, expand] = useState(false);
  const [failed, fail] = useState(false);
  const touch = useRef<number | null>(null);
  const move = (n: number) => {
    expand(false);
    fail(false);
    set((index + n + images.length) % images.length);
  };
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (["ArrowLeft", "ArrowRight", "Escape"].includes(e.key)) {
        e.stopPropagation();
        e.preventDefault();
      }
      if (e.key === "Escape") {
        set(null);
      }
      if (e.key === "ArrowRight") move(1);
      if (e.key === "ArrowLeft") move(-1);
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [index]);
  return (
    <dialog
      ref={modal}
      className="overlay gallery"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={() => set(null)}
      onClick={() => set(null)}
    >
      <button aria-label={t("关闭")} className="exit">
        <X />
      </button>
      {images.length > 1 && (
        <button
          aria-label={t("上一张")}
          onClick={(e) => {
            e.stopPropagation();
            move(-1);
          }}
        >
          <ChevronLeft />
        </button>
      )}
      <span className="photoCount">
        {index + 1} / {images.length}
      </span>
      <div
        key={index}
        className={"photoViewport" + (expanded ? " expanded" : "")}
        onTouchStart={(e) => {
          touch.current = e.touches.length === 1 ? e.touches[0].clientX : null;
        }}
        onTouchEnd={(e) => {
          if (!expanded && touch.current !== null && images.length > 1) {
            const dx = e.changedTouches[0].clientX - touch.current;
            if (Math.abs(dx) > 55) move(dx < 0 ? 1 : -1);
          }
          touch.current = null;
        }}
      >
        {failed ? (
          <span>{en ? "Image unavailable" : "图片不可用"}</span>
        ) : (
          <Photo
            api={api}
            src={images[index]}
            referrerPolicy="no-referrer"
            alt={(en ? "Photo " : "图片 ") + (index + 1)}
            onError={() => fail(true)}
            onClick={(e) => {
              e.stopPropagation();
              expand(!expanded);
            }}
          />
        )}
      </div>
      {!failed && (
        <button
          className="zoomPhoto"
          onClick={(e) => {
            e.stopPropagation();
            expand(!expanded);
          }}
        >
          {expanded ? (en ? "Fit" : "适应窗口") : en ? "Expand" : "展开大图"}
        </button>
      )}
      {images.length > 1 && (
        <button
          aria-label={t("下一张")}
          onClick={(e) => {
            e.stopPropagation();
            move(1);
          }}
        >
          <ChevronRight />
        </button>
      )}
    </dialog>
  );
}
// Virtualize groups of variable-height rows while keeping keyboard selection mounted.
function TimelinePage({
  active,
  count,
  children,
}: {
  active: boolean;
  count: number;
  children: () => React.ReactNode;
}) {
  const node = useRef<HTMLDivElement>(null);
  const height = useRef(0);
  const [near, setNear] = useState(active);
  useEffect(() => {
    if (active) {
      setNear(true);
      return;
    }
    const el = node.current!;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting && el.childElementCount && el.offsetHeight)
          height.current = el.offsetHeight;
        setNear(entry.isIntersecting);
      },
      { root: el.parentElement, rootMargin: "800px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [active]);
  const render = active || near;
  return (
    <div
      ref={node}
      style={render ? undefined : { height: height.current || count * 115 }}
    >
      {render && children()}
    </div>
  );
}
export function TimelineRows({
  items,
  selected,
  anchor,
  children,
}: {
  items: Article[];
  anchor?: string;
  selected?: string;
  children: (p: Article, i: number) => React.ReactNode;
}) {
  const pages = [];
  for (let start = 0; start < items.length; start += 80) {
    const rows = items.slice(start, start + 80);
    pages.push(
      <TimelinePage
        key={start}
        count={rows.length}
        active={
          items.length <= 80 ||
          rows.some((p) => p.id === selected || p.id === anchor)
        }
      >
        {() => rows.map((p, i) => children(p, start + i))}
      </TimelinePage>,
    );
  }
  return pages;
}
export function More({ load }: { load: () => void }) {
  const node = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!node.current) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) load();
      },
      { root: node.current.parentElement, rootMargin: "240px" },
    );
    io.observe(node.current);
    return () => io.disconnect();
  }, [load]);
  return <div ref={node} style={{ height: 1 }} />;
}
export function usePosition(id: string, ready: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ready) return;
    const el = ref.current?.parentElement;
    if (!el || !ref.current) return;
    const key = packageName + ".pos." + id;
    let target = Number(localStorage.getItem(key)) || 0;
    const restore = () => {
      if (target) el.scrollTop = target;
    };
    const observer = new ResizeObserver(restore);
    observer.observe(ref.current);
    el.scrollTop = target;
    function user() {
      target = 0;
      observer.disconnect();
    }
    const save = () => {
      if (!target || el.scrollTop >= target - 1)
        localStorage.setItem(key, String(el.scrollTop));
    };
    const events = ["pointerdown", "wheel", "touchstart", "keydown"];
    events.forEach((n) => el.addEventListener(n, user));
    el.addEventListener("scroll", save);
    return () => {
      observer.disconnect();
      events.forEach((n) => el.removeEventListener(n, user));
      el.removeEventListener("scroll", save);
    };
  }, [id, ready]);
  return ref;
}
export function usePref<T>(key: string, fallback: T) {
  const [v, set] = useState<T>(() => {
    try {
      return (
        JSON.parse(localStorage.getItem(packageName + "." + key) ?? "null") ??
        fallback
      );
    } catch {
      return fallback;
    }
  });
  useEffect(() => {
    localStorage.setItem(packageName + "." + key, JSON.stringify(v));
  }, [v]);
  return [v, set] as const;
}
export function useRules(
  api: ReaderApi,
  ruleScope: string,
  items: Article[],
  toast: (message: string) => void,
  feeds: ReadonlyMap<string, Feed>,
  revision?: string,
): Record<string, string> {
  const [decisions, set] = useState<
    Record<string, { input: string; action: string }>
  >({});
  const inputs = new Map<string, string>();
  const actions: Record<string, string> = {};
  if (ruleScope)
    for (const p of items) {
      const input = JSON.stringify([
        ruleScope,
        feeds.get(p.feed)?.name,
        p.title,
        p.excerpt,
      ]);
      inputs.set(p.id, input);
      if (decisions[p.id]?.input === input)
        actions[p.id] = decisions[p.id].action;
    }
  const ids = [...inputs.keys()];
  useEffect(() => {
    if (!ruleScope) return;
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    async function run(left: string[]) {
      try {
        const result = await api.classify({ ids: left });
        if (!live) return;
        set((old) => {
          const next: typeof old = {};
          for (const id of ids)
            if (old[id]?.input === inputs.get(id)) next[id] = old[id];
          for (const [id, action] of Object.entries(result)) {
            const input = inputs.get(id);
            if (input) next[id] = { input, action };
          }
          return next;
        });
        const next = left.filter((id) => !result[id]);
        if (next.length && next.length < left.length)
          timer = setTimeout(() => run(next), 500);
      } catch (e) {
        if (live) toast(messageOf(e));
      }
    }
    if (ids.length) timer = setTimeout(() => run(ids), 850);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [ruleScope, ids.join(","), revision]);
  return actions;
}

// Send only the paragraphs still on screen after the reading delay.
export function useVisibleTranslation(
  api: ReaderApi,
  root: React.RefObject<HTMLDivElement | null>,
  data: Item | undefined,
  parts: { lines: string[]; start: number }[],
  show: boolean,
  prefs: Partial<Preferences>,
) {
  const [lines, setLines] = useState<string[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const retry = useRef<(i: number) => void>(() => {});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setBusy(false);
    setLines([]);
    setErrors([]);
    if (!data || !show) return;
    const page = root.current;
    if (!page) return;
    let stopped = false,
      running = false,
      timer: ReturnType<typeof setTimeout>;
    const visible = new Set(),
      translated: string[] = [],
      failures: string[] = [];
    retry.current = (i) => {
      delete translated[i];
      delete failures[i];
      setErrors(failures.slice());
      schedule();
    };
    function schedule() {
      clearTimeout(timer);
      if (!document.hidden && !stopped && visible.size)
        timer = setTimeout(run, 500);
    }
    const run = async () => {
      if (stopped || running || document.hidden) return;
      const index = parts.findIndex((part) =>
        part.lines.some(
          (line, i) =>
            line &&
            visible.has(part.start + i) &&
            translated[part.start + i] === undefined,
        ),
      );
      if (index < 0) return;
      const part = parts[index];
      const offsets = part.lines.flatMap((line, i) =>
        line &&
        visible.has(part.start + i) &&
        translated[part.start + i] === undefined
          ? [i]
          : [],
      );
      running = true;
      setBusy(true);
      try {
        const result = await translateVisible(
          api,
          {
            id: data.id,
            full: true,
            part: index,
            bodyHash: data.bodyHash,
            offsets,
          },
          (i) => !stopped && !document.hidden && visible.has(part.start + i),
        );
        if (stopped) return;
        for (const i of offsets) {
          translated[part.start + i] = result.lines[i];
          failures[part.start + i] = result.errors[i];
        }
        setLines(translated.slice());
        setErrors(failures.slice());
        schedule();
      } finally {
        running = false;
        if (!stopped) setBusy(false);
      }
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const i = e.target.hasAttribute("data-block")
            ? Number(e.target.getAttribute("data-block")) + 1
            : 0;
          if (e.isIntersecting) visible.add(i);
          else visible.delete(i);
        }
        schedule();
      },
      { root: page.parentElement },
    );
    for (const el of page.querySelectorAll(".headline,.paragraph"))
      observer.observe(el);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      stopped = true;
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [
    data,
    parts,
    show,
    prefs.target,
    prefs.cache,
    root,
    prefs.model?.provider,
    prefs.model?.model,
  ]);
  return [
    show ? lines : null,
    busy,
    show ? errors : [],
    (i: number) => retry.current(i),
  ] as const;
}
