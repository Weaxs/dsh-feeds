// Playwright resolves its own scripts relative to its package, outside Roam's facet bundle.
import { pluginFile } from "@earendil-works/chord/plugins";
import { createRequire } from "node:module";
import { realpathSync } from "node:fs";
import type { BrowserType } from "playwright-core";
export const chromium: Pick<BrowserType, "launchPersistentContext"> = {
  launchPersistentContext(...args) {
    const load = createRequire(realpathSync(pluginFile("package.json")));
    const playwright: typeof import("playwright-core") =
      load("playwright-core");
    return playwright.chromium.launchPersistentContext(...args);
  },
};
