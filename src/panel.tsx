import type { ReaderApi } from "./types.ts";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Language } from "./i18n.ts";
import { Reader } from "./reader.tsx";
import css from "./style.css";

export function ReaderPanel({
  api,
  lang,
  scheme,
}: {
  api: ReaderApi;
  lang: "zh" | "en";
  scheme: string;
}) {
  const ref = useRef<HTMLDivElement>(null),
    [root, setRoot] = useState<ShadowRoot>();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const shadow = el.shadowRoot || el.attachShadow({ mode: "open" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    shadow.adoptedStyleSheets = [sheet];
    setRoot(shadow);
    if (location.protocol !== "dsh-app:") return;
    let observer = new ResizeObserver(() => {
      let r = el.getBoundingClientRect();
      el.style.paddingTop = r.left < 110 && r.top < 45 ? "40px" : "0";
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
          <Language.Provider value={lang}>
            <Reader api={api} />
          </Language.Provider>,
          root,
        )}
    </div>
  );
}
