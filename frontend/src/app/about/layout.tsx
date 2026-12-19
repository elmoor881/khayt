import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "عن خيط",
  description: "خيط (KHAYT) سوق رقمي متخصص لصناعة الملابس في مصر: من نحن، رؤيتنا، ولماذا نبيع أدوات الاشتراك فقط بلا عمولات.",
};

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
