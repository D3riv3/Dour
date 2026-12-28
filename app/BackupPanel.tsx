import { backupRequest } from "./backup";
import { useEffect, useRef, useState } from "react";
import { Download, Upload, Archive, RotateCcw } from "lucide-react";
export function BackupPanel({
  owner,
  refresh,
}: {
  owner: string;
  refresh: () => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<any>(null);
  const [prev, setPrev] = useState(false);
  const [busy, setBusy] = useState("");
  const [ok, setOk] = useState("");
  const [error, setError] = useState("");
  const request = (action: string, file?: File, key?: string) =>
    backupRequest(owner, action, file, key);
  useEffect(() => {
    request("status")
      .then((r) => r.json())
      .then((d) => setPrev(d.previous))
      .catch(() => {});
  }, [owner]);
  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setOk("");
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(
        e instanceof TypeError
          ? "انقطع الاتصال. حدّث الصفحة وتحقق من المكتبة قبل إعادة المحاولة."
          : (e as Error).message,
      );
    } finally {
      setBusy("");
    }
  }
  function download(previous = false) {
    return run("جارٍ تجهيز النسخة…", async () => {
      const response = await request(previous ? "previous" : "download");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await response.blob());
      a.download = previous
        ? "dour-previous-backup.json"
        : "dour-private-backup.json";
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    });
  }
  function preview(file: File) {
    setPending(null);
    return run("جارٍ فحص الملف…", async () => {
      if (!/\.json$/i.test(file.name) || !file.size)
        throw Error("اختر ملف JSON غير فارغ من دُور.");
      if (file.size > 50 * 1024 * 1024)
        throw Error("حجم الملف يتجاوز 50 ميجابايت.");
      const result = await (await request("preview", file)).json();
      setPending({ ...result, file });
    });
  }
  function restore() {
    return run("جارٍ استعادة المكتبة…", async () => {
      const { file, key } = pending;
      setPending(null);
      await request("restore", file, key);
      setPrev(true);
      await refresh();
      setOk("تمت استعادة المكتبة. يمكنك تنزيل النسخة السابقة من هنا.");
    });
  }
  return (
    <section className="backup-box" aria-label="النسخ الاحتياطية">
      <h3>
        <Archive size={21} /> النسخ الاحتياطية
      </h3>
      <p>
        احفظ كتبك وأغلفتها وسجل الإعارات في ملف خاص. يحتوي الملف على أسماء
        المستعيرين وأرقامهم.
      </p>
      <div className="backup-buttons">
        <button className="light" disabled={!!busy} onClick={() => download()}>
          <Download size={18} />
          تنزيل نسخة احتياطية خاصة
        </button>
        <button disabled={!!busy} onClick={() => input.current?.click()}>
          <Upload size={18} />
          رفع نسخة احتياطية
        </button>
      </div>
      <input
        ref={input}
        hidden
        type="file"
        accept=".json,application/json"
        aria-label="اختر نسخة دُور"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) preview(file);
        }}
      />
      <small>ملف JSON حتى 50 ميجابايت. ستراجع المحتوى قبل الاستعادة.</small>
      {prev && (
        <button
          className="light previous-file"
          disabled={!!busy}
          onClick={() => download(true)}
        >
          <RotateCcw size={16} />
          تنزيل النسخة السابقة
        </button>
      )}
      {pending && (
        <div className="backup-check">
          <h4>مراجعة النسخة قبل الاستعادة</h4>
          <bdi>{pending.file.name}</bdi>
          <table>
            <thead>
              <tr>
                <th>المحتوى</th>
                <th>الحالي</th>
                <th>بعد الاستعادة</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["books", "الكتب"],
                ["covers", "الأغلفة"],
                ["orders", "الطلبات والإعارات"],
              ].map(([k, title]) => (
                <tr key={k}>
                  <th>{title}</th>
                  <td>{pending.current[k]}</td>
                  <td>{pending.incoming[k]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            ستحل النسخة محل جميع الكتب والطلبات الحالية دون دمج. ستبقى إعدادات
            الدخول وتيليجرام كما هي. يُحفظ آخر إصدار فقط للرجوع إليه.
          </p>
          <div className="backup-buttons">
            <button className="light" onClick={() => setPending(null)}>
              إلغاء
            </button>
            <button disabled={!!busy} onClick={restore}>
              تأكيد استبدال المكتبة
            </button>
          </div>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {(ok || busy) && <p role="status">{busy || ok}</p>}
    </section>
  );
}
