import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  // المعاينة تعمل عبر بوابة ترسل Host مختلفاً — نسمح بأي أصل تطوير
  allowedDevOrigins: ["*"],
  async rewrites() {
    return [];
  },
};

export default nextConfig;
