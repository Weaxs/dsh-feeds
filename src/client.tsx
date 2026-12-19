import type { ReaderApi } from "./types.ts";
type ClientContext = {
  locale: {
    register(id: string, labels: Record<string, { title: string }>): () => void;
    bind(id: string): (key: string) => string;
    subscribe(fn: () => void): () => void;
    getSnapshot(): { active: string };
  };
  remote: {
    $mount(config: object): Promise<void>;
    dshFeeds: Record<
      string,
      (
        input?: object,
      ) => Promise<{ ok: boolean; error?: { message: string }; value: unknown }>
    >;
  };
  slots: {
    inject(slot: string, fn: () => unknown): void;
    register(options: object, component: React.ElementType): void;
  };
  effect(fn: () => () => void, name: string): void;
  inject(dependencies: string[], fn: (scope: ClientContext) => void): void;
  get(key: "pluginNavigation"): { openBundle(name: string): void } | undefined;
  get(key: "uiWorkspace"): {
    startSession(
      id: undefined,
      options: { prompt: string; whenDraftExists: "append" },
    ): void;
  };
};
import { Language } from "./i18n.ts";
import { useSyncExternalStore, useLayoutEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { FeedsIcon } from "./FeedsIcon.tsx";
import { methods, noRequest } from "./common.ts";
import { Reader } from "./reader.tsx";
import css from "./style.css";
const pkg = "dsh-feeds",
  service = "dshFeeds";
export const inject = ["slots", "layout", "remote", "locale", "theme"];
const codec = {
  mode: "strict",
  typeSymbol: pkg + "#json",
  create: () => ({
    parse: (x: unknown) => x,
    safeParse: (data: unknown) => ({ success: true, data }),
  }),
};
export async function apply(ctx: ClientContext) {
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
      parameters: noRequest.has(method)
        ? []
        : [{ name: "request", wire: "request", source: "json", codec }],
      result: { mode: "src-json" },
      cancellation: { parameter: "signal" },
    })),
  });
  ctx.inject(["remote.dshFeeds"], (scope) => {
    const api = Object.fromEntries(
      methods.map((method) => [
        method,
        async (request = {}) => {
          const res = noRequest.has(method)
            ? await scope.remote.dshFeeds[method]()
            : await scope.remote.dshFeeds[method](request);
          if (!res.ok) throw Error(res.error?.message || "订阅服务调用失败");
          return res.value;
        },
      ]),
    ) as unknown as ReaderApi;
    api.openPlugin = () => {
      try {
        const navigation = scope.get("pluginNavigation");
        if (!navigation?.openBundle) return false;
        navigation.openBundle(pkg);
        return true;
      } catch {
        return false;
      }
    };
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
        () => <FeedsIcon size={18} />,
      ),
    );
  });
}
// Earlier DSH layouts expose the active palette on the document.
function useDocumentTheme() {
  return useSyncExternalStore(
    (notify) => {
      const observer = new MutationObserver(notify);
      observer.observe(document.body, {
        attributeFilter: ["data-ds-dark-theme"],
      });
      return () => observer.disconnect();
    },
    () => (document.body.hasAttribute("data-ds-dark-theme") ? "dark" : "light"),
  );
}
function Panel({
  useTheme = useDocumentTheme,
  api,
  locale,
}: {
  useTheme?: (
    select: (s: { active: { colorScheme: string } }) => string,
  ) => string;
  api: ReaderApi;
  locale: ClientContext["locale"];
}) {
  const scheme = useTheme((s) => s.active.colorScheme);
  const lang =
    useSyncExternalStore(
      (cb) => locale.subscribe(cb),
      () => locale.getSnapshot().active,
    ) === "zh"
      ? "zh"
      : "en";
  const ref = useRef<HTMLDivElement>(null),
    [root, setRoot] = useState<ShadowRoot>();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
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
      data-scheme={scheme}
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
