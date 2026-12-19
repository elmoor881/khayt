import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "طلبيات إنتاج الملابس",
  description: "طلبيات إنتاج من مصانع وعلامات تبحث عن ورش منفذة: الكمية والمواصفات وموعد التسليم — قدّم عرضك بالسعر والمدة.",
};

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
