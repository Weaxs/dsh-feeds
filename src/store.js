import { DatabaseSync } from "node:sqlite";
import { hash } from "./feed.js";
export class Store {
  constructor(path) {
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS feeds(id TEXT PRIMARY KEY,url TEXT UNIQUE,name TEXT,category TEXT,kind TEXT,error TEXT DEFAULT '',updated INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY,feed TEXT REFERENCES feeds(id) ON DELETE CASCADE,info TEXT,body TEXT,date INTEGER,seen INTEGER DEFAULT 0,star INTEGER DEFAULT 0);
 CREATE INDEX IF NOT EXISTS byFeed ON posts(feed,date);
 CREATE TABLE IF NOT EXISTS translations(k TEXT PRIMARY KEY,post TEXT REFERENCES posts(id) ON DELETE CASCADE,result TEXT);
 CREATE TABLE IF NOT EXISTS meta(feed TEXT PRIMARY KEY REFERENCES feeds(id) ON DELETE CASCADE,icon TEXT,mode TEXT,attempt INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS discovered(post TEXT PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,stamp INTEGER);
 CREATE TABLE IF NOT EXISTS decisions(post TEXT PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,k TEXT,action TEXT);
 INSERT OR IGNORE INTO discovered SELECT posts.id,coalesce(nullif(feeds.updated,0),unixepoch()*1000) FROM posts JOIN feeds ON posts.feed=feeds.id;
 CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY,json TEXT);`);
  }
  get prefs() {
    return {
      target: "zh-CN",
      auto: true,
      list: true,
      body: true,
      background: true,
      backgroundX: true,
      cache: true,
      skip: true,
      rules: "",
      dedupe: false,
      model: null,
      hub: "https://rsshub.app/",
      ...JSON.parse(
        this.db.prepare("SELECT json FROM settings WHERE id=1").get()?.json ||
          "{}",
      ),
    };
  }
  set prefs(p) {
    this.db
      .prepare("INSERT OR REPLACE INTO settings VALUES(1,?)")
      .run(JSON.stringify(p));
  }
  feeds() {
    return this.db
      .prepare(
        'SELECT id,url,name,category AS "group",kind,error,updated,icon,mode,attempt FROM feeds LEFT JOIN meta ON meta.feed=feeds.id ORDER BY feeds.rowid',
      )
      .all();
  }
  save(f, entries, fresh = false) {
    const id = hash(f.url);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      if (fresh)
        this.db
          .prepare(
            "INSERT INTO feeds(id,url,name,category,kind) VALUES(?,?,?,?,?)",
          )
          .run(id, f.url, f.name, f.group, f.kind);
      if (!this.db.prepare("SELECT id FROM feeds WHERE id=?").get(id))
        throw Error("订阅已移除");
      const now = Date.now(),
        initial = !this.db
          .prepare("SELECT 1 FROM posts WHERE feed=? LIMIT 1")
          .get(id);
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
            const old = JSON.parse(prior.info);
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
          item.date = previous.get(id, item.id)?.date || 0;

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
  entries() {
    return this.db
      .prepare(
        "SELECT feed,info,seen,star,stamp AS discovered FROM posts LEFT JOIN discovered ON posts.id=discovered.post ORDER BY coalesce(nullif(date,0),stamp) DESC,posts.rowid ASC",
      )
      .all()
      .map(({ info, ...s }) => ({ ...JSON.parse(info), ...s }));
  }
  detail(id) {
    let row = this.db.prepare("SELECT body,info FROM posts WHERE id=?").get(id);
    if (!row) throw Error("文章不存在");
    return { ...JSON.parse(row.info), body: JSON.parse(row.body) };
  }
  mark(ids, key, value) {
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
