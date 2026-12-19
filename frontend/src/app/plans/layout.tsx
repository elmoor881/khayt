import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "باقات الاشتراك",
  description: "باقات خيط لأصحاب المنشآت: رسائل مُحاسبة ورصيد احتياطي وإعلانات وظائف — بلا عمولة على أي تعامل.",
};

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
