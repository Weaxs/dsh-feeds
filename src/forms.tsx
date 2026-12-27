import { isRoam, packageName } from "./platform.ts";
import { AuthorSearch } from "./author-search.tsx";
import { platform } from "./extras.tsx";
import type { Model, Preferences, ReaderApi, Feed } from "./types.ts";
import { automatic, detect, health, nextRefresh } from "./flow.ts";
import { chromeExit, useCopy, messageOf } from "./i18n.ts";
import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { ArrowLeft, X, RefreshCw, Download, Upload } from "lucide-react";
import {
  browserIssues,
  manualLoginByDefault,
  browserTypes,
  targets,
  kinds,
  examples,
  address,
  hubRoute,
  defaultPreferences,
} from "./common.ts";
const publicHubs = [
  defaultPreferences.hub,
  "https://rsshub.rssforever.com/",
  "https://rsshub.rss.tips/",
  "https://rsshub.umzzz.com/",
];
export type Appearance = {
  serif: boolean;
  spacing: number;
  quiet: boolean;
  fold: boolean;
};
export function Form({
  feeds,
  unsubscribe,
  api,
  reload,
  close,
  prefs,
  edit: dialog,
  groups,
  finish,
  appearance,
  setAppearance,
  font,
  setFont,
  compact,
  setCompact,
}: {
  feeds: Feed[];
  unsubscribe: (feed: Feed) => Promise<void>;
  api: ReaderApi;
  reload: () => Promise<void>;
  close: () => void;
  prefs: Preferences;
  edit: Feed | "settings" | "health" | "add";
  groups: string[];
  appearance: Appearance;
  setAppearance: (v: Appearance) => void;
  finish: (
    id: string | null,
    message: string,
    author?: import("./types.ts").AuthorGroup,
  ) => Promise<void>;
  font: number;
  setFont: (size: number) => void;
  compact: boolean;
  setCompact: (compact: boolean) => void;
}) {
  const edit = typeof dialog === "object" ? dialog : undefined;
  const { t, en, errorText } = useCopy();
  const settings = dialog === "settings" || dialog === "health",
    adding = dialog === "add";
  const healthTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (dialog === "health") {
      healthTitle.current?.focus({ preventScroll: true });
      healthTitle.current?.scrollIntoView({ block: "start" });
    }
  }, [dialog]);
  const issues = feeds.filter((f) => health(f));
  const [saving, setSaving] = useState(false),
    [saveError, setSaveError] = useState("");
  const queue = useRef(Promise.resolve()),
    version = useRef(0),
    failedSave = useRef(false);
  const currentRoute = edit ? hubRoute(edit, prefs.hub) : "";
  const currentHub =
    edit && currentRoute ? edit.url.slice(0, -currentRoute.length) : prefs.hub;
  const [lookup, setLookup] = useState(false);
  const [kind, K] = useState("auto"),
    [mode, setMode] = useState(edit?.mode || "inherit"),
    [existing, setExisting] = useState(""),
    [value, V] = useState(""),
    [xMode, setXMode] = useState("xBrowser"),
    [name, N] = useState(edit?.name || ""),
    [customGroup, setCustomGroup] = useState(""),
    [group, G] = useState<string | null>(
      edit?.group === "未分组" ? "" : edit?.group || "",
    ),
    [preview, P] = useState<{
      url: string;
      count: number;
      titles: string[];
      sample?: string;
    }>(),
    [pendingLogin, setPendingLogin] = useState<{ kind: string; id: string }>(),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [opts, draft] = useState({ ...prefs, hub: currentHub }),
    [models, M] = useState<{
      current?: Model | null;
      options: (Model & { label: string })[];
      failed: string[];
    }>(),
    [modelError, setModelError] = useState("");
  function O(next: Preferences) {
    draft(next);
    if (!settings) return;
    const seq = ++version.current;
    setSaving(true);
    failedSave.current = false;
    setSaveError("");
    queue.current = queue.current.then(async () => {
      try {
        await api.saveOptions(next);
        if (seq === version.current) await reload();
      } catch (e) {
        if (seq === version.current) {
          failedSave.current = true;
          setSaveError(errorText(messageOf(e)));
        }
      } finally {
        if (seq === version.current) setSaving(false);
      }
    });
  }
  async function back() {
    if (busy) return;
    if (!settings || saveError) {
      close();
      return;
    }
    await queue.current;
    if (!failedSave.current) close();
  }
  const file = useRef<HTMLInputElement>(null),
    entry = useRef<HTMLInputElement>(null);
  // Keep Escape in sync with the enabled controls on the first preview frame.
  useLayoutEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy && !lookup) {
        if (settings) (e.composedPath()[0] as HTMLElement)?.blur?.();
        void back();
      }
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [busy, saveError, close, lookup]);
  async function run(fn: () => Promise<unknown>) {
    B(true);
    E("");
    try {
      await fn();
    } catch (e) {
      E(messageOf(e));
    } finally {
      B(false);
    }
  }
  function load() {
    M(undefined);
    setModelError("");
    api
      .models()
      .then(M)
      .catch((e) => {
        setModelError(messageOf(e));
      });
  }
  useEffect(() => {
    if (settings) load();
  }, []);
  const options = models?.options || [],
    current = models?.current;
  const selected = opts.model
    ? JSON.stringify([opts.model?.provider, opts.model?.model])
    : "";
  const waiting = !!pendingLogin;
  const [loginModes, setLoginModes] = useState<Record<string, boolean>>({});
  const manualLogin = (kind: string) =>
    loginModes[kind] ?? manualLoginByDefault(kind);
  const loginOption = (kind: string) => (
    <>
      <label className="option">
        <input
          type="checkbox"
          checked={!manualLogin(kind)}
          disabled={waiting || busy}
          onChange={(e) =>
            setLoginModes({ ...loginModes, [kind]: !e.target.checked })
          }
        />{" "}
        {en
          ? "Close dedicated Chrome after sign-in"
          : "登录成功后自动关闭专用 Chrome"}
      </label>
      {manualLogin(kind) && (
        <p className="sm">
          {kind === "instagramBrowser" &&
            (en
              ? "Complete any Instagram verification in the dedicated window. "
              : "请在专用窗口中完成 Instagram 验证。")}
          {t(chromeExit)}
        </p>
      )}
    </>
  );

  const connected = feeds.filter((f) => Object.hasOwn(browserTypes, f.kind));
  async function checkPlatform(kind: string) {
    const ids = connected.filter((f) => f.kind === kind).map((f) => f.id);
    const errors = await api.refresh({ ids });
    await reload();
    if (errors.length) throw Error(errors.join(" · "));
    setRefreshed(true);
  }
  const parsed = detect(value, kind === "x" ? xMode : kind);
  const source = parsed.kind;
  const translateList = automatic(prefs, { mode }, "list");
  const translateBody = automatic(prefs, { mode }, "body");
  const option = (k: keyof Preferences, label: string) => (
    <label className="option">
      <input
        type="checkbox"
        checked={!!opts[k]}
        onChange={(e) => O({ ...opts, [k]: e.target.checked })}
      />{" "}
      {label}
    </label>
  );
  useEffect(() => {
    if (!pendingLogin) return;
    const { id, kind } = pendingLogin;
    let stopped = false,
      timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const open = await api.loginOpen({ id });
        if (stopped) return;
        if (open) {
          timer = setTimeout(poll, 1200);
          return;
        }
        setPendingLogin(undefined);
        if (adding) {
          if (value.trim()) run(previewFeed);
        } else {
          run(() => checkPlatform(kind));
        }
      } catch (e) {
        if (!stopped) {
          setPendingLogin(undefined);
          E(messageOf(e));
        }
      }
    }
    timer = setTimeout(poll, 1200);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [pendingLogin, source, value]);
  const [refreshed, setRefreshed] = useState(false);
  function login(kind: string) {
    run(async () => {
      const id = await api.loginX({ kind, manual: manualLogin(kind) });
      setPendingLogin({ kind, id });
      P(undefined);
      setExisting("");
      setRefreshed(false);
    });
  }
  const loginButton = waiting ? (
    <div role="status" className="sm">
      {pendingLogin.id
        ? en
          ? "Waiting for sign-in. Chrome will close automatically. If it stays open, quit it manually (Mac ⌘Q, Windows Alt+F then X)."
          : "正在等待登录。检测到登录成功后会自动关闭专用 Chrome。若窗口仍打开，请手动退出（Mac 按 ⌘Q，Windows 按 Alt+F 再按 X）。"
        : t(chromeExit)}{" "}
      {adding ? t("退出后将自动预览。") : t("退出后将自动刷新该平台的订阅。")}
      <button
        type="button"
        className="link"
        onClick={() => setPendingLogin(undefined)}
      >
        {t("停止等待")}
      </button>
    </div>
  ) : (
    <>
      <button
        type="button"
        className="secondary"
        disabled={busy}
        onClick={() => login(edit?.kind ?? source)}
      >
        {adding && !error.includes(browserIssues.login)
          ? t("在 Chrome 中检查访问权限")
          : t("打开 Chrome 登录")}
      </button>
      {loginOption(edit?.kind ?? source)}
      {refreshed && <p role="status">{t("刷新完成")}</p>}
    </>
  );
  let route = "";
  try {
    if (value) route = address(source, parsed.value, opts.hub);
  } catch {}
  async function previewFeed(valueOverride = value) {
    const parsed = detect(valueOverride, kind === "x" ? xMode : kind);
    const p = await api.preview({
      kind: parsed.kind,
      value: valueOverride,
      hub: opts.hub,
    });
    if ("waiting" in p) {
      setPendingLogin({ kind: parsed.kind, id: "" });
      return;
    }
    if ("existing" in p) {
      setExisting(p.existing);
      return;
    }
    G(
      en
        ? {
            博客: "Blogs",
            微博: "Weibo",
            且慢: "Qieman",
            小红书: "Xiaohongshu",
            知乎: "Zhihu",
            即刻: "Jike",
          }[parsed.group] || parsed.group
        : parsed.group,
    );
    P(p);
    N(p.name);
  }
  const switching = edit && currentRoute && opts.hub !== currentHub;
  const hubField = (
    <>
      <label>
        {en ? "Public RSSHub instances" : "RSSHub 公共实例"}
        <select
          disabled={busy}
          value={publicHubs.includes(opts.hub) ? opts.hub : ""}
          onChange={(e) => {
            const hub = e.target.value;
            if (hub) O({ ...opts, hub });
            else draft({ ...opts, hub: "" });
            P(undefined);
            setExisting("");
            E("");
          }}
        >
          {publicHubs.map((h) => (
            <option key={h} value={h}>
              {new URL(h).host}
              {h === defaultPreferences.hub
                ? en
                  ? " (default)"
                  : "（默认）"
                : ""}
            </option>
          ))}
          <option value="">{en ? "Custom URL" : "自定义地址"}</option>
        </select>
      </label>
      <label>
        {settings ? t("RSSHub 实例地址") : t("RSSHub 实例地址（仅此订阅）")}
        <input
          type="url"
          required
          disabled={busy}
          value={opts.hub}
          onChange={(e) => {
            draft({ ...opts, hub: e.target.value });
            P(undefined);
            setExisting("");
            E("");
          }}
          onBlur={() => {
            if (settings && opts.hub && opts.hub !== prefs.hub) O(opts);
          }}
        />
      </label>
      <p className="sm">
        {en
          ? "Route support varies. Only preview public routes on third-party instances."
          : "各实例支持的路由不同。请只在第三方实例上预览公开路由。"}
      </p>
    </>
  );
  async function save() {
    const selectedGroup = group ?? customGroup.trim();
    if (settings) {
      O(opts);
      return;
    }
    if (edit) {
      if (switching && !preview) {
        P(await api.previewHub({ id: edit.id, hub: opts.hub }));
        return;
      }
      await api.updateFeed({
        id: edit.id,
        name,
        group: selectedGroup,
        mode,
        switchUrl: switching ? preview?.url : undefined,
      });
      return finish(edit.id, t("已更新"));
    }
    if (!preview) {
      return previewFeed();
    }
    let id = await api.addFeed({
      url: preview.url,
      name,
      group: selectedGroup,
      mode,
    });
    return finish(id, t("已订阅"));
  }
  async function dump() {
    const data = await api.exportFeeds(),
      url = URL.createObjectURL(new Blob([data], { type: "text/xml" }));
    let a = document.createElement("a");
    a.href = url;
    a.download = packageName + ".opml";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  if (lookup)
    return (
      <AuthorSearch
        api={api}
        prefs={prefs}
        close={() => setLookup(false)}
        manual={(url) => {
          setLookup(false);
          V(url);
          K("auto");
          E("");
        }}
        finish={(group, errors) =>
          finish(group.ids[0], [t("已订阅"), ...errors].join(" · "), group)
        }
      />
    );
  return (
    <div
      className={settings ? "settingsPage" : "overlay"}
      onClick={(e) => {
        if (!settings && e.target === e.currentTarget && !busy) close();
      }}
    >
      <form
        role={settings ? "region" : "dialog"}
        aria-label={settings ? t("阅读设置") : undefined}
        className="box"

        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && !waiting) run(save);
        }}
      >
        {settings ? (
          <div className="flex settingsTop">
            <button
              type="button"
              className="link"
              autoFocus
              disabled={busy}
              onClick={back}
            >
              <ArrowLeft />
              {t("返回")}
            </button>
            <h2>{t("阅读设置")}</h2>
            <span className="push sm" role="status">
              {saving ? (
                en ? (
                  "Saving…"
                ) : (
                  "保存中…"
                )
              ) : saveError ? (
                <button type="button" className="error" onClick={() => O(opts)}>
                  {saveError} · {t("重试")}
                </button>
              ) : en ? (
                "Auto-save"
              ) : (
                "自动保存"
              )}
            </span>
          </div>
        ) : (
          <div className="flex">
            <h2>{adding ? t("添加订阅") : t("管理订阅")}</h2>
            <button
              type="button"
              className="push icon"
              disabled={busy}
              onClick={close}
              title={t("关闭")}
            >
              <X />
            </button>
          </div>
        )}
        {settings ? (
          <>
            <h3>{en ? "Reading" : "阅读"}</h3>
            <label>
              {en ? "Text size" : "正文字号"}
              <select
                value={font}
                onChange={(e) => setFont(Number(e.target.value))}
              >
                {[15, 17, 19, 21].map((n) => (
                  <option key={n} value={n}>
                    {n}px
                  </option>
                ))}
              </select>
            </label>
            <label className="option">
              <input
                type="checkbox"
                checked={compact}
                onChange={(e) => setCompact(e.target.checked)}
              />
              {en ? "Compact list" : "紧凑列表"}
            </label>
            <p className="sm">
              {en
                ? "Hide summaries and show up to two lines per post. Individual feed styles take priority."
                : "隐藏文章摘要，标题和动态最多显示两行。单个订阅在「⋯」中选择的样式优先。"}
            </p>
            <label>
              {en ? "Typeface" : "正文字体"}
              <select
                value={appearance.serif ? "serif" : "system"}
                onChange={(e) =>
                  setAppearance({
                    ...appearance,
                    serif: e.target.value === "serif",
                  })
                }
              >
                <option value="system">{en ? "System" : "系统默认"}</option>
                <option value="serif">{en ? "Serif" : "宋体"}</option>
              </select>
            </label>
            <label>
              {en ? "Line spacing" : "行距"}
              <select
                value={appearance.spacing}
                onChange={(e) =>
                  setAppearance({
                    ...appearance,
                    spacing: Number(e.target.value),
                  })
                }
              >
                {[1.6, 1.95, 2.2].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className="option">
              <input
                type="checkbox"
                checked={appearance.quiet}
                onChange={(e) =>
                  setAppearance({ ...appearance, quiet: e.target.checked })
                }
              />
              {en ? "Hide unread counts" : "隐藏未读数字"}
            </label>
            <label className="option">
              <input
                type="checkbox"
                checked={appearance.fold}
                onChange={(e) =>
                  setAppearance({ ...appearance, fold: e.target.checked })
                }
              />
              {en
                ? "Fold consecutive posts in Today"
                : "在今天折叠同一作者的连续动态"}
            </label>
            <h3>{en ? "Translation" : "翻译"}</h3>
            <label>
              {t("翻译模型")}{" "}
              <button
                type="button"
                className="link"
                onClick={load}
                title={t("刷新模型列表")}
              >
                <RefreshCw />
              </button>
              <select
                value={selected}
                onChange={(e) => {
                  let [provider, model] = JSON.parse(e.target.value || "[]");
                  O({ ...opts, model: model ? { provider, model } : null });
                }}
              >
                <option value="">
                  {t(isRoam ? "跟随 Pi CLI 默认模型" : "跟随 DSH 默认模型")}
                  {current ? " · " + current.model : ""}
                </option>
                {selected &&
                  !options.some(
                    (m) =>
                      m.provider === opts.model?.provider &&
                      m.model === opts.model?.model,
                  ) && (
                    <option value={selected}>
                      {opts.model?.model}
                      {t("（未加载）")}
                    </option>
                  )}
                {options.map((m) => (
                  <option
                    key={m.provider + ":" + m.model}
                    value={JSON.stringify([m.provider, m.model])}
                  >
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="sm">
              {modelError ? (
                <span className="error" role="alert">
                  {errorText(modelError)}
                </span>
              ) : models ? (
                (en
                  ? options.length +
                    (options.length === 1
                      ? " model available"
                      : " models available")
                  : "已获取 " + options.length + " 个模型") +
                (models.failed.length
                  ? (en ? ". Failed to load " : "，加载失败：") +
                    models.failed.join(en ? ", " : "、")
                  : "")
              ) : (
                t(isRoam ? "正在读取 Pi CLI 模型…" : "正在读取 DSH 模型…")
              )}
            </p>
            <label>
              {t("目标语言")}
              <select
                value={opts.target}
                onChange={(e) => O({ ...opts, target: e.target.value })}
              >
                {Object.entries(targets).map(([k, v]) => (
                  <option key={k} value={k}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={opts.auto}
                onChange={(e) =>
                  O({ ...opts, auto: e.target.checked, askTranslation: false })
                }
              />{" "}
              {t("自动翻译")}
            </label>
            <p className="sm">
              {t(
                "需要翻译的文本会发送到所选模型，可能产生费用。关闭自动翻译后，仍可点正文顶部的翻译图标手动翻译。",
              )}
            </p>
            {opts.auto && (
              <div className="options">
                {option("list", t("未读或点开的列表项"))}
                {option("body", t("可见正文"))}
              </div>
            )}
            <details>
              <summary>{t("翻译偏好")}</summary>
              <label>
                {en ? "Translation placement" : "译文位置"}
                <select
                  value={opts.above ? "above" : "below"}
                  onChange={(e) =>
                    O({ ...opts, above: e.target.value === "above" })
                  }
                >
                  <option value="below">
                    {en ? "Below original" : "原文下方"}
                  </option>
                  <option value="above">
                    {en ? "Above original" : "原文上方"}
                  </option>
                </select>
              </label>
              {option("skip", t("跳过目标语言内容"))}
              {option("cache", t("在本机缓存译文，7 天未使用后清理"))}
              <p className="sm">{t("可在管理订阅中单独设置自动翻译范围。")}</p>
            </details>
            <h3>{en ? "Subscriptions and refresh" : "订阅与刷新"}</h3>
            {option(
              "background",
              t(
                isRoam
                  ? "Pi Roam 运行时在后台自动刷新"
                  : "DSH 运行时在后台自动刷新",
              ),
            )}
            <p className="sm">
              {t("RSS 和 RSSHub 每 30 分钟，浏览器来源每小时。")}
            </p>
            {opts.background &&
              option(
                "backgroundX",
                en
                  ? "Refresh X in the background (Chrome may appear briefly)"
                  : "后台刷新 X（Chrome 可能短暂出现）",
              )}
            <details>
              <summary>{t("内容过滤和去重")}</summary>
              {option("dedupe", t("合并相同链接、正文或长标题"))}
              <label>
                {t("智能过滤规则")}
                <textarea
                  rows={3}
                  value={opts.rules || ""}
                  onChange={(e) => draft({ ...opts, rules: e.target.value })}
                  onBlur={() => {
                    if (opts.rules !== prefs.rules) O(opts);
                  }}
                  placeholder={t("例如：隐藏抽奖，突出显示关于 AI 的文章")}
                />
              </label>
              <p className="sm">
                {t(
                  "留空关闭。填写后，当前列表的来源、标题和摘要将发送给所选模型，可能计费。隐藏内容可恢复查看。",
                )}
              </p>
            </details>
            <h3 ref={healthTitle} tabIndex={-1}>
              {en ? "Subscription health" : "订阅健康"}
            </h3>
            {!issues.length && (
              <p className="sm">{en ? "No issues detected" : "暂未发现异常"}</p>
            )}
            {issues.map((f) => (
              <div key={f.id} className="connection">
                <div>
                  <strong>{f.name}</strong>
                  <div className="sm">
                    {health(f) === "login"
                      ? en
                        ? "Sign in again"
                        : "需要重新登录"
                      : health(f) === "stale"
                        ? en
                          ? "No successful refresh in 7 days"
                          : "超过 7 天未成功刷新"
                        : errorText(f.error)}
                    {f.error &&
                      prefs.background &&
                      (f.kind !== "xBrowser" || prefs.backgroundX) &&
                      Number.isFinite(nextRefresh(f)) && (
                        <div>
                          {en ? "Next retry · " : "下次重试 · "}
                          {new Date(nextRefresh(f)).toLocaleString(
                            en ? "en-US" : "zh-CN",
                          )}
                        </div>
                      )}
                  </div>
                </div>
                <button
                  type="button"
                  className="link push"
                  disabled={busy || waiting}
                  onClick={() =>
                    health(f) === "login"
                      ? login(f.kind)
                      : run(async () => {
                          const errors = await api.refresh({ ids: [f.id] });
                          await reload();
                          if (errors.length) throw Error(errors[0]);
                        })
                  }
                >
                  {health(f) === "login"
                    ? en
                      ? "Sign in"
                      : "登录"
                    : t("重试")}
                </button>
              </div>
            ))}
            {connected.length > 0 && (
              <div className="connections">
                <b>{en ? "Browser accounts" : "平台登录管理"}</b>
                <p className="sm">
                  {en
                    ? "Based on the last refresh. Signing in checks all feeds on that platform."
                    : "根据上次刷新判断访问状态。登录后会重新检查该平台的所有订阅。"}
                </p>
                {[...new Set(connected.map((f) => f.kind))].map((kind) => {
                  const sources = connected.filter((f) => f.kind === kind);
                  const failures = sources.filter((f) => f.error);
                  const needsLogin = failures.some(
                    (f) => f.error === browserIssues.login,
                  );
                  return (
                    <div className="connection" key={kind}>
                      <div>
                        <strong>{platform({ kind }, en)}</strong> ·{" "}
                        {sources.length}
                        <div className="sm">
                          {waiting && kind === pendingLogin.kind
                            ? en
                              ? "Waiting for Chrome"
                              : "等待退出 Chrome"
                            : needsLogin
                              ? en
                                ? "Sign-in required"
                                : "需重新登录"
                              : failures.length
                                ? en
                                  ? failures.length + " failed"
                                  : failures.length + " 个异常"
                                : sources.every((f) => f.updated)
                                  ? en
                                    ? "Accessible"
                                    : "可访问"
                                  : en
                                    ? "Unchecked"
                                    : "待检查"}
                        </div>
                        {waiting
                          ? kind === pendingLogin.kind && loginButton
                          : loginOption(kind)}
                      </div>
                      <button
                        type="button"
                        className="link push"
                        disabled={waiting || busy}
                        onClick={() => run(() => checkPlatform(kind))}
                      >
                        {en ? "Check" : "检查"}
                      </button>
                      <button
                        type="button"
                        className="link"
                        disabled={waiting || busy}
                        onClick={() => login(kind)}
                      >
                        {en ? "Sign in" : "登录"}
                      </button>
                    </div>
                  );
                })}
                {refreshed && !error && (
                  <div role="status">{t("刷新完成")}</div>
                )}
              </div>
            )}
            <h3>{en ? "Sources and backup" : "订阅源与备份"}</h3>
            {hubField}
            <p className="sm">
              {t(
                "用于新订阅。Instagram、X、即刻和知乎路由的可用性取决于该实例。",
              )}
            </p>
            <div className="flex">
              <button
                type="button"
                className="secondary"
                onClick={() => file.current?.click()}
              >
                <Upload />
                {t("导入 OPML")}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => run(dump)}
              >
                <Download />
                {t("导出 OPML")}
              </button>
            </div>
            <input
              hidden
              type="file"
              accept=".opml,.xml"
              ref={file}
              onChange={(e) => {
                let f = e.target.files?.[0];
                if (f)
                  run(async () => {
                    const n = await api.importFeeds({ xml: await f.text() });
                    await finish(
                      "all",
                      en
                        ? "Imported " +
                            n +
                            (n === 1 ? " feed." : " feeds.") +
                            " Refresh to load items."
                        : "已导入 " + n + " 个订阅，点击刷新获取内容",
                    );
                  });
              }}
            />
          </>
        ) : (
          <>
            {adding && (
              <>
                <input
                  disabled={busy || waiting}
                  required
                  autoFocus
                  placeholder={
                    kind === "auto"
                      ? t("粘贴网址、主页链接或分享文案")
                      : t(examples[kind])
                  }
                  value={value}
                  ref={entry}
                  onPaste={(e) => {
                    const raw = e.clipboardData.getData("text").trim();
                    if (
                      waiting ||
                      !raw ||
                      !(
                        /(?:https?|rsshub):\/\//i.test(raw) ||
                        /^(?:@[\w]+|[\w.-]+\.[a-z]{2,}(?:\/\S*)?)$/i.test(raw)
                      )
                    )
                      return;
                    if (
                      value &&
                      (e.currentTarget.selectionEnd ?? 0) -
                        (e.currentTarget.selectionStart ?? 0) !==
                        value.length
                    )
                      return;
                    e.preventDefault();
                    V(raw);
                    P(undefined);
                    setExisting("");
                    run(() => previewFeed(raw));
                  }}
                  onChange={(e) => {
                    V(e.target.value);
                    P(undefined);
                    setExisting("");
                    E("");
                  }}
                />
                {!preview && !value && (
                  <div className="chips">
                    {[
                      ["auto", t("自动识别")],
                      ["rss", "RSS"],
                      ["x", "X"],
                      ["instagramBrowser", "Instagram"],
                      ["zhihuBrowser", en ? "Zhihu" : "知乎"],
                      ["jike", en ? "Jike" : "即刻"],
                      ["weiboBrowser", en ? "Weibo" : "微博"],
                      ["qiemanBrowser", en ? "Qieman" : "且慢"],
                      ["xhsBrowser", en ? "XHS" : "小红书"],
                    ].map(([key, label]) => (
                      <button
                        type="button"
                        key={key}
                        disabled={busy || waiting}
                        aria-pressed={kind === key}
                        onClick={() => {
                          K(key);
                          E("");
                          entry.current?.focus();
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {!value && kind === "auto" && (
                  <button
                    className="link"
                    type="button"
                    disabled={busy || waiting}
                    onClick={() => setLookup(true)}
                  >
                    {en ? "Find an author across platforms" : "跨平台搜索作者"}
                  </button>
                )}
                {!feeds.length && !value && kind === "auto" && (
                  <div className="chips">
                    {[
                      [
                        en
                          ? "Preview an example · Ruan Yifeng’s blog"
                          : "试读示例 · 阮一峰的网络日志",
                        "https://www.ruanyifeng.com/blog/atom.xml",
                      ],
                      [
                        en
                          ? "AI · Microsoft Research"
                          : "人工智能 · Microsoft Research",
                        "https://www.microsoft.com/en-us/research/feed/",
                      ],
                      [
                        en ? "Design · A List Apart" : "设计 · A List Apart",
                        "https://alistapart.com/main/feed/",
                      ],
                      [
                        en ? "Photography · PetaPixel" : "摄影 · PetaPixel",
                        "https://petapixel.com/feed/",
                      ],
                      [
                        en ? "Business · Stratechery" : "商业 · Stratechery",
                        "https://stratechery.com/feed/",
                      ],
                    ].map(([label, url]) => (
                      <button
                        key={url}
                        type="button"
                        className="link"
                        disabled={busy || waiting}
                        onClick={() => {
                          V(url);
                          run(() => previewFeed(url));
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {value.trim() && (
                  <div className="recognition" role="status">
                    <strong>
                      {preview
                        ? name
                        : source === "rss"
                          ? "RSS / Atom"
                          : source === "hub"
                            ? "RSSHub"
                            : platform({ kind: source }, en)}
                    </strong>
                    <div className="sm">
                      {Object.hasOwn(browserTypes, source)
                        ? (preview
                            ? platform({ kind: source }, en) + " · "
                            : "") + "Chrome"
                        : source === "rss"
                          ? en
                            ? "Website or feed"
                            : "网站或订阅源"
                          : "RSSHub"}
                      {preview
                        ? en
                          ? " · Preview ready"
                          : " · 预览成功"
                        : busy
                          ? en
                            ? " · Checking…"
                            : " · 正在检查…"
                          : ""}
                    </div>
                    {(preview || route) &&
                      Object.hasOwn(browserTypes, source) && (
                        <div className="sm">{preview?.url || route}</div>
                      )}
                  </div>
                )}
                <details className="sourceOptions">
                  <summary>
                    {t("订阅方式")} · {t("高级选项")}
                  </summary>
                  <label>
                    {t("订阅方式")}
                    <select
                      disabled={busy || waiting}
                      value={kind}
                      onChange={(e) => {
                        setPendingLogin(undefined);
                        K(e.target.value);
                        P(undefined);
                        setExisting("");

                        E("");
                      }}
                    >
                      <option value="auto">{t("自动识别")}</option>
                      {Object.entries(kinds).map(([k, v]) => (
                        <option key={k} value={k}>
                          {t(v)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {kind === "x" && (
                    <label>
                      {t("获取方式")}
                      <select
                        value={xMode}
                        disabled={busy || waiting}
                        onChange={(e) => {
                          setPendingLogin(undefined);
                          setXMode(e.target.value);
                          P(undefined);
                          setExisting("");
                          E("");
                        }}
                      >
                        <option value="xBrowser">
                          {t("浏览器登录（默认）")}
                        </option>
                        <option value="x">RSSHub</option>
                      </select>
                    </label>
                  )}
                  {source !== "rss" &&
                    !Object.hasOwn(browserTypes, source) &&
                    hubField}
                  {source !== "rss" && !Object.hasOwn(browserTypes, source) && (
                    <p className="sm">
                      {parsed.short
                        ? en
                          ? "Preview to resolve the Jike profile"
                          : "预览时解析即刻个人主页"
                        : t("通过 RSSHub 获取 · ") + (route || opts.hub)}
                    </p>
                  )}
                </details>
                {Object.hasOwn(browserTypes, source) &&
                  (waiting ||
                    ((!!route || parsed.short) && !!error && !preview)) &&
                  loginButton}
                {source === "instagramBrowser" && (
                  <p className="sm">
                    {en
                      ? "Instagram may show image descriptions instead of captions. Find undated posts in All feeds or the profile."
                      : "Instagram 可能只提供图片描述。没有发布时间的帖子可在「全部订阅」或该账号下查看。"}
                  </p>
                )}
                {existing && (
                  <button
                    type="button"
                    className="link"
                    onClick={() => finish(existing, t("已订阅"))}
                  >
                    {t("已订阅，查看已有订阅")}
                  </button>
                )}
              </>
            )}
            {edit && (
              <>
                <p className="sm">{edit.url}</p>
                {Object.hasOwn(browserTypes, edit.kind) && loginButton}
                {currentRoute && (
                  <>
                    {hubField}
                    {switching && (
                      <p className="sm">
                        {en ? "Preview route" : "预览路由"} ·{" "}
                        {preview?.url || currentRoute}
                      </p>
                    )}
                  </>
                )}
                {edit.error && !waiting && !busy && !refreshed && !error && (
                  <p className="error">{errorText(edit.error)}</p>
                )}
              </>
            )}
            {preview && (
              <div className="preview">
                {en
                  ? preview.count + (preview.count === 1 ? " item" : " items")
                  : "共 " + preview.count + " 条内容"}
                {preview.titles.map((t, i) => (
                  <div key={i}>{t}</div>
                ))}
                {preview.sample && <p className="sample">{preview.sample}</p>}
              </div>
            )}
            {(!adding || preview) && (
              <div className="flex">
                <label>
                  {t("名称")}
                  <input
                    required
                    value={name}
                    onChange={(e) => N(e.target.value)}
                  />
                </label>
                <label>
                  {t("分组")}
                  <select
                    value={group === null ? "new" : "group:" + group}
                    onChange={(e) =>
                      G(
                        e.target.value === "new"
                          ? null
                          : e.target.value.slice(6),
                      )
                    }
                  >
                    <option value="group:">{t("未分组")}</option>
                    {[...new Set([...groups, group])]
                      .filter(Boolean)
                      .map((g) => (
                        <option key={g} value={"group:" + g}>
                          {g}
                        </option>
                      ))}
                    <option value="new">{t("新建分组…")}</option>
                  </select>
                </label>
              </div>
            )}
            {(!adding || preview) && group === null && (
              <label>
                {t("新分组名称")}
                <input
                  autoFocus
                  required
                  pattern=".*\S.*"
                  value={customGroup}
                  onChange={(e) => setCustomGroup(e.target.value)}
                />
              </label>
            )}
            {(!adding || preview) && (prefs.auto || !adding) && (
              <label>
                {t("自动翻译")}
                <select value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option value="inherit">{t("跟随阅读设置")}</option>
                  <option value="both">{t("列表和正文")}</option>
                  <option value="list">{t("仅列表")}</option>
                  <option value="body">{t("仅正文")}</option>
                  <option value="off">{t("关闭")}</option>
                </select>
              </label>
            )}
            {adding && preview && (
              <p className="sm" role="status">
                {prefs.askTranslation
                  ? en
                    ? "Choose how to translate when you encounter foreign text."
                    : "遇到外文时再选择翻译方式。"
                  : translateList || translateBody
                    ? en
                      ? `Foreign text in ${translateList && translateBody ? "the list and reader" : translateList ? "the list" : "the reader"} goes to the selected model for translation into ${targets[prefs.target] || prefs.target}. Charges may apply.`
                      : `${translateList && translateBody ? "列表和正文" : translateList ? "列表" : "正文"}中的外文将发送给所选模型，翻译为${targets[prefs.target] || prefs.target}，可能产生费用。`
                    : !prefs.auto
                      ? en
                        ? "Automatic translation is off in Reading settings."
                        : "阅读设置中已关闭自动翻译。"
                      : en
                        ? "Manual translation only."
                        : "仅手动翻译。"}
              </p>
            )}
            {edit && (
              <button
                className="secondary"
                type="button"
                disabled={busy || waiting}
                onClick={() =>
                  run(async () => {
                    const errors = await api.refresh({ ids: [edit.id] });
                    await reload();
                    if (errors.length) throw Error(errors[0]);
                    setRefreshed(true);
                  })
                }
              >
                {refreshed ? t("刷新完成") : t("刷新订阅")}
              </button>
            )}
            {edit && (
              <button
                type="button"
                className="error"
                disabled={busy || waiting}
                onClick={() => run(() => unsubscribe(edit))}
              >
                {t("取消订阅")}
              </button>
            )}
          </>
        )}
        {error && (
          <div
            role="alert"
            className="error"
            ref={(el) => {
              el?.scrollIntoView({ block: "nearest" });
            }}
          >
            {errorText(error)}
          </div>
        )}
        {!settings && (
          <div className="flex">
            <button
              className="primary push"
              disabled={busy || waiting || !!existing}
            >
              {busy
                ? t("处理中…")
                : adding
                  ? preview
                    ? t("确认订阅")
                    : t("预览订阅")
                  : switching
                    ? preview
                      ? en
                        ? "Confirm switch"
                        : "确认切换实例"
                      : en
                        ? "Preview instance"
                        : "预览实例"
                    : t("保存")}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
