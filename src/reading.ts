import type { Block } from "./types.ts";
export const links =
  /(?:https?:\/\/|www\.)[^\s]+|\b(?:[\w-]+\.)+[a-z]{2,}\/[^\s]*/gi;

export function prose(text: string) {
  return text.replace(links, "").trim();
}

// Keep stand-alone links in the original flow, even for posts stored as a single block.
export function readingBlocks(body: Block[]) {
  return body.flatMap((block) => {
    if (!block.text || block.code) return [block];
    const out = [];
    for (const paragraph of block.text.split(/\r?\n[ \t]*\r?\n+/)) {
      let last;
      for (const line of paragraph.split(/\r?\n/)) {
        if (!line.trim()) continue;
        const linkOnly = !prose(line);
        if (last && last.linkOnly === linkOnly) last.text += "\n" + line;
        else {
          last = { ...block, text: line, linkOnly };
          out.push(last);
        }
      }
    }
    return out;
  });
}

export function translationParts(item: {
  body: Block[];
  title?: string;
  social?: boolean;
}) {
  const lines = [
    item.social ? "" : prose(item.title ?? ""),
    ...readingBlocks(item.body).map((b) =>
      b.text && !b.code ? prose(b.text) : "",
    ),
  ];
  const parts: { start: number; lines: string[] }[] = [];
  let size = 0;
  for (const [index, line] of lines.entries()) {
    if (
      !parts.length ||
      (size && size + line.length > 3000) ||
      parts.at(-1)!.lines.length >= 32
    ) {
      parts.push({ start: index, lines: [] });
      size = 0;
    }
    parts.at(-1)!.lines.push(line);
    size += line.length;
  }
  return parts;
}

export function readingMinutes(text: string) {
  return (
    (text.match(/\p{Script=Han}/gu) || []).length / 400 +
    (text.match(/[a-zA-Z]+/g) || []).length / 220
  );
}
