import { methods, noRequest } from "./src/common.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { releaseVersion } from "./version.ts";
const tag = process.env.RELEASE_TAG;
const version = releaseVersion(
  tag ?? JSON.parse(readFileSync("dist/package.json", "utf8")).version,
);
const file = "dsh-feeds-" + version + ".tgz";
const tar = (...args: string[]) =>
  execFileSync("tar", args, { encoding: "utf8" });
const files = tar("-tzf", file).trim().split("\n");
const read = (path: string) => tar("-xOzf", file, "package/" + path);
const pkg = JSON.parse(read("package.json"));
assert.equal(pkg.name, "dsh-feeds");
assert.equal(pkg.engines.dsh, "*");
assert.equal(pkg.version, version);
assert.equal(pkg.private, undefined);
assert.equal(pkg.scripts, undefined);
assert.equal(pkg.main, "lib/host-" + version + ".js");
assert.equal(pkg.exports["."], "./" + pkg.main);
assert.equal(pkg.exports["./client"], "./lib/client.js");
assert.equal(pkg.exports["./locale/*.json"], "./locale/*.json");
for (const [lang, title] of Object.entries({ zh: "订阅", en: "Feeds" })) {
  const { meta } = JSON.parse(read("locale/" + lang + ".json"));
  assert.equal(meta.title, title);
  assert.ok(meta.description.trim());
}
assert.equal(pkg.exports["./icon"], "./icon.svg");
assert.match(read("icon.svg"), /<svg\b/);
assert.ok(read("cordis.patch.yml").includes("id: dsh-feeds-" + version + "\n"));
assert.deepEqual(files.filter((f) => f.endsWith(".js")).sort(), [
  "package/lib/client.js",
  "package/" + pkg.main,
]);
assert.ok(
  files.every((f) =>
    /^package\/(lib\/[^/]+|locale\/(en|zh)\.json|icon\.svg|package\.json|cordis\.patch\.yml|README\.md|THIRD_PARTY\.txt)$/.test(
      f,
    ),
  ),
);
// DSH derives JSON wire names from the bundled method signatures.
const bundledHost = read(pkg.main);
for (const method of methods) {
  const args = noRequest.has(method) ? "" : "request";
  assert.ok(
    bundledHost.includes("async " + method + "(" + args + ") {"),
    "Unexpected remote signature: " + method,
  );
}
console.log("Verified", file);
