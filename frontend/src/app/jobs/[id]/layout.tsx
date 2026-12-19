import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "تفاصيل الوظيفة",
  description: "تفاصيل وظيفة في صناعة الملابس: المتطلبات والأجر ونوع الدوام وطريقة التقديم — على منصة خيط.",
};

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
