import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  appView,
  plugin,
  useAction,
  useHeld,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import {
  composerPart,
  SessionParts,
  sidePart,
  type ComposerButtonProps,
  type SidePartProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Composer } from "@earendil-works/elanor-react";
import { FeedsIcon } from "../src/FeedsIcon.tsx";
import { ReaderPanel } from "../src/panel.tsx";
import { methods } from "../src/common.ts";
import type { ReaderApi } from "../src/types.ts";
import { feeds, ReaderRemote, Share } from "./plugin.ts";

const messages = feeds.messages({
  en: {
    title: "Feeds",
    denied: "Only the Pi owner can open Feeds.",
    loading: "Loading feeds…",
  },
  "zh-Hans": {
    title: "订阅",
    denied: "仅 Pi 所有者可访问订阅。",
    loading: "正在加载订阅…",
  },
});
const composers = new Map<
  ReturnType<typeof Composer.useActions>,
  ComposerButtonProps["where"]
>();
type Pane = SidePartProps<undefined>;
function DraftTarget({ where }: ComposerButtonProps) {
  const actions = Composer.useActions();
  useEffect(() => {
    if (!where.session || !where.conversation) return;
    composers.set(actions, where);
    return () => {
      composers.delete(actions);
    };
  }, [where, actions]);
  return null;
}

function subscribe(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true });
  observer.observe(document.body, { attributes: true });
  const media = matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", notify);
  return () => {
    observer.disconnect();
    media.removeEventListener("change", notify);
  };
}
function scheme() {
  const value = getComputedStyle(document.body).colorScheme;
  return value === "dark" ||
    (value !== "light" && matchMedia("(prefers-color-scheme: dark)").matches)
    ? "dark"
    : "light";
}
const read = [] as const;
function Permission({
  session,
  zh,
}: {
  session: Pane["session"];
  zh: boolean;
}) {
  const [pane] = useState(() => crypto.randomUUID());
  const grant = useHeld(Share, { session, pane }, ["active", "mine"]);
  const held = grant.kind === "ready" ? grant.held : undefined;
  const { overlap, error } = useAction(held);
  const target = held?.plain;
  const mine = held?.data.mine;
  useEffect(() => {
    if (!target || !mine) return;
    const timer = setInterval(() => {
      void overlap((ctx) => target.renew({}, ctx));
    }, 10000);
    return () => clearInterval(timer);
  }, [target, mine, overlap]);

  return (
    <label
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "7px 12px",
        fontSize: 12,
      }}
    >
      <input
        type="checkbox"
        disabled={!target}
        checked={held?.data.active ?? false}
        onChange={(e) => {
          const enabled = e.currentTarget.checked;
          if (target) void overlap((ctx) => target.set({ enabled }, ctx));
        }}
      />
      {zh
        ? "允许本会话的 AI 读取全部订阅"
        : "Let this session’s AI read all feeds"}
      {held?.data.active &&
        !mine &&
        (zh ? "（其他侧栏已授权）" : " (enabled in another pane)")}
      {error ||
        (!held &&
          grant.kind !== "loading" &&
          (zh ? "授权失败" : "Access failed"))}
    </label>
  );
}
function View({ pane }: { pane?: Pane }) {
  const { t, locale } = useMessages(messages);
  const hold = useHeld(ReaderRemote, {}, read);
  const held = hold.kind === "ready" ? hold.held : undefined;
  const remote = held?.plain;
  const { overlap } = useAction(held);
  const theme = useSyncExternalStore(subscribe, scheme);
  const session = pane?.session,
    conversation = pane?.conversation;
  const api = useMemo(() => {
    if (!remote) return;
    const api = Object.fromEntries(
      [...methods, "image"].map((name) => [
        name,
        async (request = {}) => {
          const result = await overlap((ctx) =>
            remote.request({ name, body: JSON.stringify(request) }, ctx),
          );
          if (result.kind === "failed") throw Error(result.error);
          const response = JSON.parse(result.value);
          if (response.error) throw Error(response.error);
          return response.value;
        },
      ]),
    ) as unknown as ReaderApi;
    api.openPlugin = () => false;
    api.ask = (prompt) => {
      const targets = [...composers].filter(
        ([, where]) =>
          where.session === session && where.conversation === conversation,
      );
      if (!session || !conversation || targets.length !== 1)
        throw Error("No matching composer");
      const [editor] = targets[0];
      if (!editor.insert(prompt, { at: "end", startLine: true }))
        throw Error("Draft unavailable");
      editor.focus({ at: "end" });
    };
    return api;
  }, [remote, overlap, session, conversation]);
  if (!api)
    return (
      <p>
        {hold.kind === "failed"
          ? hold.error
          : hold.kind === "loading"
            ? t("loading")
            : t("denied")}
      </p>
    );
  const zh = !!locale?.startsWith("zh");
  const reader = (
    <ReaderPanel api={api} lang={zh ? "zh" : "en"} scheme={theme} />
  );
  if (!pane) return reader;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: 0,
        width: "100%",
      }}
    >
      <Permission session={pane.session} zh={zh} />
      {reader}
    </div>
  );
}

export default defineFacet((_host, self) => {
  self.contribute(Translations, messages.translations);
  const title = messages.message("title");
  appView(self, {
    id: feeds.app("reader"),
    title,
    icon: FeedsIcon,
    component: () => <View />,
  });
  self.contribute(SessionParts, [
    sidePart({
      token: plugin("pi-roam-feeds").sidePart<undefined>("reader"),
      title,
      icon: FeedsIcon,
      component: (pane) => (
        <View
          key={JSON.stringify([pane.session, pane.conversation])}
          pane={pane}
        />
      ),
    }),
  ]);
  composerPart(self, {
    slot: "footer",
    part: feeds.id("draft"),
    component: DraftTarget,
  });
});
