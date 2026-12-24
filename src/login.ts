import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

import type { BrowserKind } from "./common.ts";
const sites: Record<BrowserKind, string> = {
  instagramBrowser: "https://www.instagram.com/",
  xBrowser: "https://x.com/home",
  zhihuBrowser: "https://www.zhihu.com/signin",
  weiboBrowser: "https://weibo.com/login.php",
  qiemanBrowser: "https://qieman.com/content/community",
  xhsBrowser: "https://www.xiaohongshu.com/",
};
export function loginUrl(kind: string) {
  if (!Object.hasOwn(sites, kind)) throw Error("未知平台");
  return sites[kind as BrowserKind];
}
// Login belongs to the user. Launch the installed browser without an automation connection.
export async function openLogin(dir: string, kinds: string[]) {
  const urls = kinds.map(loginUrl);
  const exe =
    process.platform === "darwin"
      ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
      : process.platform === "win32"
        ? [
            process.env.PROGRAMFILES,
            process.env["PROGRAMFILES(X86)"],
            process.env.LOCALAPPDATA,
          ]
            .filter((p): p is string => !!p)
            .map((p) => join(p, "Google/Chrome/Application/chrome.exe"))
            .find(existsSync)
        : "google-chrome";
  if (!exe)
    throw Error("无法启动订阅专用 Chrome，请确认已安装并关闭旧的登录窗口。");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return new Promise<import("node:child_process").ChildProcess>(
    (resolve, reject) => {
      const child = spawn(
        exe,
        [
          "--user-data-dir=" + dir,
          "--no-first-run",
          "--no-default-browser-check",
          "--new-window",
          ...urls,
        ],
        { detached: true, stdio: "ignore" },
      );
      child.once("error", () =>
        reject(
          Error("无法启动订阅专用 Chrome，请确认已安装并关闭旧的登录窗口。"),
        ),
      );
      child.once("spawn", () => {
        child.unref();
        resolve(child);
      });
    },
  );
}
