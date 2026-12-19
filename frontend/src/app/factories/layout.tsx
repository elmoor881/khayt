import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "المصانع والعلامات",
  description: "ملفات مصانع وعلامات الملابس على منصة خيط — الموثّق منها راجعت مستنداتها الإدارة. تواصل مباشر لطلب تعاون أو طلبيات إنتاج.",
};

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
