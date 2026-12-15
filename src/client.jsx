import { Language } from "./i18n.js";
import { useSyncExternalStore, useLayoutEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { Rss } from "lucide-react";
import { methods } from "./common.js";
import { Reader } from "./reader.jsx";
import css from "./style.css";
const pkg = "dsh-feeds",
  service = "dshFeeds";
export const inject = ["slots", "layout", "remote", "locale"];
const codec = {
  mode: "strict",
  typeSymbol: pkg + "#json",
  create: () => ({
    parse: (x) => x,
    safeParse: (data) => ({ success: true, data }),
  }),
};
export async function apply(ctx) {
  const locale = ctx.locale;
  ctx.effect(
    () =>
      locale.register(pkg, { zh: { title: "订阅" }, en: { title: "Feeds" } }),
    "dsh-feeds translations",
  );
  const t = locale.bind(pkg);
  await ctx.remote.$mount({
    package: pkg,
    descriptors: methods.map((method) => ({
      id: pkg + "#dshFeeds/" + method,
      service,
      namespace: service,
      method,
      invocation: { kind: "direct" },
      parameters: [{ name: "request", wire: "request", source: "json", codec }],
      result: { mode: "src-json" },
      cancellation: { parameter: "signal" },
    })),
  });
  ctx.inject(["remote.dshFeeds"], (scope) => {
    const api = Object.fromEntries(
      methods.map((method) => [
        method,
        async (request = {}) => {
          const res = await scope.remote.dshFeeds[method](request);
          if (!res.ok) throw Error(res.error?.message || "订阅服务调用失败");
          return res.value;
        },
      ]),
    );
    api.ask = (prompt) =>
      scope
        .get("uiWorkspace")
        .startSession(undefined, { prompt, whenDraftExists: "append" });
    scope.slots.inject("main", () =>
      scope.slots.register(
        {
          name: "main",
          key: pkg,
          locale: pkg,
          inject: () => ({ api, locale }),
        },
        Panel,
      ),
    );
    scope.slots.inject("sidebar.panellist", () =>
      scope.slots.register(
        {
          name: "sidebar.panellist",
          id: pkg,
          locale: pkg,
          label: () => t("title"),
          order: 15,
        },
        () => <Rss size={18} />,
      ),
    );
  });
}
function Panel({ api, locale }) {
  const lang =
    useSyncExternalStore(
      (cb) => locale.subscribe(cb),
      () => locale.getSnapshot().active,
    ) === "zh"
      ? "zh"
      : "en";
  const ref = useRef(),
    [root, setRoot] = useState();
  useLayoutEffect(() => {
    let el = ref.current;
    setRoot(el.shadowRoot || el.attachShadow({ mode: "open" }));
    let observer = new ResizeObserver(() => {
      let r = el.getBoundingClientRect();
      el.style.paddingTop =
        location.protocol === "dsh-app:" && r.left < 110 && r.top < 45
          ? "40px"
          : "0";
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      lang={lang}
      style={{
        height: "100%",
        width: "100%",
        minHeight: 0,
        flex: 1,
        overflow: "hidden",
        boxSizing: "border-box",
      }}
    >
      {root &&
        createPortal(
          <>
            <style>{css}</style>
            <Language.Provider value={lang}>
              <Reader api={api} />
            </Language.Provider>
          </>,
          root,
        )}
    </div>
  );
}
