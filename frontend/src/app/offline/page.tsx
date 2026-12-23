import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "بلا اتصال",
  robots: { index: false },
};

export default function OfflinePage() {
  return (
    <div dir="rtl" className="min-h-screen grid place-items-center px-4" style={{ background: "linear-gradient(150deg, #f2f5f4 0%, #e9f1f0 100%)" }}>
      <div className="kh-card p-8 max-w-md text-center">
        <div className="mx-auto w-16 h-16 rounded-[20px] bg-white/70 border border-white/60 grid place-items-center text-3xl shadow-[0_6px_18px_rgba(14,32,53,0.10)]">
          🧵
        </div>
        <h1 className="mt-4 font-extrabold text-[#0e2035] text-lg">أنت بلا اتصال حالياً</h1>
        <p className="mt-2 text-sm text-slate-500 leading-relaxed">
          خيط يحتاج اتصالاً بالإنترنت لعرض الوظائف والملفات الحية. تفقد الشبكة ثم أعد المحاولة —
          الأصول المخزّنة تعمل بلا اتصال أثناء الانتظار.
        </p>
        <Link href="/" className="kh-btn kh-btn-teal mt-5 inline-block">
          إعادة المحاولة — الصفحة الرئيسية
        </Link>
      </div>
    </div>
  );
}
