import { build } from "esbuild";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  rmSync,
} from "node:fs";
import { releaseVersion } from "../version.ts";

const version = process.env.RELEASE_TAG
  ? releaseVersion(process.env.RELEASE_TAG)
  : `0.0.0-dev.${Date.now()}`;
const { name, devDependencies } = JSON.parse(
  readFileSync("roam/package.json", "utf8"),
);
const { dependencies } = JSON.parse(readFileSync("package.json", "utf8"));
const out = "roam/dist";
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const file of ["plugin.ts", "README.md"])
  copyFileSync(`roam/${file}`, `${out}/${file}`);
copyFileSync("THIRD_PARTY.txt", `${out}/THIRD_PARTY.txt`);
const description = "RSS, Atom, RSSHub and social feeds for Pi Roam";
const write = (file: string, manifest: object) =>
  writeFileSync(`${out}/${file}`, `${JSON.stringify(manifest, null, 2)}\n`);
write("tsconfig.json", {
  extends: "@earendil-works/pi-roam/tsconfig.plugin.json",
  include: ["*.ts", "*.tsx"],
});
write("plugin.json", {
  name,
  version,
  description,
  title: "Feeds",
  requires: ["pi.transcript", "pi.harness"],
});
write("package.json", {
  name,
  version,
  description,
  devDependencies,
  type: "module",
  keywords: ["pi-roam-plugin", "rss", "atom", "rsshub"],
  dependencies,
  peerDependencies: {
    "@earendil-works/pi-roam": `^${devDependencies["@earendil-works/pi-roam"]}`,
  },
});
for (const file of ["server.ts", "web.tsx", "worker.ts"]) {
  const server = file !== "web.tsx";
  await build({
    entryPoints: [`roam/${file}`],
    outfile: `${out}/${file}`,
    bundle: true,
    platform: server ? "node" : "browser",
    format: "esm",
    target: server ? "node24" : "chrome120",
    jsx: "automatic",
    loader: { ".css": "text" },
    alias: { "playwright-core": "./roam/chromium.ts" },
    external: [
      "./plugin.ts",
      "@earendil-works/*",
      "react",
      "react/*",
      "react-dom",
    ],
    define: {
      "import.meta.main": "false",
      __FEEDS_ROAM__: "true",
      __FEEDS_VERSION__: JSON.stringify(version),
    },
    legalComments: "eof",
  });
}
