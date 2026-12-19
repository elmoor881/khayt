import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ورش تصنيع الملابس",
  description: "دليل ورش الخياطة والتصنيع في مصر: الطاقة الإنتاجية والماكينات والتخصصات والتقييم — لترسيخ طلبيات الإنتاج.",
};

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
