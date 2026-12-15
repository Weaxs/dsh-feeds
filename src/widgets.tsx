import type { Article, Block, Item, Preferences, ReaderApi } from "./types.ts";
import { useEffect, useState, useRef } from "react";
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
export function Gallery({
  images,
  index,
  set,
}: {
  images: string[];
  index: number;
  set: (index: number | null) => void;
}) {
  const { t } = useCopy();
  const move = (n: number) => set((index + n + images.length) % images.length);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        set(null);
      }
      if (e.key === "ArrowRight") move(1);
      if (e.key === "ArrowLeft") move(-1);
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [index]);
  return (
    <div className="overlay gallery" role="dialog" onClick={() => set(null)}>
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
      <img
        src={images[index]}
        referrerPolicy="no-referrer"
        onClick={(e) => e.stopPropagation()}
      />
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
    </div>
  );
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
    const key = "dsh-feeds.pos." + id;
    let target = Number(localStorage.getItem(key)) || 0;
    const restore = () => {
      if (target) el.scrollTop = target;
    };
    const observer = new ResizeObserver(restore);
    observer.observe(ref.current);
    restore();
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
        JSON.parse(localStorage.getItem("dsh-feeds." + key) ?? "null") ??
        fallback
      );
    } catch {
      return fallback;
    }
  });
  useEffect(() => {
    localStorage.setItem("dsh-feeds." + key, JSON.stringify(v));
  }, [v]);
  return [v, set] as const;
}
export function useRules(
  api: ReaderApi,
  prefs: Partial<Preferences>,
  items: Article[],
  toast: (message: string) => void,
  revision?: string,
): Record<string, string> {
  const [state, set] = useState<{
    key?: string;
    actions?: Record<string, string>;
  }>({});
  const key = JSON.stringify([prefs.rules, prefs.model]);
  const ids = items.map((p) => p.id);
  useEffect(() => {
    if (!prefs.rules) return;
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    async function run(left: string[]) {
      try {
        const result = await api.classify({ ids: left });
        if (!live) return;
        set((old) => ({
          key,
          actions: { ...(old.key === key ? old.actions : {}), ...result },
        }));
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
  }, [key, ids.join(","), revision]);
  return state.key === key ? (state.actions ?? {}) : {};
}

// Send only the paragraphs still on screen after the reading delay.
export function useVisibleTranslation(
  api: ReaderApi,
  root: React.RefObject<HTMLDivElement | null>,
  data: Item | undefined,
  parts: { lines: string[]; start: number }[],
  show: boolean,
  prefs: Partial<Preferences>,
  onError: (message: string) => void,
) {
  const [lines, setLines] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setBusy(false);
    setLines([]);
    if (!data || !show) return;
    const page = root.current;
    if (!page) return;
    let stopped = false,
      running = false,
      timer: ReturnType<typeof setTimeout>;
    const visible = new Set(),
      translated: string[] = [];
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
        const result = await api.translatePost({
          id: data.id,
          full: true,
          part: index,
          offsets,
          bodyHash: data.bodyHash,
        });
        if (stopped) return;
        for (const i of offsets) translated[part.start + i] = result[i];
        setLines(translated.slice());
        schedule();
      } catch (e) {
        if (!stopped) {
          onError(messageOf(e));
          visible.clear();
          observer.disconnect();
          document.removeEventListener("visibilitychange", schedule);
          clearTimeout(timer);
        }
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
  }, [data, parts, show, prefs, root, onError]);
  return [show ? lines : null, busy] as const;
}
