import { downloadPublicImage } from "../src/net.ts";
import { join } from "node:path";
import {
  allow,
  constant,
  deny,
  forbidden,
  defineFacet,
  method,
  obj,
  str,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { feeds, ReaderRemote, Research, Share } from "./plugin.ts";
import { feedService } from "../src/service.ts";
import { methods } from "../src/common.ts";
import { SessionAccess } from "./access.ts";
import { PiRuntime } from "./models.ts";

const Service = feedService(PiRuntime);
const Library = feeds.local("library", {
  version: 1,
  params: {},
  members: {
    search: method(obj({ body: str() }), str()),
    read: method(obj({ id: str() }), str()),
    request: method(obj({ name: str(), body: str() }), str()),
  },
});

export default defineFacet((host) => {
  host.serve(
    Library,
    (_params, self) => {
      const runtime = self.registry(ServerRuntime);
      const library = self.open(
        async () => {
          const service = new Service(
            join(runtime.value.dataDir, "pi-roam-feeds"),
          );
          return { service, close: service.startRefresh() };
        },
        ({ close }) => close(),
      );
      return {
        async search({ body }) {
          return library.value.service.search(JSON.parse(body));
        },
        async read({ id }) {
          return library.value.service.read(id);
        },
        async request({ name, body }) {
          try {
            if (name === "image")
              return JSON.stringify({
                value: await downloadPublicImage(JSON.parse(body).url),
              });
            const method = methods.find((key) => name === key);
            if (!method) throw Error("Unknown Feeds method");
            const value = await library.value.service[method](JSON.parse(body));
            return JSON.stringify({ value });
          } catch (e) {
            return JSON.stringify({
              error: e instanceof Error ? e.message : String(e),
            });
          }
        },
      };
    },
    { untraced: true },
  );
  host.serve(
    ReaderRemote,
    (_params, _principal, _admitted, self) => {
      const library = self.get(Library, {});
      return { request: (input, ctx) => library.request(input, ctx) };
    },
    { admit: admitOwner, untraced: true },
  );

  const access = new SessionAccess();
  host.serve(
    Share,
    ({ session, pane }, _principal, _admitted, self) => {
      const owner = self.writable<string | undefined>(undefined);
      self.open(
        async () => access.watch(session, (value) => owner.set(value)),
        (stop) => {
          stop();
          access.leave(session, pane);
        },
      );
      return {
        active: self.derive([owner], ([value]) => value !== undefined),
        mine: self.derive([owner], ([value]) => value === pane),
        async set({ enabled }) {
          access.set(session, pane, enabled);
          return null;
        },
        async renew() {
          access.renew(session, pane);
          return null;
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
  host.serve(
    Research,
    (_params, _principal, { session }, self) => {
      const library = self.get(Library, {});
      const active = self.writable(false);
      self.open(
        async () =>
          access.watch(session, (owner) => active.set(owner !== undefined)),
        (stop) => {
          stop();
        },
      );
      function check() {
        if (!access.active(session))
          throw forbidden("Feeds access is disabled");
      }
      return {
        active: self.derive([active], ([value]) => value),
        search(input, ctx) {
          check();
          return library.search(input, ctx);
        },
        read(input, ctx) {
          check();
          return library.read(input, ctx);
        },
      };
    },
    {
      admit: (_params, principal) =>
        constant(
          principal.kind === "worker"
            ? allow({ session: principal.session })
            : deny("Session workers only"),
        ),
      untraced: true,
    },
  );
});
