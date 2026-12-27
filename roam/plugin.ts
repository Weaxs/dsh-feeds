import {
  bool,
  SessionId,
  method,
  obj,
  plugin,
  Server,
  str,
} from "@earendil-works/pi-roam/v1";

export const feeds = plugin("pi-roam-feeds");
export const ReaderRemote = feeds.remote("reader", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({}),
  state: {},
  methods: {
    request: method(
      obj({ name: str({ max: 48 }), body: str({ max: 16 * 1024 * 1024 }) }),
      str(),
    ),
  },
});

// An owner can lend read-only access to one session while its side pane is open.
export const Share = feeds.remote(
  "share",
  {
    version: 2,
    params: { session: SessionId, pane: str({ max: 40 }) },
    hostAddress: () => Server(),
    admission: obj({}),
    state: { active: bool(), mine: bool() },
    methods: {
      set: method(obj({ enabled: bool() })),
      renew: method(obj({})),
    },
  },
  { linger: false },
);
export const Research = feeds.remote("research", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({ session: SessionId }),
  state: { active: bool() },
  methods: {
    search: method(obj({ body: str({ max: 8192 }) }), str()),
    read: method(obj({ id: str({ max: 4096 }) }), str()),
  },
});
