import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "وظائف صناعة الملابس والخياطة في مصر",
  description: "تصفح وظائف الخياطة والملابس من المصانع والورش والعلامات: دوام كامل وجزئي ويومية وبالقطعة — في كل محافظات مصر، بلا وسيط وبلا عمولة على الأجر.",
};

export default function RouteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
