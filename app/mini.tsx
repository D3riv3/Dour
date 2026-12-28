import { useState, useEffect } from "react";
import {
  BookOpen,
  RefreshCw,
  LockKeyhole,
  Check,
  BookMarked,
  Search,
} from "lucide-react";
import Page from "./page";
import { states } from "./model";
const tg = (window as any).Telegram?.WebApp;
const start = tg?.initDataUnsafe?.start_param || "";
const target = /^order_[a-f0-9-]{36}$/.test(start) ? start.slice(6) : "";
const when = (t: number) =>
  new Date(t).toLocaleString("ar-OM", {
    timeZone: "Asia/Muscat",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
export default function Mini() {
  const [owner, O] = useState(""),
    [login, L] = useState(false),
    [data, D] = useState<any>(null),
    [busy, B] = useState(false),
    [err, E] = useState(""),
    [query, Q] = useState(""),
    [focus, F] = useState(target);
  async function request(action = "list", id = "", to = "") {
    if (busy) return;
    B(true);
    E("");
    try {
      if (!tg?.initData) throw Error("افتح التطبيق من زر دور داخل تيليجرام.");
      const r = await fetch("/api?mini=1", {
        method: "POST",
        credentials: "omit",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          initData: tg.initData,
          action,
          target: focus,
          id,
          to,
        }),
      });
      const result = (await r.json()) as any;
      if (!r.ok) {
        if (r.status === 403) D(null);
        throw Error(result.error || "تعذّر تنفيذ العملية. أعد فتح التطبيق.");
      }
      if (action === "list") D(result);
      else {
        D((prev: any) => ({
          ...prev,
          pending: Math.max(0, prev.pending - 1),
          orders: prev.orders.map((o: any) =>
            o.id !== id
              ? o
              : {
                  ...o,
                  items: o.items.map((i: any) => ({ ...i, state: to })),
                  decision: { by: "أنت", at: Date.now() },
                },
          ),
        }));
        F(id);
        tg?.HapticFeedback?.notificationOccurred("success");
      }
    } catch (e: any) {
      E(e.message || "تعذّر الاتصال. حاول مرة أخرى.");
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    tg?.ready();
    tg?.expand();
    request();
  }, []);
  function exit() {
    if (owner)
      fetch("/mini-exit", {
        method: "POST",
        credentials: "omit",
        headers: { Authorization: "Bearer " + owner },
      }).catch(() => {});
    O("");
    L(false);
    E("");
    request();
  }
  useEffect(() => {
    if (!tg?.BackButton) return;
    const back = tg.BackButton;
    if (login || owner) {
      back.show();
      back.onClick(exit);
    } else back.hide();
    return () => back.offClick(exit);
  }, [login, owner]);
  if (owner) return <Page owner={owner} exit={exit} />;
  return (
    <main className="team">
      <div className="line">
        <span className="brand">
          <BookOpen />
          دور
        </span>
        <button
          className="light"
          onClick={() => {
            L(!login);
            E("");
          }}
        >
          <LockKeyhole size={16} />
          {login ? "الطلبات" : "الإدارة الكاملة"}
        </button>
      </div>
      {login ? (
        <form
          className="panel"
          onSubmit={async (e) => {
            e.preventDefault();
            B(true);
            E("");
            try {
              const r = await fetch("/mini-login", {
                method: "POST",
                credentials: "omit",
                body: new URLSearchParams(new FormData(e.currentTarget) as any),
              });
              if (r.ok) O(((await r.json()) as any).id);
              else
                E(
                  r.status === 429
                    ? "انتظر عشر دقائق ثم حاول مجددًا."
                    : "تحقّق من كلمة المرور.",
                );
            } catch {
              E("تعذّر الاتصال بالخادم.");
            } finally {
              B(false);
            }
          }}
        >
          <h2>إدارة المكتبة</h2>
          <label>
            كلمة مرور الإدارة
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          <button disabled={busy}>دخول</button>
        </form>
      ) : (
        <>
          <div className="teamBanner">
            <h2>طلبات الاستعارة</h2>
            <span>
              {data ? "بانتظار القرار · " + data.pending : "مكتبة دور"}
            </span>
          </div>
          <div className="line">
            <label className="search">
              <Search size={18} />
              <input
                placeholder="اسم المستعير أو الكتاب"
                value={query}
                onChange={(e) => Q(e.target.value)}
              />
            </label>
            <button
              className="light"
              aria-label="تحديث"
              disabled={busy}
              onClick={() => request()}
            >
              <RefreshCw size={18} />
            </button>
          </div>
          {busy && <p role="status">جارٍ التحديث…</p>}
          {data?.orders.length === 0 && <p>كل الطلبات تمت مراجعتها.</p>}
          {data?.orders
            .filter((o: any) =>
              [o.name, ...o.items.map((i: any) => i.title)]
                .join(" ")
                .includes(query.trim()),
            )
            .map((o: any) => (
              <section
                key={o.id}
                className={"panel " + (o.id === focus ? "focusOrder" : "")}
              >
                <div className="line">
                  <h3>{o.name}</h3>
                  <small>{when(o.date)}</small>
                </div>
                {o.items.map((i: any, j: number) => (
                  <div className="teamBook" key={j}>
                    {i.cover ? (
                      <img src={"/api?cover=" + i.cover} alt="" />
                    ) : (
                      <BookMarked size={19} />
                    )}
                    <b>{i.title}</b>
                    <small>{states[i.state]}</small>
                  </div>
                ))}
                {o.items.every((i: any) => i.state === "pending") ? (
                  <div className="line">
                    <button
                      disabled={busy}
                      onClick={() => request("change", o.id, "approved")}
                    >
                      <Check size={18} />
                      موافقة
                    </button>
                    <button
                      disabled={busy}
                      className="light"
                      onClick={() => {
                        if (confirm("رفض طلب " + o.name + "؟"))
                          request("change", o.id, "denied");
                      }}
                    >
                      رفض
                    </button>
                  </div>
                ) : (
                  o.decision && (
                    <small>
                      راجعه {o.decision.by} · {when(o.decision.at)}
                    </small>
                  )
                )}
              </section>
            ))}
        </>
      )}
      {err && <p role="alert">{err}</p>}
    </main>
  );
}
