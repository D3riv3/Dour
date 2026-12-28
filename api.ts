import { createHmac, timingSafeEqual } from "node:crypto";
function verifiedUser(raw: unknown, token: string) {
  if (typeof raw !== "string" || !raw || raw.length > 12000 || !token)
    return null;
  try {
    const fields = new URLSearchParams(raw);
    const hex = fields.get("hash") || "";
    if (
      !/^[0-9a-f]{64}$/.test(hex) ||
      new Set(fields.keys()).size !== fields.size
    )
      return null;
    fields.delete("hash");
    fields.sort();
    const canonical = Array.from(fields, ([k, v]) => k + "=" + v).join("\n");
    const key = createHmac("sha256", "WebAppData").update(token).digest();
    const expected = createHmac("sha256", key).update(canonical).digest();
    if (!timingSafeEqual(expected, Buffer.from(hex, "hex"))) return null;
    const age = Date.now() / 1000 - Number(fields.get("auth_date"));
    if (!Number.isFinite(age) || age > 900 || age < -30) return null;
    const u = JSON.parse(fields.get("user") || "null");
    return Number.isSafeInteger(u?.id) && u.id > 0 && !u.is_bot ? u : null;
  } catch {
    return null;
  }
}
function dateText(t: number) {
  return new Date(t).toLocaleString("ar-OM", {
    timeZone: "Asia/Muscat",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  });
}
function notice(o: any) {
  return [
    "📖 دور  ·  طلب استعارة",
    "",
    "طلب من " + o.name,
    ...o.items.map((i: any) => "• " + i.title),
    "",
    "🕓 " + dateText(o.date),
  ]
    .join("\n")
    .slice(0, 3500);
}
function appButtons(username: string, id: string) {
  return username
    ? [
        [
          {
            text: "فتح الطلب في دور",
            url: "https://t.me/" + username + "?startapp=order_" + id,
          },
        ],
      ]
    : [];
}
async function updateNotice(
  o: any,
  chat: string,
  messageId: number,
  username: string,
) {
  if (!messageId || !o?.decision) return;
  const d = o.decision;
  const reply_markup = { inline_keyboard: appButtons(username, o.id) };
  const ok = await telegram("editMessageText", {
    chat_id: chat,
    message_id: messageId,
    text:
      notice(o) +
      "\n\n" +
      (d.to === "approved" ? "✅ وافق على الطلب" : "❌ رفض الطلب") +
      " · " +
      d.by +
      "\n" +
      dateText(d.at),
    reply_markup,
  });
  if (!ok)
    await telegram("editMessageReplyMarkup", {
      chat_id: chat,
      message_id: messageId,
      reply_markup,
    });
}
function teamView(s: any, target: string) {
  const pending = s.orders.filter((o: any) =>
    o.items.some((i: any) => i.state === "pending"),
  );
  const found =
    target &&
    s.orders.find((o: any) => o.id === target && o.source !== "manual");
  const list = found
    ? [found, ...pending.filter((o: any) => o !== found)]
    : pending;
  return {
    pending: pending.length,
    group: s.group.title,
    orders: list.map((o: any) => ({
      id: o.id,
      name: o.name,
      date: o.date,
      decision: o.decision ? { by: o.decision.by, at: o.decision.at } : null,
      items: o.items.map((i: any) => ({
        title: i.title,
        state: i.state,
        cover: s.books.find((b: any) => b.id === i.id)?.cover || "",
      })),
    })),
  };
}
import { db, read, save } from "./db.mjs";
import {
  status,
  stock,
  MAX_COPIES,
  change,
  authorText,
  categoryText,
} from "./app/model.ts";
const reply = (data: any, code = 200) =>
  Response.json(data, {
    status: code,
    headers: { "Cache-Control": "private,no-store" },
  });
async function hash(s: string) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
const config = () => {
  const e = process.env;
  return { bot: e.TELEGRAM_BOT_TOKEN, chat: String(e.TELEGRAM_CHAT_ID || "") };
};
async function telegram(method: string, payload: any) {
  try {
    const res = await fetch(
      "https://api.telegram.org/bot" + config().bot + "/" + method,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!res.ok) return false;
    const json = (await res.json()) as any;
    return json.ok ? (json.result ?? true) : false;
  } catch {
    return false;
  }
}
const groupType = (c: any) => ["group", "supergroup"].includes(c?.type);
const admins = ["creator", "administrator"];
async function privateGroup(chat: string) {
  const c = await telegram("getChat", { chat_id: chat });
  return groupType(c) &&
    String(c.id) === chat &&
    !c.username &&
    !c.active_usernames?.length
    ? c
    : null;
}
async function member(chat: string, id: number) {
  const m = await telegram("getChatMember", { chat_id: chat, user_id: id });
  return m?.user?.id === id ? m : null;
}
async function pair(message: any, bot: string, url: URL) {
  const { s, v } = read();
  const code = s.pairing?.code;
  if (
    !code ||
    s.pairing.expires <= Date.now() ||
    message?.text?.split("@")[0] !== code ||
    !groupType(message.chat) ||
    message.from?.is_bot ||
    !message.from?.id
  )
    return reply({});
  const chat = String(message.chat.id);
  const c = await privateGroup(chat);
  if (!c) return reply({});
  const me = await telegram("getMe", {});
  if (
    !me?.id ||
    !admins.includes((await member(chat, me.id))?.status) ||
    !admins.includes((await member(chat, message.from.id))?.status)
  ) {
    await telegram("sendMessage", {
      chat_id: chat,
      text: "يجب أن يكون البوت ومرسل أمر الربط من مشرفي المجموعة.",
    });
    return reply({});
  }
  if (s.pairing.expires <= Date.now()) return reply({});
  s.group = { id: chat, title: c.title, bot: bot.split(":")[0] };
  s.linked = true;
  delete s.pairing;
  if (!save(s, v)) return reply({}, 503);
  await telegram("setWebhook", {
    url: url.origin + "/api?telegram=1",
    secret_token: await hash(bot),
    allowed_updates: ["callback_query"],
  });
  await telegram("sendMessage", {
    chat_id: chat,
    text: "تم ربط دور. يمكن لكل عضو حالي الموافقة على طلبات الاستعارة أو رفضها.",
  });
  return reply({});
}
export async function GET(r: Request, authorized: boolean) {
  const p = new URL(r.url).searchParams;
  if (p.has("cover")) {
    const b = db
      .prepare("SELECT image FROM covers WHERE id=?")
      .get(p.get("cover")!);
    return b
      ? new Response(b.image, {
          headers: {
            "Content-Type": "image/jpeg",
            "X-Content-Type-Options": "nosniff",
          },
        })
      : reply({}, 404);
  }
  const { s } = await read();
  if (p.has("admin"))
    return authorized
      ? reply({
          ...s,
          tg: !!(
            s.linked &&
            config().bot &&
            (s.group
              ? s.group.bot === config().bot?.split(":")[0]
              : config().chat)
          ),
        })
      : reply({ error: "هذه الصفحة مخصصة لصاحب المكتبة فقط" }, 401);
  return reply({
    books: s.books.map((book: any) => {
      const { id, title, author, cat, art, cover } = book;
      const { available } = stock(s, book);
      return {
        id,
        title,
        author,
        cat,
        art,
        cover,
        available,
        state: status(s, id),
      };
    }),
  });
}
function clean(t: any, n = 100) {
  return typeof t === "string"
    ? t
        .trim()
        .slice(0, n)
        .replace(/[\r\n]/g, " ")
    : "";
}
function borrower(x: any) {
  const name = clean(x.name, 60);
  const phone = clean(x.phone, 30)
    .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15))
    .replace(/^((?:\+|00)?968)(?=\d{8}$)/, "");
  if (!name || !/^\d{8}$/.test(phone))
    throw Error("أدخل الاسم ورقم الهاتف من ٨ أرقام");
  return { name, phone };
}
function loanDate(input: any) {
  if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input))
    throw Error("اختر تاريخ تسليم صحيحًا");
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Muscat",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const date = new Date(input + "T00:00:00.000Z");
  if (
    !Number.isFinite(+date) ||
    date.toISOString().slice(0, 10) !== input ||
    input < "1900-01-01" ||
    input > today
  )
    throw Error("اختر تاريخ تسليم صحيحًا لا يتجاوز اليوم");
  return Date.parse(input + "T00:00:00+04:00");
}
export async function POST(r: Request, authorized: boolean) {
  const { bot, chat: fallback } = config(),
    url = new URL(r.url),
    hook = url.searchParams.has("telegram");
  if (
    hook
      ? !bot ||
        r.headers.get("x-telegram-bot-api-secret-token") !== (await hash(bot))
      : r.headers.get("origin") !== url.origin ||
        !r.headers.get("content-type")?.includes("application/json")
  )
    return reply({}, 403);
  const data = (await r.json()) as any;
  const q = data?.callback_query;
  if (hook && data?.message) return pair(data.message, bot!, url);
  const { v, s } = read();
  const chat = s.group
    ? s.group.bot === bot?.split(":")[0]
      ? s.group.id
      : ""
    : fallback;
  const mini = !hook && url.searchParams.has("mini");
  const user = mini ? verifiedUser(data?.initData, bot || "") : null;
  if (mini) {
    if (!user || !s.linked || !s.group || !chat)
      return reply(
        { error: "افتح دور من تيليجرام وتأكد من ربط المجموعة." },
        403,
      );
    const [m, group] = await Promise.all([
      member(chat, user.id),
      privateGroup(chat),
    ]);
    if (
      !group ||
      !(
        [...admins, "member"].includes(m?.status) ||
        (m?.status === "restricted" && m.is_member === true)
      )
    )
      return reply({ error: "تعذّر التحقق من عضويتك في مجموعة الإدارة." }, 403);
    if (data.action === "list") return reply(teamView(s, data.target));
    if (
      data.action !== "change" ||
      !["approved", "denied"].includes(data.to) ||
      typeof data.id !== "string"
    )
      return reply({}, 403);
  }
  if (hook) {
    if (
      !s.linked ||
      !chat ||
      !q?.from?.id ||
      q.from.is_bot ||
      String(q.message?.chat?.id) !== chat ||
      typeof q.data !== "string" ||
      !/^(approved|denied):[0-9a-f-]{36}$/.test(q.data)
    )
      return reply({});
    if (s.group) {
      if (!groupType(q.message.chat)) return reply({});
      const m = await member(chat, q.from.id);
      if (
        !(
          [...admins, "member"].includes(m?.status) ||
          (m?.status === "restricted" && m.is_member === true)
        ) ||
        !(await privateGroup(chat))
      ) {
        await telegram("answerCallbackQuery", {
          callback_query_id: q.id,
          text: "تعذّر التحقق من عضويتك في المجموعة الخاصة.",
          show_alert: true,
        });
        return reply({});
      }
    } else if (q.message.chat.type !== "private" || String(q.from.id) !== chat)
      return reply({});
  }
  const [to, id] = hook ? q.data.split(":") : mini ? [data.to, data.id] : [];
  const x = hook || mini ? { action: "change", id, to } : data;
  if (!x || typeof x !== "object") return reply({ error: "طلب غير صالح" }, 400);
  if (x.action !== "reserve" && !hook && !mini && !authorized)
    return reply({ error: "غير مصرح" }, 403);

  let order: any;
  try {
    if (x.action === "reserve") {
      const { name, phone } = borrower(x);
      if (!Array.isArray(x.ids) || !x.ids.length || x.ids.length > 20)
        throw Error("اختر من كتاب واحد إلى ٢٠ كتابًا");
      const items = s.books
        .filter((b: any) => x.ids.includes(b.id))
        .map((b: any) => ({ id: b.id, title: b.title, state: "pending" }));
      if (
        items.length !== x.ids.length ||
        items.some((i: any) => status(s, i.id))
      )
        throw Error("تغيّر توفر الكتب، حدّث الصفحة");
      if (
        s.orders.some(
          (o: any) =>
            o.phone === phone &&
            o.items.some(
              (i: any) => i.state === "pending" && x.ids.includes(i.id),
            ),
        )
      )
        throw Error("لديك طلب قيد المراجعة لنفس الكتاب");
      order = { id: crypto.randomUUID(), name, phone, items, date: Date.now() };
      s.orders.unshift(order);
    } else if (x.action === "record-loan") {
      const { name, phone } = borrower(x);
      const date = loanDate(x.date);
      const book = s.books.find((b: any) => b.id === x.bookId);
      if (!book || status(s, book.id))
        throw Error("النسخة غير متاحة. سلّمها من الطلب إن كانت محجوزة مسبقًا.");
      s.orders.unshift({
        id: crypto.randomUUID(),
        name,
        phone,
        date,
        source: "manual",
        items: [{ id: book.id, title: book.title, state: "out", out: date }],
      });
    } else if (x.action === "change") {
      change(s, x);
      if (["approved", "denied"].includes(x.to)) {
        const actor = hook ? q.from : user;
        s.orders.find((o: any) => o.id === x.id).decision = {
          by: actor
            ? clean(
                [actor.first_name, actor.last_name].filter(Boolean).join(" "),
                80,
              ) || String(actor.id)
            : "إدارة دور",
          ...(actor ? { userId: actor.id } : {}),
          at: Date.now(),
          to: x.to,
        };
      }
    } else if (x.action === "unlink") {
      s.linked = false;
      delete s.group;
      delete s.pairing;
    } else if (x.action === "link" || x.action === "pair") {
      if (url.protocol !== "https:") throw Error("يتطلب الربط عنوان HTTPS");
      if (!bot || (x.action === "link" && !chat))
        throw Error(
          "أضف TELEGRAM_BOT_TOKEN و TELEGRAM_CHAT_ID في إعدادات الاستضافة أولًا",
        );
      if (
        !(await telegram("setWebhook", {
          url: url.origin + "/api?telegram=1",
          secret_token: await hash(bot),
          allowed_updates:
            x.action === "pair"
              ? ["message", "callback_query"]
              : ["callback_query"],
        }))
      )
        throw Error("تعذر الربط، تحقق من بيانات البوت");
      if (x.action === "pair")
        s.pairing = {
          code: "/dour_" + crypto.randomUUID().replaceAll("-", "").slice(0, 24),
          expires: Date.now() + 600000,
        };
      else {
        s.linked = true;
        delete s.pairing;
      }
    } else if (x.action === "remove") {
      const book = s.books.find((b: any) => b.id === x.id);
      if (!book) throw Error("الكتاب غير موجود");
      const inventory = stock(s, book);
      if (
        inventory.reserved + inventory.borrowed > 0 ||
        s.orders.some((o: any) =>
          o.items.some((i: any) => i.id === x.id && i.state === "pending"),
        )
      )
        throw Error("لهذا الكتاب حجز أو طلب قائم");
      s.books = s.books.filter((b: any) => b.id !== x.id);
    } else if (x.action === "save") {
      const b = s.books.find((b: any) => b.id === x.id) || {
        id: crypto.randomUUID(),
        art: s.books.length % 12,
        cover: "",
      };
      const title = clean(x.title),
        author = authorText(x.author === undefined ? b.author : x.author),
        cat = categoryText(x.cat === undefined ? b.cat : x.cat);
      if (!title) throw Error("أدخل عنوان الكتاب");
      const inventory = stock(s, b);
      const count = x.copies;
      const copies =
        count === undefined
          ? inventory.copies
          : typeof count === "number" ||
              (typeof count === "string" && /^\d+$/.test(count))
            ? Number(count)
            : NaN;
      if (!Number.isInteger(copies) || copies < 1 || copies > MAX_COPIES)
        throw Error("عدد النسخ يجب أن يكون عددًا صحيحًا من ١ إلى ٩٩٩");
      if (copies < inventory.reserved + inventory.borrowed)
        throw Error("لا يمكن خفض عدد النسخ عن مجموع النسخ المحجوزة والمُعارة");

      if (x.image) {
        if (
          !x.image.startsWith("data:image/jpeg;base64,") ||
          x.image.length > 1500000
        )
          throw Error("الغلاف كبير جدًا");
        b.cover = crypto.randomUUID();
        db.prepare("INSERT INTO covers VALUES(?,?)").run(
          b.cover,
          Buffer.from(x.image.split(",")[1], "base64"),
        );
      }
      Object.assign(b, { title, author, cat, copies });
      if (!s.books.includes(b)) s.books.unshift(b);
    } else return reply({}, 400);
    if (!save(s, v)) throw Error("تغيّرت البيانات، حاول مرة أخرى");
  } catch (e: any) {
    const msg =
      e instanceof Error && !("code" in e) && !/D1|R2|SQL/.test(e.message)
        ? e.message
        : "تعذّر حفظ البيانات";
    if (hook) {
      await telegram("answerCallbackQuery", {
        callback_query_id: q.id,
        text: msg,
        show_alert: true,
      });
      return reply({});
    }
    return reply({ error: msg }, 409);
  }
  if (
    order &&
    s.linked &&
    chat &&
    bot &&
    (s.group ? await privateGroup(chat) : /^[1-9]\d*$/.test(chat))
  ) {
    const me = s.group ? await telegram("getMe", {}) : null;
    const username =
      me?.has_main_web_app && /^[a-zA-Z0-9_]+$/.test(me.username)
        ? me.username
        : "";
    const text = notice(order);
    const notified = await telegram("sendMessage", {
      chat_id: chat,
      text,
      reply_markup: {
        inline_keyboard: [
          [
            { text: "موافقة", callback_data: "approved:" + order.id },
            { text: "رفض", callback_data: "denied:" + order.id },
          ],
          ...appButtons(username, order.id),
        ],
      },
    });
    if (notified?.message_id) {
      db.prepare("INSERT OR REPLACE INTO tg_messages VALUES(?,?,?,?,?)").run(
        order.id,
        chat,
        notified.message_id,
        username,
        bot.split(":")[0],
      );
      const latest = read().s.orders.find((o: any) => o.id === order.id);
      if (latest?.decision)
        await updateNotice(latest, chat, notified.message_id, username);
    }
    if (!notified)
      console.warn("Telegram notification failed; reservation is saved.");
  }
  if (hook) {
    await telegram("answerCallbackQuery", {
      callback_query_id: q.id,
      text: to === "approved" ? "تمت الموافقة" : "تم الرفض",
    });
  }
  if (
    s.linked &&
    chat &&
    bot &&
    x.action === "change" &&
    ["approved", "denied"].includes(x.to)
  ) {
    const record = db
      .prepare("SELECT * FROM tg_messages WHERE id=? AND chat=? AND bot=?")
      .get(x.id, chat, bot.split(":")[0]);
    const messageId = record?.message_id || (hook ? q.message.message_id : 0);
    if (messageId && (!s.group || hook || mini || (await privateGroup(chat))))
      await updateNotice(
        s.orders.find((o: any) => o.id === x.id),
        chat,
        Number(messageId),
        String(record?.username || ""),
      );
  }
  return reply({ ok: true });
}
