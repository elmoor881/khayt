// ====== خريطة الموقع — صفحات عامة + كيانات حية من نفس الأصل ======
// ديناميكي (يقرأ headers) ليعمل محلياً وعلى النطاق المنشور بلا إعداد.
// القوائم من نفس API (وضع المحرك المدمج أو الوكيل لخادم Rust كلاهما يعمل).
import type { MetadataRoute } from "next";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "khayt-frontend.onrender.com";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

async function getJson(path: string, base: string): Promise<any | null> {
  try {
    const res = await fetch(`${base}${path}`, { cache: "no-store" });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = await origin();
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    "", "/jobs", "/workers", "/workshops", "/production-orders", "/factories",
    "/services", "/plans", "/about", "/contact",
  ].map((p) => ({
    url: `${base}${p || "/"}`,
    lastModified: now,
    changeFrequency: p === "" ? "daily" : "weekly",
    priority: p === "" ? 1 : 0.8,
  }));

  const [jobs, workers, workshops, orders] = await Promise.all([
    getJson("/api/v1/jobs?limit=50", base),
    getJson("/api/v1/workers/search?limit=50", base),
    getJson("/api/v1/workshops/search?limit=50", base),
    getJson("/api/v1/production-orders?limit=50", base),
  ]);

  const entityRoutes: MetadataRoute.Sitemap = [
    ...(jobs?.jobs || []).map((j: any) => ({
      url: `${base}/jobs/${j.id}`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.9,
    })),
    ...(workers?.workers || []).map((w: any) => ({
      url: `${base}/workers/${w.user_id}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    ...(workshops?.workshops || []).map((w: any) => ({
      url: `${base}/workshops/${w.id}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    ...(orders?.orders || []).map((o: any) => ({
      url: `${base}/production-orders/${o.id}`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
  ];

  return [...staticRoutes, ...entityRoutes];
}
