import { createHash } from "node:crypto";
import { db, read, save } from "./db.mjs";
import { MAX_COPIES, authorText, categoryText } from "./app/model.ts";
export const limit = 50 * 1024 * 1024;
db.exec(
  "CREATE TABLE IF NOT EXISTS previous_library(id INTEGER PRIMARY KEY CHECK(id=1), backup TEXT NOT NULL)",
);
function check(ok, message = "الملف غير صالح. اختر نسخة JSON صادرة من دُور.") {
  if (!ok) throw new Error(message);
}
const obj = (v) => v && typeof v === "object" && !Array.isArray(v);
const id = (v) => typeof v === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(v);
const label = (v) => typeof v === "string" && v.trim() && v.length <= 500;
const date = (v) => Number.isSafeInteger(v) && Math.abs(v) <= 8640000000000000;
const states = ["pending", "approved", "out", "back", "denied", "cancel"];
function validate(raw) {
  let data;
  try {
    data = JSON.parse(raw.toString("utf8").replace(/^\uFEFF/, ""));
  } catch {
    check(false);
  }
  check(
    obj(data) &&
      Array.isArray(data.books) &&
      Array.isArray(data.orders) &&
      obj(data.covers),
  );
  const inventory = new Map(),
    covers = Object.create(null),
    seen = new Set();
  const books = data.books.map((b, i) => {
    check(obj(b) && id(b.id) && !inventory.has(b.id) && label(b.title));
    const copies = b.copies ?? 1,
      cover = b.cover ?? "",
      art = b.art ?? i % 12;
    check(
      Number.isInteger(copies) &&
        copies > 0 &&
        copies <= MAX_COPIES &&
        Number.isSafeInteger(art) &&
        art >= 0,
    );
    for (const v of [b.author, b.cat])
      check(
        v == null ||
          typeof v === "string" ||
          (Array.isArray(v) && v.every((t) => typeof t === "string")),
      );
    inventory.set(b.id, copies);
    if (cover !== "") {
      check(id(cover) && Object.hasOwn(data.covers, cover));
      const v = data.covers[cover];
      check(
        typeof v === "string" && v.length <= 1500000 && v.startsWith("/9j/"),
        "غلاف مفقود أو غير صالح.",
      );
      const img = Buffer.from(v, "base64");
      check(
        img.toString("base64") === v &&
          img.at(-2) === 255 &&
          img.at(-1) === 217,
        "بيانات الغلاف غير مكتملة.",
      );
      covers[cover] = v;
    }
    return {
      id: b.id,
      title: b.title,
      author: authorText(b.author),
      cat: categoryText(b.cat),
      copies,
      cover,
      art,
    };
  });
  const orders = data.orders.map((o) => {
    check(
      obj(o) &&
        id(o.id) &&
        !seen.has(o.id) &&
        label(o.name) &&
        typeof o.phone === "string" &&
        /^\d{8}$/.test(o.phone) &&
        date(o.date),
    );
    seen.add(o.id);
    check(Array.isArray(o.items) && o.items.length && o.items.length <= 20);
    const ids = new Set();
    const items = o.items.map((item) => {
      check(
        obj(item) &&
          id(item.id) &&
          !ids.has(item.id) &&
          label(item.title) &&
          states.includes(item.state),
      );
      ids.add(item.id);
      if (["pending", "approved", "out"].includes(item.state))
        check(inventory.has(item.id), "طلب قائم مرتبط بكتاب مفقود.");
      if (["approved", "out"].includes(item.state)) {
        check(
          inventory.get(item.id) > 0,
          "عدد الإعارات والحجوزات يتجاوز عدد النسخ.",
        );
        inventory.set(item.id, inventory.get(item.id) - 1);
      }
      const x = { id: item.id, title: item.title, state: item.state };
      for (const k of states)
        if (item[k] != null) {
          check(date(item[k]));
          x[k] = item[k];
        }
      return x;
    });
    const result = {
      id: o.id,
      name: o.name,
      phone: o.phone,
      date: o.date,
      items,
    };
    if (o.source === "manual") result.source = "manual";
    if (o.decision) {
      const { by, to, at, userId } = o.decision;
      check(label(by) && ["approved", "denied"].includes(to) && date(at));
      result.decision = {
        by,
        to,
        at,
        ...(Number.isSafeInteger(userId) ? { userId } : {}),
      };
    }
    return result;
  });
  return { books, orders, covers };
}
function snapshot(s) {
  const covers = Object.create(null);
  const find = db.prepare("SELECT image FROM covers WHERE id=?");
  for (const b of s.books)
    if (b.cover)
      covers[b.cover] = Buffer.from(find.get(b.cover).image).toString("base64");
  return JSON.stringify({ books: s.books, orders: s.orders, covers });
}
export function handleBackup(action, body, proof) {
  const json = (status, data) => [
    status,
    JSON.stringify(data),
    "application/json",
  ];
  const previous = () =>
    db.prepare("SELECT backup FROM previous_library WHERE id=1").get()?.backup;
  const { s, v } = read();
  if (action === "status")
    return json(200, {
      previous: !!db.prepare("SELECT 1 FROM previous_library").get(),
    });
  if (action === "download" || action === "previous") {
    const file = action === "download" ? snapshot(s) : previous();
    return file
      ? [200, file, "application/json"]
      : json(404, { error: "لا توجد نسخة سابقة." });
  }
  let next;
  try {
    next = validate(body);
  } catch (e) {
    return json(422, {
      error: e instanceof TypeError ? "بيانات النسخة غير صالحة." : e.message,
    });
  }
  const key = createHash("sha256")
    .update(String(v) + ":")
    .update(body)
    .digest("hex");
  const counts = (data) => ({
    books: data.books.length,
    orders: data.orders.length,
    covers: new Set(data.books.map((b) => b.cover).filter(Boolean)).size,
  });
  if (action === "preview")
    return json(200, { key, current: counts(s), incoming: counts(next) });
  if (proof !== key)
    return json(409, {
      error: "تغيّرت المكتبة أو الملف. اختر النسخة مرة أخرى لمراجعتها.",
    });
  db.exec("BEGIN IMMEDIATE");
  try {
    const old = snapshot(s);
    if (Buffer.byteLength(old) > limit) throw Error("limit");
    if (!save({ ...s, books: next.books, orders: next.orders }, v))
      throw Error("changed");
    db.prepare("INSERT OR REPLACE INTO previous_library VALUES(1,?)").run(old);
    db.exec("DELETE FROM covers; DELETE FROM tg_messages");
    const add = db.prepare("INSERT INTO covers VALUES(?,?)");
    for (const [id, base64] of Object.entries(next.covers))
      add.run(id, Buffer.from(base64, "base64"));
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    return json(409, {
      error:
        e.message === "limit"
          ? "المكتبة الحالية أكبر من حد نسخة الرجوع. لم تتغيّر البيانات."
          : "لم تتم الاستعادة. بقيت بيانات المكتبة كما هي.",
    });
  }
  return json(200, { ok: true });
}
