import type {
  ReaderApi,
  TranslationRequest,
  TranslationLine,
} from "./types.ts";
import { messageOf } from "./i18n.ts";

// A slow preview may learn about a shared refusal after the article has
// already recovered its title. Keep those results only while calls overlap.
const active = new Map<
  string,
  { users: number; retries: Map<string, Promise<TranslationLine>> }
>();

export async function translateVisible(
  api: Pick<ReaderApi, "translatePost">,
  request: TranslationRequest,
  live: (offset: number) => boolean,
) {
  const offsets = request.offsets ?? [0, 1];
  async function fetchLines(indices: number[]): Promise<TranslationLine[]> {
    try {
      return await api.translatePost({
        ...request,
        partial: true,
        offsets: indices,
      });
    } catch (e) {
      const failed: TranslationLine[] = [];
      for (const i of indices) failed[i] = { error: messageOf(e) };
      return failed;
    }
  }
  const work = active.get(request.id) ?? {
    users: 0,
    retries: new Map<string, Promise<TranslationLine>>(),
  };
  active.set(request.id, work);
  work.users++;
  try {
    const values = await fetchLines(offsets);
    for (const i of offsets) {
      const value = values[i];
      if (typeof value === "string" || !value.retryGroup) continue;
      let retry = work.retries.get(value.retryGroup);
      if (!retry && !live(i)) {
        delete values[i];
        continue;
      }
      if (!retry) {
        retry = fetchLines([i]).then((result) => result[i]);
        work.retries.set(value.retryGroup, retry);
      }
      const result = await retry;
      values[i] = result;
      if (typeof result !== "string" && !result.refused) break;
    }
    return {
      lines: values.map((v) => (typeof v === "string" ? v : "")),
      errors: values.map((v) => (typeof v === "string" ? "" : v.error)),
    };
  } finally {
    work.users--;
    if (work.users === 0) active.delete(request.id);
  }
}
