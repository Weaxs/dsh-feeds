import { parseFeed, parseJike } from "./feed.ts";
import type { ParsedFeed, Validators } from "./types.ts";
import { type ConditionalRequest, download } from "./net.ts";
export async function readRSS(
  url: string,
  kind: string,
  hub: string,
  identityUrl: string,
  strictHub: boolean,
  previous?: Validators,
): Promise<ParsedFeed> {
  try {
    const request: ConditionalRequest = { previous };
    const xml = await download(
      url,
      kind === "rss" ? "" : hub,
      0,
      false,
      request,
    );
    if (request.unchanged) return { title: "", items: [], unchanged: true };
    return {
      ...parseFeed(xml, url, kind, identityUrl),
      validators: request.current,
    };
  } catch (error) {
    if (strictHub) throw error;
    const id =
      kind === "jike" &&
      url.match(/^https:\/\/rsshub\.app\/jike\/user\/([\w-]+)$/)?.[1];
    if (!id) throw error;
    const site = "https://m.okjike.com/users/" + id;
    return parseJike(await download(site), identityUrl, id);
  }
}
