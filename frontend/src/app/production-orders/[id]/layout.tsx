import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "تفاصيل طلبية إنتاج",
  description: "تفاصيل طلبية إنتاج: المواصفات الفنية والكمية وموعد التسليم وعروض الورش المقدمة.",
};

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
