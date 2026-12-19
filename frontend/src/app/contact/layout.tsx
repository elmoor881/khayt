import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "تواصل معنا",
  description: "تواصل مع فريق خيط: استفسارات عامة ودعم فني وشكاوى — عبر الهاتف أو النماذج.",
};

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
