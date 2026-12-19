import {
  readFileSync,
  writeFileSync,
  copyFileSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { build } from "esbuild";
import { releaseVersion } from "./version.ts";

const tag = process.env.RELEASE_TAG;
if (process.env.GITHUB_EVENT_NAME === "release" && !tag)
  throw Error("Missing GitHub Release tag");
const version =
  tag === undefined ? "0.0.0-dev." + Date.now() : releaseVersion(tag);
const {
  private: local,
  scripts,
  devDependencies,
  ...manifest
} = JSON.parse(readFileSync("package.json", "utf8"));
if (!local || Object.hasOwn(manifest, "version"))
  throw Error("The source manifest must be private and unversioned");
const host = `lib/host-${version}.js`;
const repo = process.env.GITHUB_REPOSITORY;
if (repo)
  manifest.repository = {
    type: "git",
    url: "git+https://github.com/" + repo + ".git",
  };
rmSync("dist", { recursive: true, force: true });
mkdirSync("dist/locale", { recursive: true });
for (const file of ["README.md", "THIRD_PARTY.txt", "icon.svg", "locale/en.json", "locale/zh.json"])
  copyFileSync(file, "dist/" + file);
writeFileSync(
  "dist/package.json",
  JSON.stringify(
    {
      ...manifest,
      version,
      main: host,
      exports: {
        ".": "./" + host,
        "./client": "./lib/client.js",
        "./locale/*.json": "./locale/*.json",
        "./icon": "./icon.svg",
        "./package.json": "./package.json",
      },
    },
    null,
    2,
  ) + "\n",
);
writeFileSync(
  "dist/cordis.patch.yml",
  `- insert:
    - id: dsh-feeds-${version}
      name: dsh-feeds
`,
);
const shared: import("esbuild").BuildOptions = {
  bundle: true,
  legalComments: "external",
  external: [
    "playwright-core",
    "@deepseek-ai/*",
    "react",
    "react/*",
    "react-dom",
    "react-dom/*",
  ],
};
await build({
  ...shared,
  entryPoints: ["src/host.ts"],
  platform: "node",
  define: { __FEEDS_VERSION__: JSON.stringify(version) },
  format: "esm",
  target: "node24",
  outfile: "dist/" + host,
  banner: {
    js: "import {createRequire} from 'node:module';const require=createRequire(import.meta.url);",
  },
});
await build({
  ...shared,
  entryPoints: ["src/client.tsx"],
  platform: "browser",
  format: "cjs",
  jsx: "automatic",
  loader: { ".css": "text" },
  target: "chrome120",
  outfile: "dist/lib/client.js",
  banner: {
    js: 'window.__ModuleLoader__.load({id:"dsh-feeds",factory:(require)=>{const module={exports:{}};const exports=module.exports;',
  },
  footer: { js: "return module.exports;}});" },
});
