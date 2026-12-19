import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ملف عامل",
  description: "ملف عامل محترف في صناعة الملابس: المهارات والخبرة والتقييم وأعماله السابقة.",
};

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
