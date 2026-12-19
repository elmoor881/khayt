// بيان PWA — سوق خيط تطبيقاً قابلاً للتثبيت على موبايل (السوق المصري موبايلي بامتياز)
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "خيط KHAYT — سوق صناعة الملابس في مصر",
    short_name: "خيط",
    description: "سوق صناعة الملابس والخياطة في مصر: عمال، ورش، مصانع، وظائف وطلبيات إنتاج — بهاتفك فقط.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    dir: "rtl",
    lang: "ar",
    background_color: "#f4f7f8",
    theme_color: "#0e2035",
    icons: [
      { src: "/brand/mark.png", sizes: "256x256", type: "image/png", purpose: "any" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
