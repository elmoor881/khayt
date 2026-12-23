// ── فحص صحة خفيف للطبقة الأمامية ──
// لمراقبة الإنتاج (Render/LB): سريع، بلا قاعدة بيانات ولا لمس للخلفية —
// يعيد وضع الطبقة فقط: وكيل عكسي إلى Rust أو الموجّع المدمج.
import pkg from "../../../../package.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const startedAt = Date.now();

export function GET() {
  return Response.json(
    {
      ok: true,
      service: "khayt-frontend",
      mode: process.env.KHAYT_BACKEND_URL ? "proxy" : "embedded",
      version: pkg.version,
      uptime_s: Math.round((Date.now() - startedAt) / 1000),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
