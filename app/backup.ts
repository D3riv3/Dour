export async function backup(owner = "") {
  try {
    const r = await fetch("/api?admin=1", {
      cache: "no-store",
      headers: owner ? { Authorization: "Bearer " + owner } : {},
    });
    if (!r.ok) throw Error();
    const { books, orders } = (await r.json()) as any;
    const covers: Record<string, string> = {};
    for (const b of books)
      if (b.cover) {
        const res = await fetch("/api?cover=" + b.cover);
        if (!res.ok) throw Error();
        const blob = await res.blob();
        covers[b.cover] = await new Promise<string>((resolve, reject) => {
          const f = new FileReader();
          f.onload = () => resolve(String(f.result).split(",")[1]);
          f.onerror = reject;
          f.readAsDataURL(blob);
        });
      }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ books, orders, covers })], {
        type: "application/json",
      }),
    );
    a.download = "dour-private-backup.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch {
    alert("تعذّر تنزيل النسخة الاحتياطية. حاول مرة أخرى.");
  }
}
