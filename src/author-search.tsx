import { useEffect, useRef, useState } from "react";
import type { ReaderApi, Preferences, AuthorGroup } from "./types.ts";
import { useCopy, messageOf } from "./i18n.ts";
import { platform } from "./extras.tsx";
import { targets } from "./common.ts";

type Author = Awaited<ReturnType<ReaderApi["findAuthors"]>>[number];
type Preview = Extract<
  Awaited<ReturnType<ReaderApi["preview"]>>,
  { url: string }
>;
export function AuthorSearch({
  api,
  prefs,
  close,
  finish,
  manual,
}: {
  api: ReaderApi;
  prefs: Preferences;
  close: () => void;
  finish: (author: AuthorGroup, errors: string[]) => Promise<void>;
  manual: (url: string) => void;
}) {
  const { en, t, errorText } = useCopy();
  const [query, setQuery] = useState(""),
    [hits, setHits] = useState<Author[]>(),
    [author, setAuthor] = useState<Author>(),
    [ready, setReady] = useState<Record<string, Preview>>({}),
    [selected, setSelected] = useState<string[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [mode, setMode] = useState("inherit");
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!author) searchInput.current?.focus();
  }, [author]);
  useEffect(() => {
    function onEscape(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) close();
    }
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [busy, close]);
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(errorText(messageOf(e)));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!author || !selected.length) return;
    const ids: string[] = [],
      errors: string[] = [];
    for (const url of selected) {
      const p = ready[url];
      try {
        ids.push(
          await api.addFeed({ url: p.url, name: p.name, group: "", mode }),
        );
      } catch (e) {
        errors.push(p.name + " · " + errorText(messageOf(e)));
      }
    }
    if (ids.length) await finish({ name: author.label, ids }, errors);
    else setError(errors.join(" · "));
  }
  return (
    <div className="overlay">
      <form
        className="box"
        role="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (!author && query.trim())
            run(async () => setHits(await api.findAuthors({ query, en })));
        }}
      >
        <div className="flex">
          <h2>{en ? "Find an author" : "搜索作者"}</h2>
          <button
            className="push link"
            disabled={busy}
            type="button"
            onClick={close}
          >
            {t("返回")}
          </button>
        </div>
        <fieldset className="lookup" disabled={busy}>
          {!author ? (
            <>
              <p className="sm">
                {en
                  ? "Search sends this name to Wikidata. Check each profile before subscribing."
                  : "搜索会将名字发给 Wikidata。订阅前请核对账号身份。"}
              </p>
              <div className="flex">
                <input
                  required
                  ref={searchInput}
                  placeholder={en ? "Author name" : "作者姓名"}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setHits(undefined);
                    setError("");
                  }}
                />
                <button type="submit" className="primary">
                  {t("搜索")}
                </button>
              </div>
              {hits?.length === 0 && (
                <p>
                  {en
                    ? "No supported profiles. Try a profile URL instead."
                    : "没有找到支持的账号，可返回粘贴主页链接。"}
                </p>
              )}
              {hits?.map((h) => (
                <button
                  className="link"
                  key={h.id}
                  type="button"
                  onClick={() => setAuthor(h)}
                >
                  {h.label} · {h.description || h.id}
                </button>
              ))}
            </>
          ) : (
            <>
              <button
                type="button"
                className="link"
                onClick={() => {
                  setAuthor(undefined);
                  setReady({});
                  setSelected([]);
                  setError("");
                }}
              >
                ← {author.label}
              </button>
              {author.links.map(({ kind, url }) => {
                const p = ready[url];
                return (
                  <div key={url} className="preview">
                    <strong>
                      {url.startsWith("https://www.youtube.com/feeds/")
                        ? "YouTube"
                        : kind === "rss"
                          ? en
                            ? "Website"
                            : "个人网站"
                          : platform({ kind }, en)}
                    </strong>
                    <p className="sm">{url}</p>
                    {p ? (
                      <>
                        <label className="option">
                          <input
                            type="checkbox"
                            checked={selected.includes(url)}
                            onChange={(e) =>
                              setSelected(
                                e.target.checked
                                  ? [...selected, url]
                                  : selected.filter((x) => x !== url),
                              )
                            }
                          />
                          {p.name}
                        </label>
                        <p>{p.titles[0]}</p>
                        <p className="sm sample">{p.sample}</p>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="link"
                          onClick={() =>
                            run(async () => {
                              const result = await api.preview({
                                kind,
                                value: url,
                              });
                              if ("url" in result)
                                setReady({ ...ready, [url]: result });
                              else
                                setError(
                                  "existing" in result
                                    ? t("已订阅")
                                    : en
                                      ? "Quit the dedicated Chrome and preview again."
                                      : "请退出专用 Chrome 后重新预览。",
                                );
                            })
                          }
                        >
                          {t("预览订阅")}
                        </button>
                        <button
                          type="button"
                          className="link"
                          onClick={() => manual(url)}
                        >
                          {en ? "More options" : "更多选项"}
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
              {prefs.auto && (
                <label>
                  {t("自动翻译")}
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                  >
                    <option value="inherit">{t("跟随阅读设置")}</option>
                    <option value="body">{t("仅正文")}</option>
                    <option value="off">{t("关闭")}</option>
                  </select>
                </label>
              )}
              {prefs.auto && mode !== "off" && (
                <p className="sm">
                  {targets[prefs.target]} ·{" "}
                  {t(
                    "需要翻译的文本会发送到所选模型，可能产生费用。关闭自动翻译后，仍可点正文顶部的翻译图标手动翻译。",
                  )}
                </p>
              )}
              <button
                type="button"
                className="primary"
                disabled={!selected.length}
                onClick={() => run(save)}
              >
                {selected.length > 1
                  ? en
                    ? "Subscribe and group by author"
                    : "确认订阅并合并作者"
                  : t("确认订阅")}{" "}
                · {selected.length}
              </button>
            </>
          )}
        </fieldset>
        {busy && <p role="status">{t("处理中…")}</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}
