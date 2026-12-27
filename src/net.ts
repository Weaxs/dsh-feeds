import { isRoam } from "./platform.ts";
import type { Validators } from "./types.ts";
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import ip from "ipaddr.js";
import { webUrl, weiboPhoto } from "./common.ts";
export type ConditionalRequest = {
  previous?: Validators;
  current?: Validators;
  unchanged?: boolean;
};
export async function download(
  url: string,
  hub = "",
  hops = 0,
  profile: "jike" | "xhsBrowser" | false = false,
  conditional?: ConditionalRequest,
): Promise<string> {
  const u = new URL(url);
  if (!webUrl(url) || hops > 5) throw Error("订阅地址或重定向无效");
  const previous = conditional?.previous;
  const validators = previous?.url === u.href ? previous : undefined;
  const res = await openResponse(u, hub, false, validators);
  if (
    res.statusCode === 304 &&
    conditional &&
    (validators?.etag || validators?.modified)
  ) {
    res.resume();
    conditional.unchanged = true;
    return "";
  }
  if (
    res.statusCode &&
    res.statusCode >= 300 &&
    res.statusCode < 400 &&
    res.headers.location
  ) {
    res.destroy();
    const next = new URL(res.headers.location, url);
    if (
      u.hostname === "rsshub.app" &&
      u.pathname.startsWith("/twitter/") &&
      next.hostname === "google.com" &&
      next.pathname === "/404"
    )
      throw Error(
        "rsshub.app 将 X 请求重定向到了 404 页面。请换用支持 X 的 RSSHub 实例。",
      );
    if (profile) {
      if (
        next.protocol !== "https:" ||
        next.port ||
        next.username ||
        next.password
      )
        throw Error("请检查主页地址和平台");
      if (profile === "jike") {
        const user = next.pathname.match(/^\/users?\/([\w-]+)\/?$/i);
        if (
          user &&
          ["m.okjike.com", "okjike.com", "www.okjike.com"].includes(
            next.hostname,
          )
        )
          return user[1];
        if (next.hostname === "okjk.co")
          return download(next.href, "", hops + 1, profile);
        throw Error("请使用即刻个人主页链接 / Use a Jike profile link");
      }
      if (
        ["www.xiaohongshu.com", "xiaohongshu.com"].includes(next.hostname) &&
        next.pathname.startsWith("/user/profile/")
      )
        return next.pathname.split("/")[3];
      if (
        ![
          "xhslink.com",
          "www.xhslink.com",
          "www.xiaohongshu.com",
          "xiaohongshu.com",
        ].includes(next.hostname)
      )
        throw Error("请检查主页地址和平台");
    }
    return download(next.href, "", hops + 1, profile, conditional);
  }
  if (profile) {
    res.destroy();
    throw Error("请检查主页地址和平台");
  }
  if (res.statusCode !== 200) {
    if (res.statusCode === 503 && u.pathname.includes("/twitter/user/")) {
      let body = "";
      for await (const chunk of res) {
        body += chunk.toString();
        if (body.length >= 16384) break;
      }
      if (body.includes("Twitter API is not configured"))
        throw Error("该 RSSHub 实例未配置 X 接口，请换用支持 X 的实例。");
      if (body.includes("x.com shows logged-out visitors no posts"))
        throw Error(
          "该实例未登录 X，无法读取这个账号的动态。请换用已配置 X 授权的实例。",
        );
    }
    res.destroy();
    throw Error("HTTP " + res.statusCode + " · 请检查订阅地址或实例状态");
  }
  if (conditional)
    conditional.current = {
      url: u.href,
      etag: res.headers.etag,
      modified: res.headers["last-modified"],
    };
  const buf = await readBody(res);
  const charset =
    /charset=["']?([\w-]+)/i.exec(res.headers["content-type"] ?? "")?.[1] ||
    /encoding=["']([\w-]+)/i.exec(buf.toString("ascii", 0, 100))?.[1] ||
    "utf-8";
  return new TextDecoder(charset).decode(buf);
}

// Some TUN resolvers map domain names into the benchmarking network.
export function publicDestination(host: string, address: string) {
  const ipAddress = ip.process(address);
  return (
    ipAddress.range() === "unicast" ||
    (!ip.isValid(host) &&
      ipAddress.kind() === "ipv4" &&
      ipAddress.match(ip.parse("198.18.0.0"), 15))
  );
}
async function openResponse(
  u: URL,
  hub: string,
  image: false | "weibo" | "public" = false,
  validators?: Validators,
) {
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const results = await lookup(host, { all: true });
  const local =
    hub &&
    new URL(hub).origin === u.origin &&
    ["localhost", "127.0.0.1", "::1"].includes(host);
  const addr = results
    .filter((r) =>
      local
        ? ip.process(r.address).range() === "loopback"
        : publicDestination(host, r.address),
    )
    .sort((a, b) => a.family - b.family)[0];
  if (!addr) throw Error("请使用公开地址");
  return new Promise<http.IncomingMessage>((resolve, reject) => {
    const client = u.protocol === "https:" ? https : http;
    client
      .get(
        u,
        {
          agent: false,
          signal: AbortSignal.timeout(18000),
          family: addr.family,
          lookup: (_h, _o, cb) => cb(null, addr.address, addr.family),
          headers: image
            ? {
                ...(image === "weibo" ? { Referer: "https://weibo.com/" } : {}),
                "User-Agent": "Mozilla/5.0",
                Accept: "image/*",
              }
            : {
                ...(validators?.etag
                  ? { "If-None-Match": validators.etag }
                  : {}),
                ...(validators?.modified
                  ? { "If-Modified-Since": validators.modified }
                  : {}),
                "User-Agent": isRoam
                  ? "Pi-Roam-Feeds/0.1 RSS Reader"
                  : "DSH-Feeds/0.1 RSS Reader",
                Accept:
                  "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
              },
        },
        resolve,
      )
      .on("error", reject);
  });
}
async function readBody(res: http.IncomingMessage) {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (let part of res) {
    length += part.length;
    if (length > 12 * 1024 * 1024) throw Error("订阅响应超过 12 MiB");
    chunks.push(part);
  }
  return Buffer.concat(chunks);
}
export async function downloadWeiboImage(url: string) {
  if (!weiboPhoto(url)) throw Error("订阅地址或重定向无效");
  const res = await openResponse(new URL(url), "", "weibo");
  if (res.statusCode !== 200) {
    res.destroy();
    throw Error("HTTP " + res.statusCode);
  }
  return imageData(await readBody(res));
}
export async function downloadPublicImage(
  url: string,
  hops = 0,
): Promise<string> {
  if (!webUrl(url) || hops > 5) throw Error("订阅地址或重定向无效");
  const res = await openResponse(new URL(url), "", "public");
  const status = res.statusCode ?? 0;
  if (status !== 200) {
    res.destroy();
    if (status >= 300 && status < 400 && res.headers.location)
      return downloadPublicImage(
        new URL(res.headers.location, url).href,
        hops + 1,
      );
    throw Error("HTTP " + status);
  }
  return imageData(await readBody(res)) || "";
}
export function imageData(bytes: Buffer) {
  if (bytes.length >= 22 && bytes.readUInt32LE(0) === 0x10000) {
    const count = bytes.readUInt16LE(4);
    const size = bytes.readUInt32LE(14);
    const offset = bytes.readUInt32LE(18);
    if (
      count &&
      size &&
      offset >= 6 + count * 16 &&
      offset + size <= bytes.length
    )
      return "data:image/x-icon;base64," + bytes.toString("base64");
  }
  const mime =
    bytes.subarray(0, 3).toString("hex") === "ffd8ff"
      ? "jpeg"
      : bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
        ? "png"
        : bytes.subarray(0, 4).toString() === "RIFF" &&
            bytes.subarray(8, 12).toString() === "WEBP"
          ? "webp"
          : /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString())
            ? "gif"
            : null;
  if (mime) return "data:image/" + mime + ";base64," + bytes.toString("base64");
}
