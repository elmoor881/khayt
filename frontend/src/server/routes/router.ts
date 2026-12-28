// ====== موجّه REST v1 — مطابق للقسم الرابع عشر ======
import { ApiError, Ctx, Method, errorResponse } from "@/server/core/http";
import { assertCsrf } from "@/server/core/auth";
import { ensureSeed } from "@/server/db/seed";
import { authRoutes } from "./auth";
import { catalogRoutes } from "./catalog";
import { workersRoutes } from "./workers";
import { organizationsRoutes } from "./organizations";
import { workshopsRoutes } from "./workshops";
import { jobsRoutes } from "./jobs";
import { productionRoutes } from "./production";
import { messagingRoutes } from "./messaging";
import { subscriptionsRoutes } from "./subscriptions";
import { notificationsRoutes } from "./notifications";
import { reviewsRoutes } from "./reviews";
import { adminRoutes } from "./admin";
import { uploadsRoutes } from "./uploads";

export type Handler = (ctx: Ctx) => Promise<Response> | Response;

export interface RouteDef {
  method: Method;
  pattern: string; // مثل: /jobs/:id/applications
  handler: Handler;
}

const ROUTES: RouteDef[] = [
  ...authRoutes,
  ...catalogRoutes,
  ...workersRoutes,
  ...organizationsRoutes,
  ...workshopsRoutes,
  ...jobsRoutes,
  ...productionRoutes,
  ...messagingRoutes,
  ...subscriptionsRoutes,
  ...notificationsRoutes,
  ...reviewsRoutes,
  ...adminRoutes,
  ...uploadsRoutes,
];

// فك الترميز الآمن — قيمة غير صالحة لا تُسقط الطلب (كوكي/معامل مشوه يُعاد كما هو)
function safeDecode(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

function matchPattern(pattern: string, segments: string[]): Record<string, string> | null {
  const pSegs = pattern.split("/").filter(Boolean);
  if (pSegs.length !== segments.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < pSegs.length; i++) {
    const p = pSegs[i];
    if (p.startsWith(":")) {
      params[p.slice(1)] = safeDecode(segments[i]);
    } else if (p !== segments[i]) {
      return null;
    }
  }
  return params;
}

let seeded = false;

export async function dispatch(req: Request): Promise<Response> {
  const url = new URL(req.url);
  if (!url.pathname.startsWith("/api/v1/")) {
    return errorResponse(new ApiError(404, "NOT_FOUND", "المسار غير موجود."));
  }
  const segments = url.pathname.slice("/api/v1/".length).split("/").filter(Boolean);

  // بيانات العرض تُهيّأ مرة واحدة عند أول طلب
  if (!seeded) {
    const { getDb } = await import("@/server/core/db");
    getDb();
    await ensureSeed();
    seeded = true;
  }

  const method = req.method as Method;
  const cookies: Record<string, string> = {};
  const rawCookie = req.headers.get("cookie") || "";
  for (const pair of rawCookie.split(";")) {
    const idx = pair.indexOf("=");
    if (idx > 0) cookies[pair.slice(0, idx).trim()] = safeDecode(pair.slice(idx + 1).trim());
  }

  let body: any = null;
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const ct = req.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      try {
        body = await req.json();
      } catch {
        body = null;
      }
    }
  }

  for (const route of ROUTES) {
    if (route.method !== method) continue;
    const params = matchPattern(route.pattern, segments);
    if (!params) continue;
    const cookieJar: string[] = [];
    const ctx: Ctx = {
      method,
      path: url.pathname,
      params,
      query: url.searchParams,
      body,
      cookies,
      cookieJar,
      setCookie: (c: string) => cookieJar.push(c),
      request: req,
    };
    try {
      assertCsrf(ctx);
      const res = await route.handler(ctx);
      if (cookieJar.length) {
        const headers = new Headers(res.headers);
        for (const c of cookieJar) headers.append("set-cookie", c);
        return new Response(res.body, { status: res.status, headers });
      }
      return res;
    } catch (e) {
      const errRes = errorResponse(e);
      if (cookieJar.length) {
        const headers = new Headers(errRes.headers);
        for (const c of cookieJar) headers.append("set-cookie", c);
        return new Response(errRes.body, { status: errRes.status, headers });
      }
      return errRes;
    }
  }

  return errorResponse(new ApiError(404, "NOT_FOUND", `المسار ${method} ${url.pathname} غير معرّف في واجهة v1.`));
}
