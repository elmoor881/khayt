import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "العمال والصنايعية",
  description: "ابحث عن عمال وخبراء خياطة وقص وباترون وتطريز بفلاتر دقيقة: المحافظة والتخصص والمهارات والخبرة والتقييم والتوثيق.",
};

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
