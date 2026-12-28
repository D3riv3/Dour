import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { samples } from "./app/model.ts";
const dir = process.env.DATA_DIR || "data";
mkdirSync(dir, { recursive: true, mode: 0o700 });
export const db = new DatabaseSync(dir + "/dour.sqlite");
db.exec(
  "PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS library(id INTEGER PRIMARY KEY,data TEXT NOT NULL,version INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS covers(id TEXT PRIMARY KEY, image BLOB NOT NULL)",
);
export function read() {
  const row = db.prepare("SELECT * FROM library WHERE id=1").get();
  return {
    v: row?.version || 0,
    s: row
      ? JSON.parse(row.data)
      : { books: process.env.DEMO_BOOKS === "true" ? samples : [], orders: [] },
  };
}
export function save(s, v) {
  return (
    v
      ? db
          .prepare(
            "UPDATE library SET data=?,version=version+1 WHERE id=1 AND version=?",
          )
          .run(JSON.stringify(s), v)
      : db
          .prepare("INSERT OR IGNORE INTO library VALUES(1,?,1)")
          .run(JSON.stringify(s))
  ).changes;
}

db.exec(
  "CREATE TABLE IF NOT EXISTS tg_messages(id TEXT PRIMARY KEY,chat TEXT,message_id INTEGER,username TEXT,bot TEXT)",
);
