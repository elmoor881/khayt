import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "خدمات فنية مستقلة",
  description: "باترون وقص وتطريز وتشطيب وصيانة ماكينات وتصنيع عينات — مقدّمة من مختصين مستقلين للمصانع والعلامات.",
};

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
