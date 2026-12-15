import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { translate } from "../src/i18n.ts";
import { kinds, examples } from "../src/common.ts";
test("both locales cover reader, settings and subscription prompts", () => {
  const keys = [...Object.values(kinds), ...Object.values(examples)];
  for (const file of ["reader.tsx", "forms.tsx"]) {
    const source = readFileSync(
      new URL("../src/" + file, import.meta.url),
      "utf8",
    );
    for (const m of source.matchAll(/\bt\(\s*"([^"]+)"/g)) keys.push(m[1]);
  }
  for (const key of keys) {
    assert.equal(translate("zh", key), key);
    assert.doesNotMatch(translate("en", key), /\p{Script=Han}/u, key);
  }
  assert.equal(translate("en", "订阅"), "Feeds");
});
