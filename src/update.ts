import { packageName } from "./platform.ts";
import { updateInterval } from "./common.ts";
import { releaseVersion } from "../version.ts";
import { download } from "./net.ts";

export function updateCheck(current: string, get = download) {
  let expires = 0;
  let pending: Promise<string | null> | undefined;
  async function check() {
    if (current.startsWith("0.0.0-dev.")) return null;
    let latest: string | undefined;
    for (const registry of ["registry.npmjs.org", "registry.npmmirror.com"]) {
      try {
        const info = JSON.parse(
          await get(`https://${registry}/${packageName}/latest`),
        );
        if (info.name !== packageName || typeof info.version !== "string")
          continue;
        latest = releaseVersion(info.version);
        break;
      } catch {
        // Try the mirror if npm is unreachable or returns invalid metadata.
      }
    }
    if (!latest || latest.includes("-")) return null;
    const [core, pre] = releaseVersion(current).split("-");
    const installed = core.split(".").map(Number);
    for (const [i, n] of latest.split(".").map(Number).entries()) {
      if (n !== installed[i]) return n > installed[i] ? latest : null;
    }
    return pre ? latest : null;
  }
  return () => {
    if (!pending || Date.now() >= expires) {
      expires = Date.now() + updateInterval;
      pending = check().catch(() => null);
    }
    return pending;
  };
}
