import { useState } from "react";
import {
  ChevronDown,
  BookOpen,
  Clock3,
  CircleCheck,
  BookMarked,
} from "lucide-react";
import { Cover } from "./cover";

const sections = [
  { key: "out", label: "قيد الاستعارة", Icon: BookOpen },
  { key: "approved", label: "بانتظار التسليم", Icon: Clock3 },
  { key: "back", label: "تم إرجاعها", Icon: CircleCheck },
];
export function Readers({
  orders,
  books,
  matches,
  actions,
  stamp,
  query,
}: any) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const byPhone = new Map<string, any>();
  const catalog = new Map(books.map((b: any) => [b.id, b]));
  for (const o of orders) {
    if (!byPhone.has(o.phone))
      byPhone.set(o.phone, {
        name: o.name,
        phone: o.phone,
        items: [],
        match: false,
      });
    const person = byPhone.get(o.phone);
    person.match ||= matches(o);
    for (const i of o.items)
      if (sections.some((s) => s.key === i.state)) person.items.push({ o, i });
  }
  const people = [...byPhone.values()]
    .filter((p) => p.match && p.items.length)
    .map((p) => ({
      ...p,
      groups: sections
        .map((s) => ({
          ...s,
          rows: p.items
            .filter(({ i }: any) => i.state === s.key)
            .sort((a: any, b: any) => b.i[s.key] - a.i[s.key]),
        }))
        .filter((g) => g.rows.length),
    }));
  people.sort(
    (a, b) =>
      Number(b.groups[0].key !== "back") - Number(a.groups[0].key !== "back") ||
      a.name.localeCompare(b.name, "ar"),
  );
  if (!people.length)
    return (
      <p>
        {query
          ? "ما حصلنا مستعير يطابق بحثك."
          : "تظهر أسماء المستعيرين هنا بعد الموافقة على الحجز أو تسجيل إعارة قائمة."}
      </p>
    );
  const selected = expanded === null ? people[0].phone : expanded;
  return (
    <div className="readers">
      {people.map(({ phone, name, groups }) => {
        const open = selected === phone;
        return (
          <section className="person" key={phone}>
            <button
              className="identity"
              aria-expanded={open}
              onClick={() => setExpanded(open ? "" : phone)}
            >
              <span className="monogram" aria-hidden>
                {Array.from(name as string)[0]}
              </span>
              <span className="readerName">
                <b>{name}</b>
                <span dir="ltr">
                  {phone.slice(0, 4)} {phone.slice(4)}
                </span>
              </span>
              <ChevronDown className="reveal" size={20} />
              <span className="pills">
                {groups.map(({ key, label, Icon, rows }: any) => (
                  <span className={"pill " + key} key={key}>
                    <Icon size={15} />
                    {label} <b>{rows.length}</b>
                  </span>
                ))}
              </span>
            </button>
            {open && (
              <div className="ledger">
                {groups.map(({ key, label, rows }: any) => (
                  <div key={key}>
                    {groups.length > 1 && <h4>{label}</h4>}
                    {rows.map(({ o, i }: any) => {
                      const book = catalog.get(i.id);
                      return (
                        <div className="entry" key={o.id + i.id}>
                          <div className="mini">
                            {book ? <Cover b={book} /> : <BookMarked />}
                          </div>
                          <div className="volume">
                            <b>{i.title}</b>
                            {key === "approved" ? (
                              <small>
                                حُجز في {stamp(i.approved || o.date)}
                              </small>
                            ) : (
                              <small>
                                استلم في {stamp(i.out, o.source === "manual")}
                              </small>
                            )}
                            {key === "back" && (
                              <small>أعاد في {stamp(i.back)}</small>
                            )}
                          </div>
                          {key !== "back" && (
                            <div className="operations">
                              {key === "approved" ? (
                                <>
                                  {actions(o, i, "out", "تأكيد التسليم")}
                                  {actions(o, i, "cancel", "إلغاء الحجز")}
                                </>
                              ) : (
                                actions(o, i, "back", "تأكيد الإرجاع")
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
