import { handleBackup, limit } from "./backup.mjs";
import { createServer } from "node:http";
import { randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { GET, POST } from "./api.ts";
const {
  ADMIN_PASSWORD: password,
  PUBLIC_URL = "http://localhost:3000",
  PORT = 3000,
  HOST = "127.0.0.1",
} = process.env;
const base = new URL(PUBLIC_URL),
  origin = base.origin,
  secure = base.protocol === "https:";
if (
  !password ||
  password.length < 16 ||
  (!secure && !["localhost", "127.0.0.1"].includes(base.hostname))
)
  throw Error(
    "Set ADMIN_PASSWORD (16+ characters) and PUBLIC_URL (HTTPS for deployment)",
  );
const sessions = new Map(),
  limits = new Map(),
  digest = (s) => createHash("sha256").update(s).digest();
setInterval(() => {
  for (const [k, v] of sessions) if (v < Date.now()) sessions.delete(k);
  for (const [k, v] of limits) if (v.until < Date.now()) limits.delete(k);
}, 60000).unref();
function allowed(key, max) {
  let slot = limits.get(key);
  if (!slot || slot.until < Date.now())
    limits.set(key, (slot = { until: Date.now() + 600000, n: 0 }));
  return ++slot.n <= max;
}
function login(msg = "") {
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>دور | دخول الإدارة</title><link rel="stylesheet" href="/main.css"><main class="wrap"><section class="dialog login"><h1>دور</h1><p>دخول إدارة المكتبة</p><form method="post" action="/login"><label>كلمة المرور<input name="password" type="password" autocomplete="current-password" required></label><button>دخول</button><a href="/">العودة إلى المكتبة</a></form><p role="alert">${msg}</p></section></main><footer class="dour-footer">صُنع بِحُب من عُمان 💚</footer>
  </html>`;
}
const mime = {
  js: "text/javascript",
  css: "text/css",
  woff2: "font/woff2",
  woff: "font/woff",
  webp: "image/webp",
  html: "text/html",
};
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "private,no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
  const send = (code, body = "", type = "text/plain") => {
    res.writeHead(code, { "Content-Type": type });
    res.end(body);
  };
  try {
    const url = new URL(req.url, origin),
      path = url.pathname;
    if (url.origin !== origin) return send(400);
    const token =
      req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1] ||
      req.headers.cookie?.match(/(?:^|;\s*)dour=([a-f0-9]{64})/)?.[1];
    const auth = (sessions.get(token) || 0) > Date.now();
    const backupAction =
      /^\/backup\/(preview|restore|status|download|previous)$/.exec(path)?.[1];
    if (backupAction) {
      const message = (code, error) =>
        send(code, JSON.stringify({ error }), "application/json");
      if (!auth) return message(401, "سجّل دخول الإدارة مجددًا.");
      const writing = backupAction === "preview" || backupAction === "restore";
      if (req.method !== (writing ? "POST" : "GET")) return send(405);
      if ((sessions.get(token) || 0) <= Date.now()) return send(401);
      let bytes;
      if (writing) {
        if (
          req.headers.origin !== origin ||
          req.headers["content-type"]?.split(";")[0] !== "application/json"
        )
          return send(403);
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > limit)
            return message(413, "حجم النسخة يتجاوز 50 ميجابايت.");
          chunks.push(chunk);
        }
        if ((sessions.get(token) || 0) <= Date.now()) return send(401);
        bytes = Buffer.concat(chunks);
      }
      if (["previous", "download"].includes(backupAction))
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="dour-private-backup.json"',
        );
      return send(
        ...handleBackup(backupAction, bytes, req.headers["x-dour-preview"]),
      );
    }
    const ip =
      process.env.TRUST_PROXY === "1"
        ? req.headers["x-real-ip"] || req.socket.remoteAddress
        : req.socket.remoteAddress;
    if (req.method === "GET" && path !== "/api") {
      if (path === "/mini" || path === "/mini/") {
        res.setHeader(
          "Content-Security-Policy",
          "default-src 'self'; script-src 'self' https://telegram.org; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors https://web.telegram.org https://*.telegram.org; base-uri 'none'; form-action 'self'",
        );
        return send(
          200,
          readFileSync("dist/index.html", "utf8").replace(
            "<head>",
            '<head><script src="https://telegram.org/js/telegram-web-app.js?65"></script>',
          ),
          "text/html; charset=utf-8",
        );
      }
      if (path === "/health") return send(200, "OK");
      if ((path === "/admin" || path === "/admin/") && !auth)
        return send(200, login(), "text/html; charset=utf-8");
      const file = ["/", "/admin", "/admin/"].includes(path)
        ? "index.html"
        : path.slice(1);
      if (
        !/^[\w-]+\.(js|css|woff2?|html|webp)$/.test(file) ||
        !existsSync("dist/" + file)
      )
        return send(404);
      return send(
        200,
        readFileSync("dist/" + file),
        mime[file.split(".").pop()],
      );
    }
    if (!["POST", "GET"].includes(req.method)) return send(405);
    let body;
    if (req.method === "POST") {
      const hook = path === "/api" && url.searchParams.has("telegram");
      if (!hook && req.headers.origin !== origin) return send(403);
      if (
        (path === "/login" || path === "/mini-login") &&
        !allowed("login" + ip, 10)
      )
        return send(
          429,
          login("محاولات كثيرة، حاول بعد عشر دقائق"),
          "text/html; charset=utf-8",
        );
      if (!hook && !auth && path === "/api" && !allowed("request" + ip, 40))
        return send(
          429,
          JSON.stringify({ error: "محاولات كثيرة، حاول بعد عشر دقائق" }),
          "application/json",
        );
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 1600000) return send(413);
        chunks.push(chunk);
      }
      body = Buffer.concat(chunks);
      if (path === "/mini-login") {
        if (
          !timingSafeEqual(
            digest(password),
            digest(new URLSearchParams(body.toString()).get("password") || ""),
          )
        )
          return send(401);
        const id = randomBytes(32).toString("hex");
        sessions.set(id, Date.now() + 1800000);
        return send(200, JSON.stringify({ id }), "application/json");
      }
      if (path === "/mini-exit") {
        sessions.delete(token);
        return send(204);
      }
      if (path === "/login" || path === "/logout") {
        const entering = path === "/login";
        if (
          entering &&
          !timingSafeEqual(
            digest(password),
            digest(new URLSearchParams(body.toString()).get("password") || ""),
          )
        )
          return send(
            401,
            login("كلمة المرور غير صحيحة"),
            "text/html; charset=utf-8",
          );
        sessions.delete(token);
        const id = entering ? randomBytes(32).toString("hex") : "";
        if (entering) sessions.set(id, Date.now() + 43200000);
        res.setHeader(
          "Set-Cookie",
          "dour=" +
            id +
            "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
            (entering ? 43200 : 0) +
            (secure ? "; Secure" : ""),
        );
        res.setHeader("Location", entering ? "/admin" : "/");
        return send(303);
      }
    }
    if (path !== "/api") return send(404);
    const result = await (req.method === "GET" ? GET : POST)(
      new Request(url, { method: req.method, headers: req.headers, body }),
      auth,
    );
    send(
      result.status,
      Buffer.from(await result.arrayBuffer()),
      result.headers.get("content-type"),
    );
  } catch {
    send(
      400,
      JSON.stringify({ error: "تعذّر معالجة الطلب" }),
      "application/json",
    );
  }
}).listen(Number(PORT), HOST, () => console.log("Dour ready at " + origin));
