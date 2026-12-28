// All reader names, phone numbers, chat IDs and bot credentials below are synthetic test fixtures.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { randomBytes, createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
test("Dour admin, reservation, storage, restore", async (t) => {
  const root = mkdtempSync(tmpdir() + "/dour-"),
    origin = "http://127.0.0.1:31478";
  const env = {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: 31478,
    PUBLIC_URL: origin,
    ADMIN_PASSWORD: randomBytes(24).toString("hex"),
    DATA_DIR: root + "/a",
    DEMO_BOOKS: "false",
    TELEGRAM_BOT_TOKEN: "",
  };
  let child,
    cookie = "";
  async function start() {
    child = spawn(process.execPath, ["server.mjs"], {
      env,
      stdio: ["ignore", "pipe", "inherit"],
    });
    await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit").then(() => {
        throw Error("Failed to start");
      }),
    ]);
  }
  async function stop() {
    if (child && child.exitCode === null && !child.killed) {
      child.kill();
      await once(child, "exit");
    }
  }
  t.after(async () => {
    await stop();
    rmSync(root, { recursive: true, force: true });
  });
  const call = (path, body, session = cookie) =>
    fetch(origin + path, {
      method: body ? "POST" : "GET",
      redirect: "manual",
      headers: {
        origin,
        cookie: session,
        "Content-Type":
          typeof body === "string"
            ? "application/x-www-form-urlencoded"
            : "application/json",
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  async function login() {
    const r = await call("/login", "password=" + env.ADMIN_PASSWORD);
    assert.equal(r.status, 303);
    cookie = r.headers.get("set-cookie").split(";")[0];
  }
  const get = async () => (await call("/api?admin=1")).json();
  await start();
  for (const path of ["/", "/admin", "/mini"]) {
    const html = await (await call(path)).text();
    assert.equal(
      html.split('<footer class="dour-footer">صُنع بِحُب من عُمان 💚</footer>')
        .length,
      2,
      path,
    );
  }
  const miniPage = await call("/mini");
  assert.match(await miniPage.text(), /telegram-web-app.js/);
  assert.equal((await call("/mini-login", "password=bad")).status, 401);
  const miniSession = await (
    await call("/mini-login", "password=" + env.ADMIN_PASSWORD)
  ).json();
  const headers = { origin, Authorization: "Bearer " + miniSession.id };
  const adminAPI = () => fetch(origin + "/api?admin=1", { headers });
  assert.equal((await adminAPI()).status, 200);
  await fetch(origin + "/mini-exit", { method: "POST", headers });
  assert.equal((await adminAPI()).status, 401);
  assert.equal((await call("/api?admin=1")).status, 401);
  assert.equal((await call("/login", "password=wrong")).status, 401);
  assert.equal(
    (await call("/api", { action: "save", title: "book" })).status,
    403,
  );
  await login();
  assert.equal((await get()).books.length, 0);
  assert.equal(
    (
      await call("/api", {
        action: "save",
        title: "كتاب",
        image: "data:image/jpeg;base64,/9j/2Q==",
      })
    ).status,
    200,
  );
  const { id, cover } = (await get()).books[0];
  const writers =
    "سعيد بن أحمد، محمد بن علي، عبدالله بن راشد، راشد بن محمد، مؤلف خامس، مؤلف سادس، مؤلف سابع، مؤلف ثامن، مؤلف تاسع";
  const longTags =
    "علم النفس، الفلسفة، الوعي، التنمية الشخصية، العلوم الاجتماعية";
  assert.equal(
    (
      await call("/api", {
        action: "save",
        id,
        title: "كتاب",
        author: writers + ", سعيد بن أحمد",
        cat: longTags + ", الوعي",
      })
    ).status,
    200,
  );
  assert.equal((await get()).books[0].cat, longTags);
  assert.equal(
    (await call("/api", { action: "save", id, title: "كتاب" })).status,
    200,
  );
  assert.equal(
    (await (await call("/api", undefined, "")).json()).books[0].cat,
    longTags,
  );

  for (const title of ["كتاب ثان", "كتاب سابق"]) {
    assert.equal((await call("/api", { action: "save", title })).status, 200);
  }
  const [legacy, other] = (await get()).books;
  const reserve = {
    action: "reserve",
    ids: [id, other.id],
    name: "قارئ",
    phone: "٠٠٠٠٠٠٠٠",
  };
  const getPublic = async () => (await call("/api", undefined, "")).json();
  const state = async (book) =>
    (await getPublic()).books.find((b) => b.id === book).state;
  assert.equal((await call("/api", reserve, "")).status, 200);
  assert.equal((await call("/api", reserve, "")).status, 409);
  let o = (await get()).orders[0];
  assert.equal(o.phone, "00000000");
  const change = (to, item) =>
    call("/api", { action: "change", id: o.id, to, item });
  assert.equal(await state(id), "");
  assert.equal((await change("approved")).status, 200);
  assert.equal((await change("approved")).status, 409);
  assert.equal(await state(id), "approved");
  assert.equal(await state(other.id), "approved");
  assert.equal(
    (await call("/api", { action: "remove", id: other.id })).status,
    409,
  );
  for (const book of [id, other.id])
    assert.equal((await change("out", book)).status, 200);
  assert.equal((await change("back", id)).status, 200);
  const manual = {
    action: "record-loan",
    bookId: legacy.id,
    name: "قارئ سابق",
    phone: "+96812345678",
    date: "2020-01-02",
  };
  assert.equal((await call("/api", manual, "")).status, 403);
  assert.equal(
    (await call("/api", { ...manual, date: "2020-02-30" })).status,
    409,
  );
  assert.equal(
    (await call("/api", { ...manual, date: "2999-01-01" })).status,
    409,
  );
  assert.equal(
    (await call("/api", { ...manual, bookId: other.id })).status,
    409,
  );
  assert.equal((await call("/api", manual)).status, 200);
  const manualOrder = (await get()).orders[0];
  assert.equal(manualOrder.source, "manual");
  assert.equal(manualOrder.phone, "12345678");
  assert.equal(
    manualOrder.items[0].out,
    Date.parse("2020-01-02T00:00:00+04:00"),
  );
  assert.equal((await call("/api", manual)).status, 409);
  const pub = await getPublic();
  assert.equal(pub.books.find((b) => b.id === id).author, writers);
  assert.equal(pub.orders, undefined);
  assert.ok(!JSON.stringify(pub).includes(manualOrder.phone));
  await stop();
  await start();
  await login();
  const d = await get();
  assert.ok(
    d.orders.find((x) => x.id === o.id).items.find((x) => x.id === id).back,
  );
  assert.equal(await state(id), "");
  assert.equal(await state(other.id), "out");
  assert.equal(await state(legacy.id), "out");
  const image = Buffer.from(
    await (await call("/api?cover=" + cover)).arrayBuffer(),
  ).toString("base64");
  assert.equal(image, "/9j/2Q==");
  // Web restore: validate the whole backup before changing the live library.
  const sendBackup = (file, key, host = origin) =>
    fetch(origin + (key ? "/backup/restore" : "/backup/preview"), {
      method: "POST",
      headers: {
        origin: host,
        cookie,
        "Content-Type": "application/json",
        ...(key ? { "X-Dour-Preview": key } : {}),
      },
      body: JSON.stringify(file),
    });
  const exportData = async () => (await call("/backup/download")).json();
  for (const route of ["status", "download", "previous", "preview", "restore"])
    assert.equal((await call("/backup/" + route, undefined, "")).status, 401);
  const file = await exportData();
  assert.equal(file.covers[cover], image);
  assert.equal(
    (await sendBackup(file, null, "https://example.org")).status,
    403,
  );
  for (const bad of [
    {},
    { ...file, covers: {} },
    { ...file, books: [...file.books, file.books[0]] },
    { ...file, orders: [{ items: [] }] },
  ])
    assert.equal((await sendBackup(bad)).status, 422);
  const big = { ...file, books: [...file.books], covers: { ...file.covers } };
  const largeCover = Buffer.concat([
    Buffer.from([255, 216, 255]),
    Buffer.alloc(700000),
    Buffer.from([255, 217]),
  ]).toString("base64");
  for (const n of ["test-a", "test-b"]) {
    big.books.push({ id: n, title: n, cover: n });
    big.covers[n] = largeCover;
  }
  assert.equal((await sendBackup(big)).status, 200);
  assert.deepEqual(await exportData(), file);
  const key = (await (await sendBackup(file)).json()).key;
  assert.equal((await sendBackup(big, key)).status, 409);
  await call("/api", { action: "save", title: "كتاب قبل الاستعادة" });
  const previous = await exportData();
  assert.equal((await sendBackup(file, key)).status, 409);
  assert.deepEqual(await exportData(), previous);
  const incoming = { ...file, linked: true, group: { id: 1234 } };
  const review = await (await sendBackup(incoming)).json();
  assert.equal(review.current.books, review.incoming.books + 1);
  assert.equal((await sendBackup(incoming, review.key)).status, 200);
  assert.equal((await get()).group, undefined);
  assert.equal((await get()).tg, false);
  assert.deepEqual(await (await call("/backup/previous")).json(), previous);
  assert.equal((await exportData()).covers[cover], image);
  assert.deepEqual((await exportData()).orders, file.orders);
  assert.equal((await sendBackup(incoming, review.key)).status, 409);
  await stop();
  env.DATA_DIR = root + "/b";
  const restore = () =>
    spawnSync(process.execPath, ["restore.mjs"], {
      env,
      input: JSON.stringify({ ...d, covers: { [cover]: image } }),
    });
  assert.equal(restore().status, 0);
  assert.notEqual(restore().status, 0);
  await start();
  await login();
  assert.deepEqual(await get(), d);
  assert.equal((await get()).books.find((b) => b.id === id).author, writers);
  assert.equal((await get()).books.find((b) => b.id === id).cat, longTags);
  assert.equal(await state(other.id), "out");
  assert.equal(
    (
      await call("/api", {
        action: "change",
        id: manualOrder.id,
        item: legacy.id,
        to: "back",
      })
    ).status,
    200,
  );
  assert.equal(await state(legacy.id), "");
  assert.equal(await state(other.id), "out");
  // Older one-copy inventory remains readable; a new title can have several copies.
  const available = async (book) =>
    (await getPublic()).books.find((b) => b.id === book).available;
  assert.equal(await available(id), 1);
  assert.equal(
    (await call("/api", { action: "save", title: "نسخ متعددة", copies: "2" }))
      .status,
    200,
  );
  const multi = (await get()).books[0].id;
  const editCount = (copies) =>
    call("/api", { action: "save", id: multi, title: "نسخ متعددة", copies });
  for (const invalid of ["", "0", "2.5", true, 1000])
    assert.equal((await editCount(invalid)).status, 409);
  assert.equal(await available(multi), 2);
  assert.equal((await get()).books[0].copies, 2);
  const reqs = [];
  for (const phone of ["10000001", "10000002", "10000003"]) {
    assert.equal(
      (
        await call(
          "/api",
          { action: "reserve", ids: [multi], name: "قارئ جديد", phone },
          "",
        )
      ).status,
      200,
    );
    reqs.push((await get()).orders[0].id);
  }
  assert.equal(await available(multi), 2); // Pending requests are not allocated.
  const step = (id, to) =>
    call("/api", { action: "change", id, to, item: multi });
  assert.equal((await step(reqs[0], "approved")).status, 200);
  assert.equal(await available(multi), 1);
  assert.equal(
    (await call("/api", { action: "remove", id: multi })).status,
    409,
  );
  assert.equal((await step(reqs[1], "approved")).status, 200);
  assert.equal(await available(multi), 0);
  assert.equal((await step(reqs[2], "approved")).status, 409);
  assert.equal((await editCount("1")).status, 409);
  assert.equal((await step(reqs[0], "out")).status, 200);
  assert.equal(await available(multi), 0);
  assert.equal((await step(reqs[0], "back")).status, 200);
  assert.equal(await available(multi), 1);
  assert.equal((await step(reqs[2], "approved")).status, 200);
  assert.equal((await step(reqs[1], "cancel")).status, 200);
  assert.equal(await available(multi), 1);
  assert.equal((await editCount("1")).status, 200);
  assert.equal(await available(multi), 0);
  await stop();
  await start();
  await login();
  assert.equal(await available(multi), 0);
  assert.equal((await get()).books.find((b) => b.id === multi).copies, 1);
  await call("/logout", "x");
  assert.equal((await call("/api?admin=1")).status, 401);
});

test("Telegram private and group approvals, privacy, membership and duplicate protection", async (t) => {
  const root = mkdtempSync(tmpdir() + "/dour-tg-");
  const env = {
    DATA_DIR: root,
    DEMO_BOOKS: "true",
    TELEGRAM_BOT_TOKEN: "test-only-not-a-real-bot",
    TELEGRAM_CHAT_ID: "10000001",
  };
  const orig = Object.fromEntries(
    Object.keys(env).map((k) => [k, process.env[k]]),
  );
  Object.assign(process.env, env);
  const group = { id: -10077777, type: "supergroup", title: "Team" };
  let role = "member";
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push([String(url).split("/").at(-1), JSON.parse(options.body)]);
    const [method, body] = calls.at(-1);
    const result =
      method === "getChat"
        ? group
        : method === "getMe"
          ? { id: 501, username: "DourTestBot", has_main_web_app: true }
          : method === "sendMessage"
            ? { message_id: 44 }
            : method === "getChatMember"
              ? {
                  user: { id: body.user_id },
                  status:
                    body.user_id === 501 || body.user_id === 22
                      ? "administrator"
                      : role,
                }
              : true;
    return Response.json({ ok: true, result });
  });
  t.after(() => {
    for (const [k, v] of Object.entries(orig))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    rmSync(root, { recursive: true, force: true });
  });
  const { POST, GET } = await import("./api.ts");
  const origin = "https://books.example.org";
  const req = (path, data, extra = {}) =>
    new Request(origin + path, {
      method: "POST",
      headers: { origin, "Content-Type": "application/json", ...extra },
      body: JSON.stringify(data),
    });
  const current = async () =>
    (await GET(new Request(origin + "/api?admin"), true)).json();
  assert.equal((await POST(req("/api", { action: "link" }), true)).status, 200);
  assert.equal(
    (
      await POST(
        req("/api", {
          action: "reserve",
          ids: ["1"],
          name: "قارئ",
          phone: "12345678",
        }),
        false,
      )
    ).status,
    200,
  );
  const order = (await current()).orders[0];
  const notice = calls.find(([m]) => m === "sendMessage")[1];
  assert.doesNotMatch(notice.text, /12345678/);
  const secret = calls.find(([m]) => m === "setWebhook")[1].secret_token;
  const update = {
    callback_query: {
      id: "test-query",
      data: "approved:" + order.id,
      from: { id: 10000001 },
      message: { chat: { id: 10000001, type: "private" }, message_id: 1 },
    },
  };
  const hook = (data, value = secret) =>
    POST(
      req("/api?telegram=1", data, {
        "X-Telegram-Bot-Api-Secret-Token": value,
      }),
      false,
    );
  assert.equal((await hook(update, "invalid")).status, 403);
  const wrongChat = structuredClone(update);
  wrongChat.callback_query.message.chat.type = "group";
  assert.equal((await hook(wrongChat)).status, 200);
  assert.equal((await current()).orders[0].items[0].state, "pending");
  assert.equal((await hook(update)).status, 200);
  const approved = (await current()).orders[0];
  assert.equal(approved.items[0].state, "approved");
  assert.equal((await hook(update)).status, 200);
  assert.deepEqual((await current()).orders[0], approved);

  delete process.env.TELEGRAM_CHAT_ID;
  const pair = () => POST(req("/api", { action: "pair" }), true);
  assert.equal((await pair()).status, 200);
  const code = (await current()).pairing.code;
  const message = { chat: group, text: code, from: { id: 23 } };
  await hook({ message });
  assert.equal((await current()).group, undefined);
  message.from.id = 22;
  await hook({ message });
  assert.equal((await current()).group.id, String(group.id));
  assert.equal((await current()).pairing, undefined);
  const book = async (n) => {
    assert.equal(
      (
        await POST(
          req("/api", {
            action: "reserve",
            name: "reader",
            phone: "12345678",
            ids: [String(n)],
          }),
          false,
        )
      ).status,
      200,
    );
    return (await current()).orders[0];
  };
  const second = await book(2);
  const text = calls.filter(([m]) => m === "sendMessage").at(-1)[1];
  assert.equal(text.chat_id, String(group.id));
  assert.equal(
    text.reply_markup.inline_keyboard[1][0].url,
    "https://t.me/DourTestBot?startapp=order_" + second.id,
  );
  const signed = (age = 0) => {
    const params = new URLSearchParams({
      auth_date: String(Math.floor(Date.now() / 1000) - age),
      user: JSON.stringify({ id: 23, first_name: "TestReviewer" }),
    });
    const key = createHmac("sha256", "WebAppData")
      .update(env.TELEGRAM_BOT_TOKEN)
      .digest();
    params.set(
      "hash",
      createHmac("sha256", key)
        .update(
          "auth_date=" +
            params.get("auth_date") +
            "\nuser=" +
            params.get("user"),
        )
        .digest("hex"),
    );
    return params.toString();
  };
  const mini = (extra = {}) =>
    POST(
      req("/api?mini=1", { action: "list", initData: signed(), ...extra }),
      false,
    );
  assert.equal((await mini({ initData: signed() + "x" })).status, 403);
  assert.equal((await mini({ initData: signed(1800) })).status, 403);
  assert.equal((await mini({ action: "unlink" })).status, 403);
  assert.equal(
    (await mini({ action: "change", id: second.id, to: "out" })).status,
    403,
  );
  role = "left";
  assert.equal((await mini()).status, 403);
  role = "member";
  const team = await (await mini()).json();
  assert.equal(team.orders[0].id, second.id);
  assert.doesNotMatch(JSON.stringify(team), /phone|12345678|pairing/);

  assert.doesNotMatch(text.text, /12345678|كتب قيد الاستعارة/);
  const press = (to = "approved", chat = group, order = second) =>
    hook({
      callback_query: {
        id: "cb",
        message: { chat, message_id: 44, text: text.text },
        data: to + ":" + order.id,
        from: { id: 23, first_name: "TestReviewer" },
      },
    });
  await press("approved", { ...group, id: -999 });
  for (role of ["left", "kicked", "restricted", "unknown"]) await press();
  role = "member";
  group.username = "public";
  await press();
  delete group.username;
  assert.equal((await current()).orders[0].items[0].state, "pending");
  await press();
  await press("denied");
  const decided = (await current()).orders[0];
  assert.equal(decided.items[0].state, "approved");
  assert.equal(decided.decision.by, "TestReviewer");
  const edit = calls.filter(([m]) => m === "editMessageText").at(-1)[1];
  assert.match(edit.text, /TestReviewer/);
  assert.equal(edit.reply_markup.inline_keyboard.length, 1);
  assert.ok(edit.reply_markup.inline_keyboard[0][0].url);
  const third = await book(3);
  const reject = { action: "change", to: "denied", id: third.id };
  assert.equal((await mini(reject)).status, 200);
  assert.equal((await mini(reject)).status, 409);
  await press("approved", group, third);
  assert.match(
    calls.filter(([m]) => m === "editMessageText").at(-1)[1].text,
    /رفض الطلب/,
  );
  assert.equal(
    (await (await mini({ target: third.id })).json()).orders[0].decision.by,
    "TestReviewer",
  );
  assert.equal((await current()).orders[0].items[0].state, "denied");
  const fourth = await book(4);
  await POST(req("/api", { action: "unlink" }), true);
  assert.equal((await mini()).status, 403);
  await press("approved", group, fourth);
  assert.equal((await current()).orders[0].items[0].state, "pending");
});
test("Arabic and English category delimiters, suggestions and OR filters", async () => {
  const { categories, categoryText, matchesCategory } = await import(
    "./app/model.ts"
  );
  assert.deepEqual(categories("تاريخ"), ["تاريخ"]);
  assert.deepEqual(categories("تاريخ، تاريخ, فلسفة\nعلوم"), [
    "تاريخ",
    "فلسفة",
    "علوم",
  ]);
  assert.equal(categoryText("  ,، "), "أخرى");
  assert.equal(
    categoryText(["علم   النفس", "علم النفس", "Art", "art"]),
    "علم النفس، Art",
  );
  assert.equal(matchesCategory("أدب، تاريخ", ["علوم", "تاريخ"]), true);
  assert.equal(matchesCategory("علم النفس", ["علم"]), false);
  assert.equal(matchesCategory("أدب", []), true);
});
