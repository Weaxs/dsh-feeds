import { readingMinutes } from "./reading.ts";
import { defaultPreferences } from "./common.ts";
import type {
  Subscription,
  Feed,
  Article,
  Item,
  Preferences,
} from "./types.ts";
import { DatabaseSync } from "node:sqlite";
import { hash } from "./feed.ts";
export class Store {
  readonly db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    const fresh = !this.db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='feeds'",
      )
      .get();
    this.db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS feeds(id TEXT PRIMARY KEY,url TEXT UNIQUE,name TEXT,category TEXT,kind TEXT,error TEXT DEFAULT '',updated INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS hub_routes(feed TEXT PRIMARY KEY REFERENCES feeds(id) ON DELETE CASCADE,target TEXT UNIQUE,route TEXT);
 CREATE TABLE IF NOT EXISTS archived(feed TEXT PRIMARY KEY REFERENCES feeds(id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS removals(feed TEXT PRIMARY KEY REFERENCES archived(feed) ON DELETE CASCADE, expires INTEGER, later TEXT);
 CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY,feed TEXT REFERENCES feeds(id) ON DELETE CASCADE,info TEXT,body TEXT,date INTEGER,seen INTEGER DEFAULT 0,star INTEGER DEFAULT 0);
 CREATE INDEX IF NOT EXISTS byFeed ON posts(feed,date);
 CREATE TABLE IF NOT EXISTS originals(post TEXT PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE, source TEXT, hash TEXT, body TEXT);
 CREATE TABLE IF NOT EXISTS translations(k TEXT PRIMARY KEY,post TEXT REFERENCES posts(id) ON DELETE CASCADE,result TEXT);
 CREATE TABLE IF NOT EXISTS translation_use(k TEXT PRIMARY KEY REFERENCES translations(k) ON UPDATE CASCADE ON DELETE CASCADE,used INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS translation_age ON translation_use(used);
 CREATE TRIGGER IF NOT EXISTS translation_created AFTER INSERT ON translations BEGIN
   INSERT OR REPLACE INTO translation_use VALUES(NEW.k,unixepoch());
 END;
 INSERT OR IGNORE INTO translation_use SELECT k,unixepoch() FROM translations;
 CREATE TABLE IF NOT EXISTS meta(feed TEXT PRIMARY KEY REFERENCES feeds(id) ON DELETE CASCADE,icon TEXT,mode TEXT,attempt INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS discovered(post TEXT PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,stamp INTEGER);
 CREATE TABLE IF NOT EXISTS decisions(post TEXT PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,k TEXT,action TEXT);
 INSERT OR IGNORE INTO discovered SELECT posts.id,coalesce(nullif(feeds.updated,0),unixepoch()*1000) FROM posts JOIN feeds ON posts.feed=feeds.id;
 CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY,json TEXT);`);
    if (fresh)
      this.prefs = { ...defaultPreferences, auto: false, askTranslation: true };
    this.expireRemovals();
    this.expireTranslations();
  }
  expireTranslations() {
    this.db.exec(
      "DELETE FROM translations WHERE k IN (SELECT k FROM translation_use WHERE used <= unixepoch()-604800)",
    );
  }
  get prefs(): Preferences {
    return {
      ...defaultPreferences,
      ...JSON.parse(
        (this.db.prepare("SELECT json FROM settings WHERE id=1").get()
          ?.json as string) || "{}",
      ),
    };
  }
  set prefs(p: Preferences) {
    this.db
      .prepare("INSERT OR REPLACE INTO settings VALUES(1,?)")
      .run(JSON.stringify(p));
  }
  stageRemoval(id: string, later: string[]) {
    const expires = Date.now() + 8000;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare("INSERT INTO archived VALUES(?)").run(id);
      this.db.prepare("UPDATE meta SET attempt=0 WHERE feed=?").run(id);
      this.db
        .prepare("INSERT INTO removals VALUES(?,?,?)")
        .run(id, expires, JSON.stringify(later));
      this.db.exec("COMMIT");
      return expires;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  restore(id: string, expires: number) {
    const result = this.db
      .prepare(
        "DELETE FROM archived WHERE feed=? AND feed IN (SELECT feed FROM removals WHERE expires=? AND expires>?)",
      )
      .run(id, expires, Date.now());
    if (!result.changes) throw Error("撤销已过期");
  }
  expireRemovals(now = Date.now()) {
    for (const row of this.db
      .prepare("SELECT * FROM removals WHERE expires<=?")
      .all(now))
      this.unsubscribe(
        String(row.feed),
        JSON.parse(String(row.later)),
        Number(row.expires),
      );
  }
  unsubscribe(id: string, later: string[], expires?: number) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      if (
        expires !== undefined &&
        !this.db
          .prepare("DELETE FROM removals WHERE feed=? AND expires=?")
          .run(id, expires).changes
      ) {
        this.db.exec("COMMIT");
        return;
      }
      this.db
        .prepare(
          "DELETE FROM posts WHERE feed=? AND star=0 AND id NOT IN (SELECT value FROM json_each(?))",
        )
        .run(id, JSON.stringify(later));
      if (this.db.prepare("SELECT 1 FROM posts WHERE feed=?").get(id)) {
        this.db.prepare("INSERT OR IGNORE INTO archived VALUES(?)").run(id);
        this.db.prepare("UPDATE meta SET attempt=0 WHERE feed=?").run(id);
      } else this.db.prepare("DELETE FROM feeds WHERE id=?").run(id);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  feeds(includeArchived = false) {
    return this.db
      .prepare(
        'SELECT id,coalesce(target,url) AS url,CASE WHEN target IS NOT NULL THEN url END AS identityUrl,route,name,category AS "group",kind,error,updated,icon,mode,attempt,archived.feed IS NOT NULL AS archived FROM feeds LEFT JOIN hub_routes ON hub_routes.feed=feeds.id LEFT JOIN meta ON meta.feed=feeds.id LEFT JOIN archived ON archived.feed=feeds.id WHERE ? OR archived.feed IS NULL ORDER BY feeds.rowid',
      )
      .all(Number(includeArchived)) as Feed[];
  }
  save(f: Subscription, entries: Item[], fresh = false) {
    if (fresh) this.expireRemovals();
    const id = hash(f.identityUrl || f.url);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const restoring =
        fresh &&
        this.db.prepare("DELETE FROM archived WHERE feed=?").run(id).changes;
      if (restoring) {
        this.db
          .prepare("UPDATE feeds SET name=?,category=?,kind=? WHERE id=?")
          .run(f.name, f.group, f.kind, id);
        this.db
          .prepare("UPDATE meta SET mode=? WHERE feed=?")
          .run(f.mode || "inherit", id);
      } else if (fresh)
        this.db
          .prepare(
            "INSERT INTO feeds(id,url,name,category,kind) VALUES(?,?,?,?,?)",
          )
          .run(id, f.identityUrl || f.url, f.name, f.group, f.kind);
      if (
        !this.db
          .prepare(
            "SELECT id FROM feeds WHERE id=? AND id NOT IN (SELECT feed FROM archived)",
          )
          .get(id)
      )
        throw Error("订阅已移除");
      if (f.route) {
        this.db
          .prepare(
            "INSERT INTO hub_routes(feed,target,route) VALUES(?,?,?) ON CONFLICT(feed) DO UPDATE SET target=excluded.target,route=excluded.route",
          )
          .run(id, f.url, f.route);
      }
      const now = Date.now(),
        initial =
          fresh ||
          !this.db.prepare("SELECT 1 FROM posts WHERE feed=? LIMIT 1").get(id);
      const stamp = this.db.prepare(
        "INSERT OR IGNORE INTO discovered VALUES(?,?)",
      );
      this.db
        .prepare(
          "INSERT INTO meta(feed,icon,mode) VALUES(?,?,?) ON CONFLICT(feed) DO UPDATE SET icon=coalesce(excluded.icon,icon)",
        )
        .run(id, f.icon || null, f.mode || "inherit");
      let insert = this.db.prepare(
        "INSERT INTO posts(id,feed,info,body,date,seen) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET info=excluded.info,body=excluded.body,date=excluded.date",
      );
      const previous = this.db.prepare(
        "SELECT info,date FROM posts WHERE feed=? AND id=?",
      );
      for (let { body, ...item } of entries) {
        // Older versions keyed answers by the question URL. Retain the local ID and flags.
        if (f.kind === "zhihuBrowser" && item.href?.includes("/answer/")) {
          const question = item.href.split("/answer/")[0];
          const oldId = hash(f.url, question);
          const prior = previous.get(id, oldId);
          if (prior) {
            const old = JSON.parse(prior.info as string);
            if (
              old.href === item.href ||
              (old.href === question &&
                old.excerpt?.slice(0, 12) === item.excerpt?.slice(0, 12))
            )
              item.id = oldId;
          }
        }
        if (
          !item.date &&
          ["xhsBrowser", "zhihuBrowser", "instagramBrowser"].includes(f.kind)
        )
          item.date = Number(previous.get(id, item.id)?.date || 0);

        item.minutes = readingMinutes(body.map((b) => b.text).join(" "));
        item.bodyHash = hash(body);
        insert.run(
          item.id,
          id,
          JSON.stringify(item),
          JSON.stringify(body),
          item.date || 0,
          initial && item.date && item.date < now - 86400000 ? 1 : 0,
        );
        stamp.run(item.id, now);
      }
      this.db
        .prepare("UPDATE feeds SET error='',updated=? WHERE id=?")
        .run(Date.now(), id);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
    return id;
  }
  entries(): Article[] {
    return this.db
      .prepare(
        "SELECT feed,info,seen,star,stamp AS discovered FROM posts LEFT JOIN discovered ON posts.id=discovered.post ORDER BY coalesce(nullif(date,0),stamp) DESC,posts.rowid ASC",
      )
      .all()
      .map(({ info, ...s }) => ({ ...JSON.parse(info as string), ...s }));
  }
  searchBody(query: string) {
    const term = query.trim().toLowerCase();
    const hits = new Map<string, string>();
    if (!term) return hits;
    const rows = this.db.prepare(
      "SELECT posts.id,posts.info,posts.body,originals.source,originals.body AS cached FROM posts LEFT JOIN originals ON originals.post=posts.id",
    );
    for (const row of rows.iterate()) {
      let body = row.body;
      if (row.cached) {
        const item = JSON.parse(String(row.info));
        if (row.source === hash(item.bodyHash, item.href)) body = row.cached;
      }
      for (const { text } of JSON.parse(String(body)) as Item["body"]) {
        if (!text) continue;
        const index = text.toLowerCase().indexOf(term);
        if (index < 0) continue;
        const start = Math.max(0, index - 32);
        const end = index + Math.min(term.length, 80) + 64;
        hits.set(
          String(row.id),
          (start ? "…" : "") +
            text.slice(start, end) +
            (end < text.length ? "…" : ""),
        );
        break;
      }
    }
    return hits;
  }
  original(id: string, bodyHash?: string): Item {
    const item = this.detail(id);
    const row = this.db
      .prepare("SELECT hash,body FROM originals WHERE post=? AND source=?")
      .get(id, hash(item.bodyHash, item.href));
    if (row && (!bodyHash || row.hash === bodyHash))
      return {
        ...item,
        bodyHash: String(row.hash),
        body: JSON.parse(String(row.body)),
      };
    return item;
  }
  detail(id: string): Item {
    let row = this.db.prepare("SELECT body,info FROM posts WHERE id=?").get(id);
    if (!row) throw Error("文章不存在");
    return {
      ...JSON.parse(row.info as string),
      body: JSON.parse(row.body as string),
    };
  }
  mark(ids: string[], key: "seen" | "star", value: boolean) {
    if (!["seen", "star"].includes(key)) throw Error("操作无效");
    this.db
      .prepare(
        "UPDATE posts SET " +
          key +
          "=? WHERE id IN (SELECT value FROM json_each(?))",
      )
      .run(value ? 1 : 0, JSON.stringify(ids));
  }
}
