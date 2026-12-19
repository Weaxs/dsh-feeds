import { address, webUrl } from "./common.ts";
import { download } from "./net.ts";

type Claim = { rank?: string; mainsnak?: { datavalue?: { value?: unknown } } };
type Hit = { id: string; label: string; description?: string };

export function profiles(claims: Record<string, Claim[]>) {
  const links = new Map<string, string>();
  for (const [key, kind] of Object.entries({
    P2002: "xBrowser",
    P2003: "instagramBrowser",
    P3579: "weiboBrowser",
    P2397: "youtube",
    P856: "rss",
  })) {
    if (!Array.isArray(claims[key])) continue;
    for (const claim of claims[key]) {
      const value = claim?.mainsnak?.datavalue?.value;
      if (claim?.rank === "deprecated" || typeof value !== "string") continue;
      try {
        if (kind === "youtube") {
          if (/^UC[\w-]{22}$/.test(value))
            links.set(
              "https://www.youtube.com/feeds/videos.xml?channel_id=" + value,
              "rss",
            );
        } else if (kind === "rss") {
          const url = webUrl(value);
          if (url && !new URL(url).search) links.set(url, kind);
        } else links.set(address(kind, value), kind);
      } catch {
        continue;
      }
    }
  }
  return [...links].map(([url, kind]) => ({ url, kind }));
}
export async function findAuthors(query: string, en: boolean, get = download) {
  const base = "https://www.wikidata.org/w/api.php?";
  const language = en ? "en" : "zh";
  if (!query.trim()) return [];
  const result = JSON.parse(
    await get(
      base +
        new URLSearchParams({
          action: "wbsearchentities",
          search: query.trim(),
          language,
          uselang: language,
          format: "json",
          limit: "5",
        }),
    ),
  );
  if (!Array.isArray(result.search)) throw Error("Wikidata");
  const hits: Hit[] = result.search
    .filter((h: Hit) => typeof h?.label === "string" && /^Q\d+$/.test(h.id))
    .slice(0, 5);
  if (!hits.length) return [];
  const { entities } = JSON.parse(
    await get(
      base +
        new URLSearchParams({
          action: "wbgetentities",
          props: "claims",
          format: "json",
          ids: hits.map((h) => h.id).join("|"),
        }),
    ),
  );
  return hits
    .map(({ id, label, description }) => ({
      id,
      label,
      description: typeof description === "string" ? description : "",
      links: profiles(entities[id]?.claims || {}),
    }))
    .filter((h) => h.links.length);
}
