import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "إنشاء حساب جديد",
  description: "أنشئ ملفك في خيط بالهاتف: عامل باحث عن فرص أو منشأة تبحث عن كفاءات — التسجيل مجاني.",
};

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
