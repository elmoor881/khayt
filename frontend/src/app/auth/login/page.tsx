"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { PublicShell, KhaytLogo } from "@/components/shells";
import { useSession } from "@/components/session";
import { api } from "@/lib/client";
import { Toast } from "@/components/ui";

const DEMO_ACCOUNTS = [
  ["factory@khayt.demo", "صاحب مصنع"],
  ["worker@khayt.demo", "عامل"],
  ["workshop@khayt.demo", "ورشة"],
  ["admin@khayt.demo", "إدارة"],
];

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
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const go = (e?: React.FormEvent) => {
    e?.preventDefault();
    setErr("");
    setBusy(true);
    api.post("/auth/login", { email, password })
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
      <div className="max-w-md mx-auto px-4 py-14">
        <div className="kh-card p-6">
          <div className="mb-6"><KhaytLogo /></div>
          <h1 className="text-xl font-extrabold text-[#10243a]">تسجيل الدخول</h1>
          <p className="text-sm text-slate-500 mt-1">أدخل بياناتك للوصول إلى لوحتك ورسائلك.</p>
          <form onSubmit={go} className="mt-5 grid gap-4">
            <div>
              <label className="kh-label" htmlFor="email">البريد الإلكتروني</label>
              <input id="email" className="kh-input" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            </div>
            <div>
              <label className="kh-label" htmlFor="password">كلمة المرور</label>
              <input id="password" className="kh-input" type="password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
            </div>
            {err && <div className="text-sm text-[#dc4545] font-semibold" role="alert">{err}</div>}
            <button className="kh-btn kh-btn-primary w-full" disabled={busy}>{busy ? "جارٍ الدخول..." : "دخول"}</button>
          </form>
          <div className="text-sm text-center mt-4 text-slate-500">
            لا تملك حساباً؟ <Link href="/auth/register" className="text-[#0f7f7a] font-bold">أنشئ حسابك</Link>
          </div>
        </div>

        <div className="kh-card p-4 mt-4">
          <div className="text-xs font-bold text-slate-500 mb-2">دخول سريع بحسابات العرض (Demo!2026):</div>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map(([mail, label]) => (
              <button key={mail} onClick={() => { setEmail(mail); setPassword("Demo!2026"); }} className="text-xs p-2 rounded-lg border border-slate-200 hover:border-[#16a6a0] text-right">
                <div className="font-bold text-[#10243a]">{label}</div>
                <div className="text-slate-400 text-[10px]" dir="ltr">{mail}</div>
              </button>
            ))}
          </div>
        </div>
        {err && <Toast message={err} tone="red" />}
      </div>
    </PublicShell>
  );
}
