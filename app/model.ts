export const samples = [
  ["موسم الهجرة إلى الشمال", "الطيب صالح", "روايات"],
  ["العادات الذرية", "جيمس كلير", "تطوير الذات"],
  ["مقدمة ابن خلدون", "ابن خلدون", "تاريخ"],
  ["الأمير الصغير", "أنطوان دو سانت إكزوبيري", "أدب"],
  ["فن اللامبالاة", "مارك مانسون", "تطوير الذات"],
  ["رجال في الشمس", "غسان كنفاني", "روايات"],
  ["حي بن يقظان", "ابن طفيل", "فلسفة"],
  ["مئة عام من العزلة", "غابرييل غارسيا ماركيز", "روايات"],
  ["حديث الصباح", "أدهم شرقاوي", "أدب"],
  ["الأيام", "طه حسين", "سيرة"],
  ["في قلبي أنثى عبرية", "خولة حمدي", "روايات"],
  ["رحلتي من الشك إلى الإيمان", "مصطفى محمود", "فكر"],
].map(([title, author, cat], i) => ({
  id: String(i + 1),
  title,
  author,
  cat,
  art: i,
  cover: "",
}));
export const states: any = {
  unavailable: "غير متاح",
  pending: "قيد المراجعة",
  approved: "محجوز",
  out: "مُعار",
  back: "تم الإرجاع",
  denied: "مرفوض",
  cancel: "ملغى",
};
export const MAX_COPIES = 999;
export function stock(s: any, book: any) {
  const copies =
    Number.isInteger(book.copies) &&
    book.copies >= 1 &&
    book.copies <= MAX_COPIES
      ? book.copies
      : 1;
  let reserved = 0,
    borrowed = 0;
  for (const order of s.orders) {
    for (const item of order.items) {
      if (item.id !== book.id) continue;
      if (item.state === "approved") reserved++;
      if (item.state === "out") borrowed++;
    }
  }
  return {
    copies,
    reserved,
    borrowed,
    available: Math.max(0, copies - reserved - borrowed),
  };
}
export function status(s: any, id: string) {
  const book = s.books.find((b: any) => b.id === id);
  if (!book) return "unavailable";
  const { available, reserved, borrowed } = stock(s, book);
  return available
    ? ""
    : reserved && borrowed
      ? "unavailable"
      : borrowed
        ? "out"
        : "approved";
}
export function change(s: any, x: any) {
  const o = s.orders.find((a: any) => a.id === x.id);
  if (!o) throw Error("الطلب غير موجود");
  const items = o.items.filter((i: any) => !x.item || x.item === i.id);
  const prev: any = {
    approved: "pending",
    denied: "pending",
    out: "approved",
    back: "out",
    cancel: "approved",
  };
  if (
    !Object.hasOwn(prev, x.to) ||
    !items.length ||
    items.some((i: any) => prev[x.to] !== i.state)
  )
    throw Error("تم تحديث الطلب مسبقًا");
  if (x.to === "approved" && items.some((i: any) => status(s, i.id)))
    throw Error("أحد الكتب لم يعد متاحًا");
  for (const i of items) {
    i.state = x.to;
    i[x.to] = Date.now();
  }
}

// Retain the original text field for older databases and JSON backups.
export const tagKey = (s: string) =>
  s.normalize("NFC").replace(/\s+/gu, " ").trim().toLowerCase();
export function categories(value: unknown): string[] {
  const unique = new Map<string, string>();
  for (const part of Array.isArray(value) ? value : [value]) {
    if (typeof part !== "string") continue;
    for (const raw of part.split(/[,،\r\n]+/u)) {
      const label = raw.trim().replace(/\s+/gu, " ");
      if (label && !unique.has(tagKey(label))) unique.set(tagKey(label), label);
    }
  }
  return [...unique.values()];
}
export function categoryText(value: unknown) {
  const labels = categories(value);
  if (labels.some((t) => Array.from(t).length > 100))
    throw Error("اختصر كل تصنيف إلى ١٠٠ حرف أو أقل");
  if (labels.length > 100) throw Error("يمكن حفظ ١٠٠ تصنيف كحد أقصى لكل كتاب");
  return labels.join("، ") || "أخرى";
}
export function matchesCategory(value: unknown, selected: string[]) {
  return (
    !selected.length ||
    categories(value).some((label) => selected.includes(tagKey(label)))
  );
}

export function authorText(value: unknown) {
  const names = categories(value);
  if (names.some((n) => Array.from(n).length > 100))
    throw Error("يجب ألا يتجاوز اسم كل مؤلف ١٠٠ حرف");
  if (names.length > 100) throw Error("يمكن حفظ ١٠٠ مؤلف كحد أقصى لكل كتاب");
  return names.join("، ");
}
