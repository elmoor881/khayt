// نقطة وصول API v1 — بوابة موحدة:
// - الإنتاج: وكيل عكسي شفاف إلى خادم Rust (KHAYT_BACKEND_URL) — نفس الأصل من جهة المتصفح، فتعمل الكوكيز بلا CORS.
// - المعاينة/التطوير: الموجّع المدمج (SQLite) بنفس عقد REST v1.
import { dispatch } from "@/server/routes/router";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function backendBase(): string | null {
  const v = process.env.KHAYT_BACKEND_URL;
  return v ? v.trim().replace(/\/+$/, "") : null;
}

// وكيل عكسي: يحفظ الترويسات والكوكيز كما هي (Set-Cookie متعددة) ومتن الحقل والاستعلامات.
async function proxyToBackend(req: Request, base: string): Promise<Response> {
  const url = new URL(req.url);
  const target = `${base}${url.pathname}${url.search}`;
  const headers = new Headers();
  req.headers.forEach((value, key) => {
    if (["host", "connection", "content-length", "accept-encoding"].includes(key)) return;
    headers.set(key, value);
  });
  const body = ["GET", "HEAD"].includes(req.method) ? undefined : await req.arrayBuffer();
  const res = await fetch(target, { method: req.method, headers, body, redirect: "manual" });
  const out = new Headers();
  res.headers.forEach((value, key) => {
    if (["content-encoding", "content-length", "transfer-encoding", "connection", "set-cookie"].includes(key)) return;
    out.set(key, value);
  });
  for (const c of res.headers.getSetCookie()) out.append("set-cookie", c);
  return new Response(res.status === 204 ? null : res.body, { status: res.status, statusText: res.statusText, headers: out });
}

async function handler(req: Request): Promise<Response> {
  const base = backendBase();
  if (base) {
    try {
      return await proxyToBackend(req, base);
    } catch {
      return new Response(
        JSON.stringify({ error: { code: "BAD_GATEWAY", message: "تعذر الوصول إلى خادم KHAYT الخلفي — أعد المحاولة بعد قليل." } }),
        { status: 502, headers: { "content-type": "application/json" } }
      );
    }
  }
  return dispatch(req);
}

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
