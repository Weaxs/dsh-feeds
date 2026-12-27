import { browserIssues } from "./common.ts";
import { createContext, useContext } from "react";
export const Language = createContext("zh");
export const chromeExit =
  "登录后请完全退出专用 Chrome。Mac 按 ⌘Q，Windows 按 Alt+F 再按 X。";
export const english: Record<string, string> = {
  分组名称不能为空: "Enter a group name",
  分组已存在: "This group already exists",
  撤销已过期: "Undo expired",
  无法提取全文: "Could not extract the article",
  重命名: "Rename",
  返回: "Back",
  标记为已读: "Mark as read",
  "未发现 RSS 或 Atom 链接，请填写订阅地址":
    "No RSS or Atom link found. Enter the feed URL.",
  请检查模型配置: "Check your model settings.",
  模型输出格式有误: "Invalid model output",
  自动翻译: "Automatic translation",
  未读或点开的列表项: "Unread or opened list items",
  可见正文: "Visible article",
  翻译偏好: "Translation preferences",
  跳过目标语言内容: "Skip text in the target language",
  "在本机缓存译文，7 天未使用后清理":
    "Cache translations locally until unused for 7 days",
  "可在管理订阅中单独设置自动翻译范围。":
    "Override automatic translation per feed.",
  "DSH 运行时在后台自动刷新": "Refresh in the background while DSH is running",
  "RSS 和 RSSHub 每 30 分钟，浏览器来源每小时。":
    "RSS and RSSHub every 30 minutes, browser feeds hourly.",
  内容过滤和去重: "Filtering and duplicates",
  "合并相同链接、正文或长标题":
    "Group matching links, bodies or long headlines",
  智能过滤规则: "AI filtering rules",
  "例如：隐藏抽奖，突出显示关于 AI 的文章":
    "Hide giveaways and highlight AI stories",
  "留空关闭。填写后，当前列表的来源、标题和摘要将发送给所选模型，可能计费。隐藏内容可恢复查看。":
    "Leave blank to disable. Sources, titles and previews in this list are sent to the selected model and may incur charges. Hidden items remain accessible.",
  自动识别: "Detect automatically",
  "粘贴网址、主页链接或分享文案": "Paste a site, profile URL or shared text",
  高级选项: "Advanced",
  "已订阅，查看已有订阅": "Already subscribed · Open feed",
  跟随阅读设置: "Use reading settings",
  列表和正文: "List and article",
  仅列表: "List only",
  仅正文: "Article only",
  上一张: "Previous image",
  下一张: "Next image",

  "Instagram · 浏览器动态": "Instagram · Browser",
  "Instagram 用户名或个人主页": "Instagram username or profile URL",
  "请输入 Instagram 个人主页或用户名":
    "Enter an Instagram profile URL or username",
  "知乎 · 浏览器动态": "Zhihu · Activity via browser",
  "微博 · 用户动态": "Weibo · Posts",
  "且慢 · 用户动态": "Qieman · Posts",
  "且慢个人主页或用户 ID": "Qieman profile URL or user ID",
  "且慢动态受限，请登录有查看权限的账号。":
    "These Qieman posts are restricted. Sign in with an account that has access.",
  "小红书 · 用户笔记": "Xiaohongshu · Notes",
  "数字 UID 或微博个人主页": "Numeric UID or Weibo profile URL",
  "主页 ID 或小红书完整主页地址": "Profile ID or full Xiaohongshu profile URL",
  "未读到主页动态，请确认登录状态和访问权限。":
    "No posts found. Check your sign-in and access.",
  [browserIssues.blocked]: "Access denied. Check the dedicated Chrome window.",
  "该平台限制了当前访问，请在浏览器中检查。":
    "Access restricted by this platform. Check in Chrome.",
  "无法打开登录页，请检查网络或取消自动关闭后重试。":
    "Could not open the sign-in page. Check your connection or uncheck automatic closing and try again.",
  "专用 Chrome 已打开，请先退出再重新登录。":
    "Quit the open dedicated Chrome instance before signing in again.",
  "且慢暂时无法加载动态，请稍后重试。":
    "Qieman could not load posts. Try again later.",
  "专用 Chrome 正在登录，请退出后再刷新。":
    "Sign-in is in progress. Quit the dedicated Chrome instance before refreshing.",
  [chromeExit]:
    "After signing in, quit the dedicated Chrome instance. On Mac, press ⌘Q. On Windows, press Alt+F, then X.",
  "退出后将自动预览。": "Feeds will preview the profile automatically.",
  "退出后将自动刷新该平台的订阅。":
    "Feeds will refresh this platform’s feeds automatically.",
  "退出后请重新预览。": "Then preview again.",
  停止等待: "Stop waiting",
  获取方式: "Source",
  "打开 Chrome 登录": "Open Chrome to sign in",
  "浏览器登录（默认）": "Browser sign-in (default)",
  "在 Chrome 中检查访问权限": "Check access in Chrome",
  "无法启动订阅专用 Chrome，请确认已安装并关闭旧的登录窗口。":
    "Could not start Chrome. Check that it is installed and close the previous sign-in window.",
  "请在专用 Chrome 中完成登录并关闭窗口，再重试。":
    "Sign in using the dedicated Chrome window, close it and try again.",
  "未读到该账号的原创动态，请检查用户名、访问权限或切换至 RSSHub。":
    "No original posts found. Check the username and access, or try RSSHub.",
  "无法打开 X，请检查网络连接。": "Could not load X. Check your connection.",
  订阅: "Feeds",
  订阅服务调用失败: "Could not reach Feeds",
  全部订阅: "All feeds",
  全部未读: "Unread",
  我的收藏: "Starred",
  "管理 ": "Manage ",
  "折叠或展开 ": "Toggle ",
  刚刚: "Just now",
  " 分钟前": " min ago",
  " 小时前": " hr ago",
  查看原文: "Open original",
  "正在翻译…": "Translating…",
  重试: "Retry",
  收藏: "Star",
  已收藏: "Starred",
  已到列表边界: "No more items",
  刷新完成: "Feeds refreshed",
  添加订阅: "Add feed",
  阅读设置: "Reading settings",
  切换订阅栏: "Toggle subscriptions",
  搜索: "Search",
  刷新: "Refresh",
  只看未读: "Unread only",
  当前列表全部已读: "Mark all as read",
  切换详情栏: "Toggle reader",
  "搜索标题、来源或正文": "Search titles, feeds or text",
  加载更多: "Load more",
  当前列表暂无内容: "No items here",
  还没有订阅: "No subscriptions yet",
  刷新订阅: "Refresh feeds",
  "＋ 添加订阅": "+ Add feed",
  "设置与 OPML 导入": "Settings & OPML import",
  "专注阅读 / 返回列表": "Focus mode / Back to list",
  显示译文: "Show translation",
  隐藏译文: "Hide translation",
  请重试: "Please try again",
  切换字号: "Change font size",
  切换已读: "Toggle read status",
  "上一篇 K": "Previous (K)",
  "下一篇 J": "Next (J)",
  选择一篇文章: "Select an article",
  设置与导入: "Settings & import",
  设置已保存: "Settings saved",
  已更新: "Feed updated",
  已订阅: "Subscribed",
  管理订阅: "Manage feed",
  关闭: "Close",
  翻译模型: "Translation model",
  刷新模型列表: "Reload models",
  "跟随 Pi CLI 默认模型": "Use Pi CLI default",
  "正在读取 Pi CLI 模型…": "Loading models from Pi CLI…",
  "请先在 Pi CLI 设置默认模型": "Set a default model in Pi CLI first",
  "Pi Roam 运行时在后台自动刷新": "Refresh in the background while Pi Roam is running",
  "跟随 DSH 默认模型": "Use DSH default",
  "（未加载）": " (not loaded)",
  "正在读取 DSH 模型…": "Loading models from DSH…",
  目标语言: "Target language",
  自动翻译可见列表和点开的正文:
    "Auto-translate visible items and articles you open",
  "需要翻译的文本会发送到所选模型，可能产生费用。关闭自动翻译后，仍可点正文顶部的翻译图标手动翻译。":
    "Text is sent to the selected model and may incur charges. With automatic translation off, use the translation icon to translate the current article.",
  "RSSHub 实例地址（仅此订阅）": "RSSHub instance URL for this feed only",
  "rsshub.app 将 X 请求重定向到了 404 页面。请换用支持 X 的 RSSHub 实例。":
    "rsshub.app redirected this X request to a 404 page. Try an RSSHub instance with X support.",
  "该 RSSHub 实例未配置 X 接口，请换用支持 X 的实例。":
    "This RSSHub instance has no X API configured. Try one with X support.",
  "该实例未登录 X，无法读取这个账号的动态。请换用已配置 X 授权的实例。":
    "This instance cannot read this account’s posts while signed out. Try an instance with X authorization.",
  "RSSHub 实例地址": "RSSHub instance URL",
  "用于新订阅。Instagram、X、即刻和知乎路由的可用性取决于该实例。":
    "Applies to new feeds. Instagram, X, Jike and Zhihu availability depends on this instance.",
  "导入 OPML": "Import OPML",
  "导出 OPML": "Export OPML",
  订阅方式: "Feed type",
  "通过 RSSHub 获取 · ": "Via RSSHub · ",
  名称: "Name",
  分组: "Group",
  未分组: "Ungrouped",
  "新建分组…": "New group…",
  新分组名称: "New group name",
  已取消订阅: "Unsubscribed",
  "再次点击确认删除该源的文章、收藏与译文":
    "Click again to delete this feed, its articles, stars and translations",
  取消订阅: "Unsubscribe",
  "处理中…": "Working…",
  确认订阅: "Subscribe",
  预览订阅: "Preview feed",
  保存: "Save",
  "RSSHub 路由": "RSSHub route",
  "X · 用户动态": "X · Posts",
  "即刻 · 用户动态": "Jike · Posts",
  "知乎 · 用户动态": "Zhihu · Activity",
  "知乎 · 回答": "Zhihu · Answers",
  "知乎 · 文章": "Zhihu · Articles",
  "@用户名 或 x.com 个人主页": "@username or X profile URL",
  "用户 ID 或即刻个人主页": "User ID or Jike profile URL",
  "用户 ID 或知乎个人主页": "User ID or Zhihu profile URL",
  "请填写有效的 HTTP(S) 订阅地址": "Enter a valid HTTP(S) feed URL",
  "请填写 RSSHub 实例根地址": "Enter the RSSHub instance root URL",
  未知平台: "Unknown platform",
  请检查主页地址和平台: "Check the profile URL and platform",
  "请输入有效的用户 ID": "Enter a valid user ID",
  "请填写 RSSHub 路由": "Enter an RSSHub route",
  无效路由: "Invalid route",
  订阅已移除: "Feed removed",
  文章不存在: "Article not found",
  操作无效: "Invalid action",
  "内容不是有效的订阅 XML": "Invalid feed XML",
  "未识别到 RSS 或 Atom 内容，请确认地址及实例状态":
    "No RSS or Atom feed found. Check the URL and instance.",
  无标题: "Untitled",
  未发现可导入的订阅: "No feeds found to import",
  已经订阅过这个地址: "Already subscribed to this feed",
  不能转发带凭据的路由: "Cannot forward a route containing credentials",
  请重新预览: "Preview the feed again",
  订阅名称不能为空: "Enter a feed name",
  无效目标语言: "Invalid target language",
  "请检查 RSSHub 实例地址": "Check the RSSHub instance URL",
  "请先在 DSH 设置默认模型": "Set a default model in DSH first",
  模型拒绝处理这段内容: "The model declined to process this passage.",
  "模型请求超时，请重试": "Model request timed out. Try again.",
  模型请求已中止: "Model request was canceled.",
  "模型调用失败，请检查模型配置或重试":
    "Model request failed. Check your model settings or retry.",
  "模型译文格式有误，请重试或切换模型":
    "Invalid translation format. Retry or switch models.",
  订阅地址或重定向无效: "Invalid feed URL or redirect",
  请使用公开地址: "Use a public URL",
  请检查订阅地址或实例状态: "Check the feed URL or instance status",
  "订阅响应超过 12 MiB": "Feed response exceeds 12 MiB",
};
export const translate = (lang: string, key: string) =>
  lang === "en" && Object.hasOwn(english, key) ? english[key] : key;
export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
export function useCopy() {
  const lang = useContext(Language);
  const t = (key: string) => translate(lang, key);
  function error(s: string) {
    if (s?.endsWith(browserIssues.login))
      return (
        s.slice(0, -browserIssues.login.length) +
        (lang === "en"
          ? "Sign in using the dedicated Chrome window."
          : "请在专用 Chrome 中完成登录。")
      );
    if (!s || lang !== "en") return s;
    const index = s.lastIndexOf(" · ");
    return index < 0 ? t(s) : s.slice(0, index + 3) + t(s.slice(index + 3));
  }
  return { t, errorText: error, en: lang === "en" };
}
