"use client";
// نسيت كلمة المرور؟ — بلا بريد إلكتروني إطلاقاً: الاستعادة عبر الإدارة (تسليم هاتفي لكلمة مؤقتة)
import Link from "next/link";
import { PublicShell, KhaytLogo } from "@/components/shells";

export default function ForgotPasswordPage() {
  return (
    <PublicShell>
      <div className="max-w-[30rem] mx-auto px-4 py-12 md:py-16">
        <div className="kh-card p-6 md:p-7 shadow-[var(--shadow-lg)]">
          <div className="mb-6 flex items-center justify-between">
            <KhaytLogo />
            <span className="kh-badge bg-[#14a39d]/12 text-[#0d7d78] border border-[#14a39d]/25">الأمان</span>
          </div>
          <h1 className="text-[1.25rem] font-extrabold text-[#0e2035]">نسيت كلمة المرور؟</h1>
          <p className="text-[0.85rem] text-slate-600 mt-3 leading-relaxed">
            هويتك على خيط هي <strong>رقم هاتفك</strong> — ولأن المنصة بلا بريد إلكتروني، تتم الاستعادة عبر الإدارة مباشرة:
          </p>
          <ol className="mt-4 grid gap-2.5 text-[0.82rem] text-slate-600">
            <li className="flex gap-2.5 items-start">
              <span className="min-w-6 h-6 rounded-full bg-[#14a39d]/15 text-[#0d7d78] font-extrabold text-xs grid place-items-center mt-0.5">1</span>
              <span>تواصل مع إدارة خيط من <Link href="/contact" className="text-[#0d7d78] font-bold underline decoration-dotted underline-offset-4">صفحة التواصل</Link> وأثبت ملكية رقم هاتفك بالاسم المسجّل به.</span>
            </li>
            <li className="flex gap-2.5 items-start">
              <span className="min-w-6 h-6 rounded-full bg-[#14a39d]/15 text-[#0d7d78] font-extrabold text-xs grid place-items-center mt-0.5">2</span>
              <span>تولّد الإدارة كلمة مرور مؤقتة وتسلّمها لك عبر هاتفك — تُعرض للمشرف مرة واحدة فقط.</span>
            </li>
            <li className="flex gap-2.5 items-start">
              <span className="min-w-6 h-6 rounded-full bg-[#14a39d]/15 text-[#0d7d78] font-extrabold text-xs grid place-items-center mt-0.5">3</span>
              <span>ادخل بها فوراً ثم غيّرها من <span className="font-bold text-[#0e2035]">الأمان</span> في لوحتك (أيقونة الدرع أعلى الصفحة).</span>
            </li>
          </ol>
          <div className="mt-5 p-3 rounded-xl bg-[#14a39d]/8 border border-[#14a39d]/25 text-[0.75rem] text-slate-600 leading-relaxed">
            <strong className="text-[#0e2035]">حماية تلقائية:</strong> المحاولات الفاشلة المتكررة على رقمك تُقفل مؤقتاً — لا أحد يستطيع تخمين كلمة مرورك بتجربة أرقام متتالية.
          </div>
          <div className="text-[0.82rem] text-center mt-5 text-slate-500">
            تذكرت كلمة المرور؟ <Link href="/auth/login" className="text-[#0d7d78] font-bold">سجّل الدخول</Link>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
