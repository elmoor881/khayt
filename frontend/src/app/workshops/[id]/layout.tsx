import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ملف ورشة",
  description: "ملف ورشة تصنيع ملابس: الماكينات والطاقة الإنتاجية والتخصصات والأعمال السابقة والتقييم.",
};

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
