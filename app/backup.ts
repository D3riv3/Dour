export async function backupRequest(
  owner: string,
  action: string,
  file?: File,
  key?: string,
) {
  const r = await fetch("/backup/" + action, {
    method: file ? "POST" : "GET",
    cache: "no-store",
    body: file,
    headers: {
      ...(owner ? { Authorization: "Bearer " + owner } : {}),
      ...(file ? { "Content-Type": "application/json" } : {}),
      ...(key ? { "X-Dour-Preview": key } : {}),
    },
  });
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => null))?.error ||
        "تعذّر إكمال العملية. تحقّق من الاتصال وصلاحية الجلسة.",
    );
  return r;
}
