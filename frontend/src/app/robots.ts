// ====== robots.txt — فهرسة العامة فقط، وحماية الخاصة ======
import type { MetadataRoute } from "next";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "khayt-frontend.onrender.com";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const base = `${proto}://${host}`;
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/admin/", "/employer/", "/worker/", "/settings/", "/auth/"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
