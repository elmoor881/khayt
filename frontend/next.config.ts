import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  // إنتاج: إزالة ترويسة X-Powered-By والاحتفاظ بضغط الخادم الافتراضي
  poweredByHeader: false,
  compress: true,
  // المعاينة تعمل عبر بوابة ترسل Host مختلفاً — نسمح بأي أصل تطوير
  allowedDevOrigins: ["*"],
  async rewrites() {
    return [];
  },
};

export default nextConfig;
