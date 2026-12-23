import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  // إنتاج: إزالة ترويسة X-Powered-By والاحتفاظ بضغط الخادم الافتراضي
  poweredByHeader: false,
  compress: true,
  // المعاينة تعمل عبر بوابة ترسل Host مختلفاً — نسمح بأي أصل تطوير
  allowedDevOrigins: ["*"],
  // ترويسات أمن إنتاجية على كل المسارات — مجموعة آمنة لا تكسر Next
  // (CSP محكمة متأخرة عمداً: تحتاج سياسة nonce مع اختبار كل مسار)
  async headers() {
    return [{
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
      ],
    }];
  },
  async rewrites() {
    return [];
  },
};

export default nextConfig;
