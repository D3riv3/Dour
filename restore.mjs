import { readFileSync } from "node:fs";
import { db, save } from "./db.mjs";
const { books, orders, covers } = JSON.parse(
  readFileSync(process.argv[2] || 0, "utf8"),
);
if (
  !Array.isArray(books) ||
  !Array.isArray(orders) ||
  !orders.every((o) => Array.isArray(o.items))
)
  throw Error("Invalid backup");
db.exec("BEGIN IMMEDIATE");
try {
  if (!save({ books, orders }, 0))
    throw Error("Restore requires an empty database");
  for (const { cover } of books)
    if (cover) {
      const image = Buffer.from(covers[cover], "base64");
      if (!image.length) throw Error("Missing cover");
      db.prepare("INSERT OR IGNORE INTO covers VALUES(?,?)").run(cover, image);
    }
  db.exec("COMMIT");
  console.log("Restored", books.length, "books and", orders.length, "orders");
} catch (e) {
  db.exec("ROLLBACK");
  throw e;
}
