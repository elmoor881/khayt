"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { PublicShell, KhaytLogo } from "@/components/shells";
import { useSession } from "@/components/session";
import { api } from "@/lib/client";
import { normalizeEgyptPhone } from "@/lib/phone";
import { Toast } from "@/components/ui";

const DEMO_ACCOUNTS = [
  ["01000000001", "صاحب مصنع"],
  ["01000000002", "عامل"],
  ["01000000010", "ورشة"],
];

// أزرار الدخول السريع التجريبية تظهر فقط في وضع العرض (NEXT_PUBLIC_DEMO_MODE=1 وقت البناء)
const showDemo = process.env.NEXT_PUBLIC_DEMO_MODE === "1";

export default function LoginPage() {
  // useSearchParams يتطلب غلاف Suspense وقت البناء الثابت — وثائق Next الرسمية
  return (
    <Suspense fallback={<div className="max-w-md mx-auto px-4 py-14" aria-hidden />}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { refresh } = useSession();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const go = (e?: React.FormEvent) => {
    e?.preventDefault();
    setErr("");
    // تحقق فوري في المتصفح من صيغة الهاتف قبل أي طلب شبكة
    const normalized = normalizeEgyptPhone(phone);
    if (!normalized) {
      setErr("رقم الهاتف غير صالح — أدخل موبايل مصري مثل 01012345678 (الصيغ الدولية مثل +201012345678 مقبولة).");
      return;
    }
    setBusy(true);
    api.post("/auth/login", { phone: normalized, password })
      .then(async (d: any) => {
        const next = params.get("next");
        const type = d.user.user_type;
        const fallback = type === "ADMIN" ? "/admin/dashboard" : type === "WORKER" ? "/worker/dashboard" : "/employer/dashboard";
        // حدّث سياق الجلسة أولاً — وإلا أعادك حارس الواجهة لصفحة الدخول بحالة قديمة
        await refresh();
        router.push(next && next !== "/" ? next : fallback);
      })
      .catch((e: any) => { setErr(e.message); setBusy(false); });
  };

  return (
    <PublicShell>
      <div className="max-w-[26rem] mx-auto px-4 py-12 md:py-16">
        <div className="kh-card p-6 md:p-7 shadow-[var(--shadow-lg)]">
          <div className="mb-6 flex items-center justify-between">
            <KhaytLogo />
            <span className="kh-badge bg-[#14a39d]/12 text-[#0d7d78] border border-[#14a39d]/25">تسجيل آمن</span>
          </div>
          <h1 className="text-[1.25rem] font-extrabold text-[#0e2035]">تسجيل الدخول</h1>
          <p className="text-[0.82rem] text-slate-500 mt-1">أدخل بياناتك للوصول إلى لوحتك ورسائلك.</p>
          <form onSubmit={go} className="mt-5 grid gap-4">
            <div>
              <label className="kh-label" htmlFor="phone">رقم الهاتف</label>
              <input id="phone" className="kh-input" type="tel" dir="ltr" inputMode="numeric" pattern="[0-9+()\- ]{6,20}" placeholder="01012345678" value={phone} onChange={(e) => setPhone(e.target.value)} required autoComplete="tel" />
              <div className="text-xs text-slate-400 mt-1">موبايل مصري — 11 رقماً يبدأ بـ 01.</div>
            </div>
            <div>
              <label className="kh-label" htmlFor="password">كلمة المرور</label>
              <input id="password" className="kh-input" type="password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
            </div>
            {err && <div className="text-sm text-[#dc4545] font-semibold" role="alert">{err}</div>}
            <button className="kh-btn kh-btn-primary w-full" disabled={busy}>{busy ? "جارٍ الدخول..." : "دخول"}</button>
          </form>
          <div className="text-[0.82rem] text-center mt-4 text-slate-500">
            لا تملك حساباً؟ <Link href="/auth/register" className="text-[#0d7d78] font-bold">أنشئ حسابك</Link>
          </div>
          <div className="text-[0.75rem] text-center mt-2 text-slate-400">
            <Link href="/auth/forgot-password" className="text-slate-500 hover:text-[#0d7d78] underline decoration-dotted underline-offset-4">نسيت كلمة المرور؟</Link>
          </div>
        </div>

        {showDemo && (
        <div className="kh-card p-4 mt-4">
          <div className="text-[0.7rem] font-bold text-slate-500 mb-2.5 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#14a39d]" aria-hidden />
            دخول سريع بحسابات العرض (Demo!2026):
          </div>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map(([tel, label]) => (
              <button key={tel} onClick={() => { setPhone(tel); setPassword("Demo!2026"); }} className="text-[0.72rem] p-2.5 rounded-[11px] bg-white/60 border border-white/60 hover:border-[#14a39d]/60 hover:bg-white/85 hover:-translate-y-0.5 transition-all text-right shadow-[var(--shadow-sm)]">
                <div className="font-bold text-[#0e2035]">{label}</div>
                <div className="text-slate-400 text-[0.62rem] font-mono" dir="ltr">{tel}</div>
              </button>
            ))}
          </div>
        </div>
        )}
        {err && <Toast message={err} tone="red" />}
      </div>
    </PublicShell>
  );
}
