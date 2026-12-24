import { parseFeed, parseJike } from "./feed.ts";
import { download } from "./net.ts";
export async function readRSS(
  url: string,
  kind: string,
  hub: string,
  identityUrl: string,
  strictHub: boolean,
) {
  try {
    return parseFeed(
      await download(url, kind === "rss" ? "" : hub),
      url,
      kind,
      identityUrl,
    );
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
