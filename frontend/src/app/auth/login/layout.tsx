import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "تسجيل الدخول",
  description: "ادخل إلى حسابك في خيط برقم هاتفك وكلمة المرور.",
};

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
