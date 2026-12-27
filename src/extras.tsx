import { askLabel, isRoam } from "./platform.ts";
import type { Feed, AuthorGroup, ReaderActions } from "./types.ts";
import { useState, useEffect } from "react";
import { useCopy, messageOf } from "./i18n.ts";

export function platform(f: Pick<Feed, "kind">, en: boolean) {
  return (
    (
      {
        instagramBrowser: "Instagram",
        instagram: "Instagram",
        xBrowser: "X",
        x: "X",
        zhihuBrowser: en ? "Zhihu" : "知乎",
        zhihu: en ? "Zhihu" : "知乎",
        answers: en ? "Zhihu answers" : "知乎回答",
        posts: en ? "Zhihu articles" : "知乎文章",
        weiboBrowser: en ? "Weibo" : "微博",
        qiemanBrowser: en ? "Qieman" : "且慢",
        xhsBrowser: en ? "Xiaohongshu" : "小红书",
        jike: en ? "Jike" : "即刻",
      } as Record<string, string>
    )[f.kind] || "RSS"
  );
}
export function Author({
  base,
  feeds,
  owner,
  save,
  close,
}: {
  base: Feed;
  feeds: Feed[];
  owner: Map<string, AuthorGroup>;
  save: (group: AuthorGroup | null) => void;
  close: () => void;
}) {
  const { en } = useCopy(),
    old = owner.get(base.id);
  const [name, N] = useState(old?.name || base.name),
    [ids, I] = useState(old?.ids || [base.id]);
  useEffect(() => {
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, []);
  return (
    <div
      className="overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <form
        role="dialog"
        className="box"
        onSubmit={(e) => {
          e.preventDefault();
          save({ ids, name: name.trim() });
        }}
      >
        <h2>{en ? "Group by author" : "合并同一作者"}</h2>
        <input
          required
          autoFocus
          aria-label={en ? "Name" : "显示名称"}
          value={name}
          onChange={(e) => N(e.target.value)}
        />
        <p className="sm">
          {en
            ? "Choose feeds to read together. You can split them again at any time."
            : "勾选同一作者的订阅。仅合并阅读视图，随时可以拆分。"}
        </p>
        {feeds
          .filter(
            (f) => !owner.has(f.id) || owner.get(f.id)?.ids[0] === base.id,
          )
          .map((f) => (
            <label key={f.id} className="option">
              <input
                type="checkbox"
                checked={ids.includes(f.id)}
                disabled={f.id === base.id}
                onChange={(e) =>
                  I(
                    e.target.checked
                      ? [...ids, f.id]
                      : ids.filter((x) => x !== f.id),
                  )
                }
              />
              {f.name} · {platform(f, en)}
            </label>
          ))}
        <div className="flex">
          {old && (
            <button type="button" onClick={() => save(null)}>
              {en ? "Split" : "拆分"}
            </button>
          )}
          <button type="button" className="push" onClick={close}>
            {en ? "Cancel" : "取消"}
          </button>
          <button className="primary" disabled={ids.length < 2 || !name.trim()}>
            {en ? "Save" : "保存"}
          </button>
        </div>
      </form>
    </div>
  );
}
export function Selection({
  root,
  api,
  p,
  ask,
  copy,
}: ReaderActions & {
  root: React.RefObject<HTMLDivElement | null>;
}) {
  const { en, errorText } = useCopy(),
    [sel, S] = useState<{
      text: string;
      left: number;
      top: number;
      result?: string;
      pending?: boolean;
    } | null>(null);
  useEffect(() => {
    const page = root.current;
    if (!page) return;
    const select = (e: MouseEvent) => {
      if (!(e.target instanceof Element)) return;
      if (e.target.closest(".selection")) return;
      const text = window.getSelection()?.toString().trim();
      if (!text || !e.target.closest(".copy,.headline")) return S(null);
      const bounds = page.getBoundingClientRect();
      S({
        text,
        left: Math.max(
          4,
          Math.min(bounds.width - 284, e.clientX - bounds.left - 120),
        ),
        top:
          e.clientY -
          bounds.top +
          (e.clientY > window.innerHeight - 180 ? -130 : 15),
      });
    };
    const dismiss = (e: PointerEvent | KeyboardEvent) => {
      if (
        !e.composedPath().includes(page) ||
        ("key" in e && e.key === "Escape")
      )
        S(null);
    };
    page.addEventListener("mouseup", select);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      page.removeEventListener("mouseup", select);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, [root]);
  if (!sel) return null;
  const selected = sel;
  async function translate() {
    const pending = {
      ...selected,
      result: en ? "Translating…" : "正在翻译…",
      pending: true,
    };
    S(pending);
    let result;
    try {
      const lines = await api.translatePost({
        id: p.id,
        selection: selected.text,
        bodyHash: p.bodyHash,
      });
      if (lines.length !== 1)
        throw Error(
          isRoam
            ? en
              ? "Translation unavailable"
              : "暂时无法翻译"
            : en
              ? "Restart DSH to enable selection translation"
              : "请重启 DSH 启用划词翻译",
        );
      if (typeof lines[0] !== "string") throw Error(lines[0].error);
      result = lines[0] || selected.text;
    } catch (e) {
      result = errorText(messageOf(e));
    }
    S((old) => (old === pending ? { ...selected, result } : old));
  }
  return (
    <div
      className="selection"
      style={{ left: sel.left, top: sel.top }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="flex">
        <button
          onClick={() => {
            copy(sel.text);
            S(null);
          }}
        >
          {en ? "Copy" : "复制"}
        </button>

        <button disabled={sel.pending} onClick={translate}>
          {en ? "Translate" : "翻译"}
        </button>
        <button onClick={() => ask(p, sel.text, "explain")}>
          {en ? "Explain" : "解释"}
        </button>
        <button onClick={() => ask(p, sel.text, "verify")}>
          {en ? "Fact-check" : "查证"}
        </button>
        <button onClick={() => ask(p, sel.text)}>
          {askLabel(en)}
        </button>
        <button className="push" onClick={() => S(null)}>
          ×
        </button>
      </div>
      {sel.result && <div className="result">{sel.result}</div>}
    </div>
  );
}
