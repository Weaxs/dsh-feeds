import type { Page } from "playwright-core";
import type { ParsedFeed } from "../types.ts";
import type { BrowserKind } from "../common.ts";
import { readProfile } from "../social.ts";
import { readX, xLogin } from "./x.ts";
import { qiemanLogin, readQieman } from "./qieman.ts";
import { instagram, instagramLogin } from "./instagram.ts";
import { zhihu, zhihuLogin } from "./zhihu.ts";
import { weibo, weiboLogin } from "./weibo.ts";
import { xhs, xhsLogin } from "./xhs.ts";
import type { ProfileAdapter } from "../social.ts";
export const loginMarkers: Record<string, string> = {
  xBrowser: xLogin,
  instagramBrowser: instagramLogin,
  weiboBrowser: weiboLogin,
  zhihuBrowser: zhihuLogin,
  xhsBrowser: xhsLogin,
  qiemanBrowser: qiemanLogin,
} satisfies Record<BrowserKind, string>;
export const profiles: Record<string, ProfileAdapter> = {
  instagramBrowser: instagram,
  weiboBrowser: weibo,
  xhsBrowser: xhs,
  zhihuBrowser: zhihu,
};
export const adapters: Record<
  string,
  (page: Page, url: string) => Promise<ParsedFeed>
> = {
  xBrowser: readX,
  qiemanBrowser: readQieman,
  ...Object.fromEntries(
    Object.entries(profiles).map(([kind, adapter]) => [
      kind,
      (page: Page, url: string) => readProfile(page, url, adapter),
    ]),
  ),
};
