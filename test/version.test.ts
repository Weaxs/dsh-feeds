import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { releaseVersion, releaseMetadata } from "../version.ts";
test("release tags preserve npm semver and reject malformed tags", () => {
  for (const v of ["1.2.3", "0.1.0-rc.1", "3.2.1-beta-x.0"]) {
    assert.equal(releaseVersion(v), v);
    assert.equal(releaseVersion("v" + v), v);
  }
  for (const tag of [
    "",
    "latest",
    "v01.2.3",
    "v1.2",
    "v1.2.3-rc.01",
    "v1.2.3+build",
    "v1.2.3\n",
    "../v1.0.0",
    "v1.0.0-rc..1",
  ])
    assert.throws(() => releaseVersion(tag));
});
test("no package version in source or lock root", () => {
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(pkg.private, true);
  for (const m of [pkg, lock, lock.packages[""]])
    assert.ok(!Object.hasOwn(m, "version"));
});
test("release channels keep prereleases off latest", () => {
  assert.deepEqual(releaseMetadata("v1.2.3", false), {
    file: "dsh-feeds-1.2.3.tgz",
    channel: "latest",
  });
  assert.equal(releaseMetadata("v1.2.3-rc.1", false).channel, "next");
  assert.equal(releaseMetadata("1.2.3", true).channel, "next");
});
