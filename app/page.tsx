"use client";
import Tags from "./tags";
import { categories, tagKey, matchesCategory } from "./model";
import { BackupPanel } from "./BackupPanel";
import { useState, useEffect } from "react";
import {
  BookOpen,
  Bookmark,
  Search,
  LayoutGrid,
  List,
  Plus,
  Check,
  X,
  SlidersHorizontal,
  ChevronDown,
  ArrowDownAZ,
  Trash2,
  Pencil,
  Send,
  BookMarked,
} from "lucide-react";
import { states, status, stock, MAX_COPIES } from "./model";
import { Readers } from "./readers";
import { Cover } from "./cover";
const stamp = (n: number, dateOnly = false) =>
  new Date(n).toLocaleString("ar-OM", {
    timeZone: "Asia/Muscat",
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(dateOnly ? {} : { hour: "numeric", minute: "2-digit" }),
  });
const todayInOman = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Muscat",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[أآإ]/g, "ا")
    .replace(/[ً-ّْ]/g, "");
async function photo(f: File) {
  const img = await createImageBitmap(f),
    canvas = document.createElement("canvas"),
    ratio = Math.min(1, 900 / img.height, 700 / img.width);
  canvas.width = img.width * ratio;
  canvas.height = img.height * ratio;
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.87);
}
export default function Page({ owner = "", exit = () => {} } = {}) {
  const headers = owner ? { Authorization: "Bearer " + owner } : {};

  const [admin, A] = useState(
      !!owner || location.pathname.startsWith("/admin"),
    ),
    [data, D] = useState<any>({ books: [], orders: [] }),
    [tab, T] = useState("الطلبات"),
    [q, Q] = useState(""),
    [cat, C] = useState<string[]>([]),
    [authors, setAuthors] = useState<string[]>([]),
    [findAuthor, find] = useState(""),
    [avail, V] = useState(false),
    [sort, S] = useState(""),
    [list, L] = useState(false),
    [ids, I] = useState<string[]>([]),
    [modal, M] = useState(""),
    [edit, E] = useState<any>({}),
    [err, R] = useState(""),
    [busy, B] = useState(false),
    [loaded, H] = useState(false);
  async function refresh(a = admin) {
    try {
      const r = await fetch("/api" + (a ? "?admin=1" : ""), {
          cache: "no-store",
          headers,
        }),
        d: any = await r.json();
      if (r.status === 401) {
        if (owner) exit();
        else location.reload();
        return;
      }
      if (!r.ok) {
        R(d.error);
        return;
      }
      D(d);
      H(true);
    } catch {
      R("تعذّر تحميل المكتبة، أعد المحاولة");
    }
  }
  useEffect(() => {
    const a = !!owner || location.pathname.startsWith("/admin");
    A(a);
    refresh(a);
    const update = () => refresh(a);
    window.addEventListener("focus", update);
    return () => window.removeEventListener("focus", update);
  }, []);
  function open(m: string) {
    find("");
    M(m);
    R("");
  }
  async function act(x: any) {
    if (busy) return;
    B(true);
    R("");
    try {
      if (x.file?.size) x.image = await photo(x.file);
      delete x.file;
      const r = await fetch("/api", {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify(x),
        }),
        d: any = await r.json();
      if (!r.ok) R(d.error);
      else {
        if (x.action === "reserve") {
          I([]);
          open("تم إرسال طلبك");
        } else open("");
      }
      await refresh();
    } catch {
      R("تعذّر تنفيذ العملية، تحقق من الاتصال وصيغة الصورة");
    } finally {
      B(false);
    }
  }
  const books: any[] = data.books,
    orders: any[] = data.orders || [],
    chosen = books.filter((b) => ids.includes(b.id)),
    catalog = !admin || tab === "الكتب";
  const options = categories(books.flatMap((b) => categories(b.cat))).sort(
    (a, b) => a.localeCompare(b, "ar"),
  );
  const active = cat.filter((key) =>
    options.some((label) => tagKey(label) === key),
  );
  const names = categories(books.flatMap((b) => categories(b.author))).sort(
    (a, b) => a.localeCompare(b, "ar"),
  );
  const selectedAuthors = authors.filter((k) =>
    names.some((n) => tagKey(n) === k),
  );
  const filterCount = active.length + selectedAuthors.length;
  const matchingNames = names.filter(
    (n) =>
      norm(n).includes(norm(findAuthor.trim())) ||
      selectedAuthors.includes(tagKey(n)),
  );
  const visible = books.filter(
    (b) =>
      matchesCategory(b.cat, active) &&
      matchesCategory(b.author, selectedAuthors) &&
      (!avail || !(admin ? status(data, b.id) : b.state)) &&
      norm(b.title + " " + b.author).includes(norm(q)),
  );
  if (sort) visible.sort((a, b) => a[sort].localeCompare(b[sort], "ar"));
  function toggle(id: string) {
    I(ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]);
  }
  const matches = (o: any) =>
    norm(
      o.name + o.phone + o.items.map((i: any) => i.title).join(" "),
    ).includes(norm(q));
  const actions = (o: any, i: any, to: string, label: string) => (
    <button
      disabled={busy}
      className={["cancel", "denied"].includes(to) ? "light" : ""}
      onClick={() => act({ action: "change", id: o.id, item: i?.id, to })}
    >
      {label}
    </button>
  );
  const row = (o: any, i: any) => (
    <div className="line" key={o.id + i.id}>
      <div>
        <b>{i.title}</b> · {states[i.state]}
        {i.out && <small>استلام {stamp(i.out, o.source === "manual")}</small>}
        {i.back && <small>إرجاع {stamp(i.back)}</small>}
      </div>
      <div className="flex">
        {i.state === "approved" && (
          <>
            {actions(o, i, "out", "تم التسليم")}
            {actions(o, i, "cancel", "إلغاء")}
          </>
        )}
        {i.state === "out" && actions(o, i, "back", "تم الإرجاع")}
      </div>
    </div>
  );
  const search = (
    <label className="search">
      <Search />
      <input
        placeholder={
          catalog
            ? "ابحث عن كتاب أو مؤلف..."
            : "ابحث بالاسم أو الرقم أو الكتاب..."
        }
        value={q}
        onChange={(e) => Q(e.target.value)}
      />
      {q && (
        <button className="icon" aria-label="مسح" onClick={() => Q("")}>
          <X />
        </button>
      )}
    </label>
  );
  return (
    <>
      <header>
        <div className="wrap line">
          <a href="/" className="brand">
            <BookOpen size={37} />
            دور
          </a>
          {owner ? (
            <button onClick={exit}>العودة للطلبات</button>
          ) : admin ? (
            <div className="flex">
              <a href="/">الحجز</a>
              <form method="post" action="/logout">
                <button className="light">خروج</button>
              </form>
            </div>
          ) : (
            <button onClick={() => open("كتب الحجز")}>
              <Bookmark size={19} />
              حجزي <span className="count">{ids.length}</span>
            </button>
          )}
        </div>
      </header>
      <main className="wrap">
        {!admin ? (
          <section className="hero">
            <div>
              <h1>ماذا تحب أن تقرأ؟</h1>
              <p>تصفّح مكتبتي واختر الكتب التي تودّ استعارتها.</p>
              {search}
            </div>
          </section>
        ) : (
          <section className="dashboard">
            <h2>إدارة المكتبة</h2>
            {loaded && (
              <>
                <nav className="flex">
                  {["الطلبات", "المستعيرون", "الكتب", "تيليجرام"].map((t) => (
                    <button
                      key={t}
                      className={tab === t ? "" : "light"}
                      onClick={() => {
                        T(t);
                        Q("");
                        C([]);
                        setAuthors([]);
                        V(false);
                        R("");
                      }}
                    >
                      {t}
                      {t === "الطلبات"
                        ? " · " +
                          orders.filter((o) => o.items[0].state === "pending")
                            .length
                        : ""}
                    </button>
                  ))}
                  {(tab === "الطلبات" || tab === "المستعيرون") && (
                    <button
                      className="light"
                      onClick={() => open("تسجيل إعارة قائمة")}
                    >
                      <Plus /> تسجيل إعارة قائمة
                    </button>
                  )}
                </nav>
                {tab !== "تيليجرام" && search}
              </>
            )}
          </section>
        )}
        {err && !modal && (
          <p role="alert">
            {err}{" "}
            {admin && !loaded && (
              <a target="_top" href="/admin">
                دخول صاحب المكتبة
              </a>
            )}
          </p>
        )}
        {catalog && (!admin || loaded) && (
          <>
            <div className="tools">
              <h2>
                رفوف المكتبة <em>{visible.length} كتابًا</em>
              </h2>
              <div className="flex controls">
                {admin && (
                  <button
                    onClick={() => {
                      E({});
                      open("إضافة كتاب");
                    }}
                  >
                    <Plus />
                    إضافة كتاب
                  </button>
                )}
                <button
                  className={filterCount || avail ? "" : "light"}
                  onClick={() => open("تصفية الكتب")}
                >
                  <SlidersHorizontal />
                  تصفية
                  {filterCount ? " (" + filterCount + ")" : avail ? " •" : ""}
                </button>
                <label className="sort">
                  <ArrowDownAZ />
                  {sort === "title"
                    ? "أبجديًا"
                    : sort === "author"
                      ? "المؤلف"
                      : "الأحدث"}
                  <ChevronDown size={15} />
                  <select
                    aria-label="ترتيب الكتب"
                    value={sort}
                    onChange={(e) => S(e.target.value)}
                  >
                    <option value="">الأحدث</option>
                    <option value="title">أبجديًا</option>
                    <option value="author">المؤلف</option>
                  </select>
                </label>
                <div className="switch">
                  <button
                    aria-label="عرض الأغلفة"
                    aria-pressed={!list}
                    onClick={() => L(false)}
                  >
                    <LayoutGrid />
                  </button>
                  <button
                    aria-label="عرض الأسماء"
                    aria-pressed={list}
                    onClick={() => L(true)}
                  >
                    <List />
                  </button>
                </div>
              </div>
            </div>
            <div className={list ? "rows" : "grid"}>
              {visible.map((b) => {
                const selected = ids.includes(b.id),
                  state = admin ? "" : b.state,
                  inventory = admin ? stock(data, b) : null;
                return (
                  <article key={b.id} className={selected ? "selected" : ""}>
                    <button
                      className="tile"
                      disabled={!admin && !!state}
                      aria-pressed={selected}
                      onClick={() => {
                        if (admin) {
                          E(b);
                          open("تعديل الكتاب");
                        } else toggle(b.id);
                      }}
                    >
                      {!list && (
                        <div
                          className="stage"
                          style={{
                            background: [
                              "#f4ede1",
                              "#e9eff0",
                              "#e5efea",
                              "#eeecf6",
                              "#faebe2",
                              "#f2ece6",
                            ][b.art % 6],
                          }}
                        >
                          <Cover b={b} />
                        </div>
                      )}
                      <div className="info">
                        <b>{b.title}</b>
                        {!list && <small>{b.author}</small>}
                        {inventory && (
                          <small className="copy-count">
                            {inventory.available} متاحة من {inventory.copies}{" "}
                            نسخة
                          </small>
                        )}
                      </div>
                      {state && !admin ? (
                        <span className="mark">{states[state]}</span>
                      ) : (
                        <span className="add">
                          {admin ? <Pencil /> : selected ? <Check /> : <Plus />}
                        </span>
                      )}
                    </button>
                  </article>
                );
              })}
            </div>
            {loaded && !visible.length && (
              <p>لا توجد كتب مطابقة. جرّب تغيير البحث أو التصفية.</p>
            )}
          </>
        )}
        {admin && loaded && tab === "الطلبات" && (
          <>
            {!orders.some(matches) && <p>لا توجد طلبات حتى الآن.</p>}
            {orders.filter(matches).map((o) => (
              <section key={o.id} className="panel">
                <h3>
                  {o.name} · {o.phone}
                </h3>
                <small>
                  {o.source === "manual" ? "إعارة مباشرة" : "طلب الحجز"} ·{" "}
                  {stamp(o.date, o.source === "manual")}
                </small>
                {o.decision && (
                  <small>
                    {o.decision.to === "approved" ? "وافق" : "رفض"} ·{" "}
                    {o.decision.by} · {stamp(o.decision.at)}
                  </small>
                )}
                {o.items.map((i: any) => row(o, i))}
                {o.items[0].state === "pending" && (
                  <div className="flex">
                    {actions(o, null, "approved", "موافقة")}
                    {actions(o, null, "denied", "رفض")}
                  </div>
                )}
              </section>
            ))}
          </>
        )}
        {admin && loaded && tab === "المستعيرون" && (
          <Readers
            key={q}
            orders={orders}
            books={books}
            matches={matches}
            actions={actions}
            stamp={stamp}
            query={q}
          />
        )}
        {admin && loaded && tab === "تيليجرام" && (
          <section className="panel">
            <h3>{data.tg ? "الربط مفعّل" : "الربط غير مفعّل"}</h3>
            {data.group && <h4>{data.group.title}</h4>}
            <p>
              أضف رمز البوت في TELEGRAM_BOT_TOKEN. اجعل البوت مشرفًا في مجموعة
              خاصة، ثم أنشئ أمر الربط وأرسله بنفسك كمشرف في المجموعة. كل عضو
              حالي يقدر يوافق أو يرفض. تظهر أسماء المستعيرين والكتب المطلوبة
              فقط، وتبقى أرقام الهواتف في لوحة الإدارة.
            </p>
            <button disabled={busy} onClick={() => act({ action: "pair" })}>
              إنشاء أمر ربط المجموعة
            </button>
            {data.pairing && (
              <div>
                <p>
                  انسخ الأمر وأرسله إلى مجموعتك الخاصة فقط خلال عشر دقائق، ثم
                  اضغط تحديث الحالة.
                </p>
                <input
                  dir="ltr"
                  readOnly
                  value={data.pairing.code}
                  style={{ width: "100%", padding: 12 }}
                  onClick={(e) => e.currentTarget.select()}
                />
                <button className="light" onClick={() => refresh(true)}>
                  تحديث الحالة
                </button>
              </div>
            )}
            <p>
              إذا تغيّر رابط الموقع، حدّث الربط. للمحادثة الفردية فقط أضف
              TELEGRAM_CHAT_ID.
            </p>
            <div className="flex">
              <button disabled={busy} onClick={() => act({ action: "link" })}>
                <Send />
                {data.group ? "تحديث الربط" : "ربط البوت"}
              </button>
              {(data.linked || data.pairing) && (
                <button
                  disabled={busy}
                  className="light"
                  onClick={() => act({ action: "unlink" })}
                >
                  فصل البوت
                </button>
              )}
            </div>
          </section>
        )}
        {admin && loaded && tab === "الكتب" && (
          <BackupPanel
            owner={owner}
            refresh={async () => {
              Q("");
              C([]);
              setAuthors([]);
              V(false);
              I([]);
              await refresh(true);
            }}
          />
        )}
      </main>
      {modal && (
        <div
          className="shade"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) open("");
          }}
        >
          <section className="dialog" role="dialog" aria-modal="true">
            <div className="line">
              <h2>{modal}</h2>
              <button
                className="icon"
                aria-label="إغلاق"
                onClick={() => open("")}
              >
                <X />
              </button>
            </div>
            {modal === "تصفية الكتب" ? (
              <>
                <small>
                  اختر مؤلفًا أو أكثر، ويمكنك تضييق النتائج بالتصنيف.
                </small>
                {[
                  {
                    heading: "المؤلفون",
                    values: matchingNames,
                    selected: selectedAuthors,
                    update: setAuthors,
                  },
                  {
                    heading: "التصنيفات",
                    values: options,
                    selected: active,
                    update: C,
                  },
                ].map(({ heading, values, selected, update }) => (
                  <section
                    className="filterGroup"
                    key={heading}
                    aria-label={heading}
                  >
                    <h3>{heading}</h3>
                    {heading === "المؤلفون" && names.length > 0 && (
                      <input
                        className="authorSearch"
                        type="search"
                        placeholder="ابحث عن مؤلف"
                        value={findAuthor}
                        onChange={(e) => find(e.target.value)}
                      />
                    )}
                    <div className="tagRow tagFilter">
                      <button
                        type="button"
                        aria-pressed={!selected.length}
                        className={selected.length ? "light" : ""}
                        onClick={() => {
                          update([]);
                          if (heading === "المؤلفون") find("");
                        }}
                      >
                        الكل
                      </button>
                      {values.map((label) => {
                        const key = tagKey(label),
                          checked = selected.includes(key);
                        return (
                          <button
                            type="button"
                            key={key}
                            aria-pressed={checked}
                            className={checked ? "" : "light"}
                            onClick={() =>
                              update(
                                checked
                                  ? selected.filter((k) => k !== key)
                                  : [...selected, key],
                              )
                            }
                          >
                            {checked && <Check size={16} />}
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ))}
                <p>
                  <label>
                    <input
                      type="checkbox"
                      checked={avail}
                      onChange={() => V(!avail)}
                    />{" "}
                    المتاحة للاستعارة فقط
                  </label>
                </p>
                <button className="wide" onClick={() => open("")}>
                  عرض النتائج ({visible.length})
                </button>
              </>
            ) : modal === "كتب الحجز" ? (
              chosen.length ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    act({
                      ...Object.fromEntries(new FormData(e.currentTarget)),
                      action: "reserve",
                      ids,
                    });
                  }}
                >
                  {chosen.map((b) => (
                    <div className="line" key={b.id}>
                      {b.title}
                      <button
                        className="icon"
                        type="button"
                        aria-label="إزالة"
                        onClick={() => toggle(b.id)}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  ))}
                  <label>
                    الاسم
                    <input name="name" required maxLength={60} />
                  </label>
                  <label>
                    رقم الهاتف
                    <input
                      name="phone"
                      required
                      inputMode="numeric"
                      maxLength={8}
                      placeholder="٨ أرقام"
                      onInput={(e) => {
                        e.currentTarget.value = e.currentTarget.value
                          .replace(/[٠-٩]/g, (c) =>
                            String(c.charCodeAt(0) - 1632),
                          )
                          .replace(/\D/g, "");
                      }}
                      pattern="[0-9]{8}"
                    />
                  </label>
                  <small>
                    يستلم صاحب المكتبة بياناتك لمراجعة الطلب والتواصل معك.
                  </small>
                  <button disabled={busy}>
                    {busy ? "جارٍ الإرسال…" : "إرسال طلب الحجز"}
                  </button>
                </form>
              ) : (
                <p>اضغط على علامة + بجانب الكتاب لإضافته إلى حجزك.</p>
              )
            ) : modal === "تسجيل إعارة قائمة" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  act({
                    ...Object.fromEntries(new FormData(e.currentTarget)),
                    action: "record-loan",
                  });
                }}
              >
                <p>سجّل كتابًا سلّمته بالفعل. ستظهر النسخة كمُعارة فورًا.</p>
                <label>
                  الكتاب
                  <select name="bookId" required defaultValue="">
                    <option value="" disabled>
                      اختر نسخة متاحة
                    </option>
                    {books
                      .filter((b) => !status(data, b.id))
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.title}
                          {b.author ? " · " + b.author : ""}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  اسم المستعير
                  <input name="name" required maxLength={60} />
                </label>
                <label>
                  رقم الهاتف
                  <input
                    name="phone"
                    required
                    inputMode="numeric"
                    maxLength={8}
                  />
                </label>
                <label>
                  تاريخ التسليم
                  <input
                    name="date"
                    type="date"
                    required
                    defaultValue={todayInOman()}
                    max={todayInOman()}
                  />
                </label>
                <button
                  disabled={busy || !books.some((b) => !status(data, b.id))}
                >
                  تسجيل الإعارة
                </button>
              </form>
            ) : modal === "تم إرسال طلبك" ? (
              <p>طلبك بانتظار موافقة صاحب المكتبة.</p>
            ) : (
              <form
                key={edit.id}
                onSubmit={(e) => {
                  e.preventDefault();
                  act({
                    ...Object.fromEntries(new FormData(e.currentTarget)),
                    action: "save",
                    id: edit.id,
                  });
                }}
              >
                <label>
                  اسم الكتاب
                  <input required name="title" defaultValue={edit.title} />
                </label>
                <Tags name="author" initial={edit.author} options={names} />
                <Tags initial={edit.cat} options={options} />
                <label>
                  عدد النسخ
                  <input
                    type="number"
                    name="copies"
                    inputMode="numeric"
                    required
                    min={1}
                    max={MAX_COPIES}
                    step={1}
                    defaultValue={stock(data, edit).copies}
                  />
                </label>
                {edit.id &&
                  (() => {
                    const c = stock(data, edit);
                    return (
                      <small>
                        متاح: {c.available} · محجوز: {c.reserved} · مُعار:{" "}
                        {c.borrowed}
                      </small>
                    );
                  })()}
                <label>
                  صورة الغلاف
                  <input type="file" name="file" accept="image/*" />
                </label>
                <button disabled={busy}>حفظ الكتاب</button>
                {edit.id && (
                  <button
                    type="button"
                    className="light"
                    onClick={() =>
                      confirm("حذف الكتاب من المكتبة؟") &&
                      act({ action: "remove", id: edit.id })
                    }
                  >
                    حذف الكتاب
                  </button>
                )}
              </form>
            )}
            {err && <p role="alert">{err}</p>}
          </section>
        </div>
      )}
    </>
  );
}
