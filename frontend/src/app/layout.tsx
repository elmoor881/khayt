import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic, Cairo } from "next/font/google";
import { SessionProvider } from "@/components/session";
import { ServiceWorkerRegistrar } from "@/components/sw-register";
import { TrackingManager } from "@/components/tracking-manager";
import "./globals.css";

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-ibm-plex",
});

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "600", "700", "800"],
  variable: "--font-cairo",
});

export const metadata: Metadata = {
  title: {
    default: "KHAYT | خيط — كل مهارة تجد فرصتها",
    template: "%s | KHAYT خيط",
  },
  description:
    "سوق صناعة الملابس والخياطة في مصر — ربط المصانع والورش والعمال وأصحاب العلامات: وظائف، طلبيات إنتاج، تعاقدات مباشرة بلا عمولات.",
  keywords: ["خياطة", "ملابس", "مصانع", "ورش", "وظائف", "طلبيات إنتاج", "مصر", "KHAYT"],
  icons: {
    icon: [{ url: "/brand/mark.svg", type: "image/svg+xml" }],
    shortcut: ["/brand/mark.svg"],
    apple: [{ url: "/brand/mark-light.svg", type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0e2035",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl" className={`${ibmPlexArabic.variable} ${cairo.variable}`}>
      <body className="font-sans">
        <SessionProvider>{children}</SessionProvider>
        <ServiceWorkerRegistrar />
        <TrackingManager />
      </body>
    </html>
  );
}
