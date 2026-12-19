"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PublicShell, KhaytLogo } from "@/components/shells";
import { useSession } from "@/components/session";
import { api } from "@/lib/client";
import { PHONE_HINT, normalizeEgyptPhone } from "@/lib/phone";

const TYPES = [
  { value: "WORKER", title: "عامل / صنايعي", body: "ملف مهني، استقبال عروض العمل والتقديم على الوظائف والمراسلة مجاناً." },
  { value: "EMPLOYER", title: "مصنع / ورشة / علامة", body: "ملف منشأة، نشر وظائف وطلبيات، بحث العمال والورش والمراسلة وفق الباقة." },
  { value: "SERVICE_PROVIDER", title: "مقدم خدمات فنية", body: "باترون، قص، تطريز، تشطيب، صيانة، عينات — عرض خدماتك للمصانع والماركات." },
];

export default function RegisterPage() {
  const router = useRouter();
  const { refresh } = useSession();
  const [type, setType] = useState("WORKER");
  const [form, setForm] = useState({ full_name: "", phone: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    // تحقق فوري في المتصفح من صيغة الهاتف قبل أي طلب شبكة
    const normalized = normalizeEgyptPhone(form.phone);
    if (!normalized) {
      setErr("رقم الهاتف غير صالح — أدخل موبايل مصري مثل 01012345678 (الصيغ الدولية مثل +201012345678 مقبولة).");
      return;
    }
    setBusy(true);
    api.post("/auth/register", { ...form, phone: normalized, user_type: type })
      .then(async () => {
        await refresh();
        router.push(type === "WORKER" ? "/worker/profile" : "/employer/dashboard");
      })
      .catch((e: any) => { setErr(e.message); setBusy(false); });
  };

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <PublicShell>
      <div className="max-w-xl mx-auto px-4 py-12">
        <div className="kh-card p-6 md:p-7">
          <div className="mb-5"><KhaytLogo /></div>
          <h1 className="kh-section-title text-[1.3rem]">إنشاء حساب جديد</h1>
          <p className="text-[0.82rem] text-slate-500 mt-2 leading-relaxed">اختر نوع حسابك — يمكنك الانضمام لمنشآت متعددة لاحقاً بصلاحيات مختلفة.</p>

          <div className="grid gap-2 mt-5">
            {TYPES.map((t) => (
              <button key={t.value} type="button" onClick={() => setType(t.value)}
                aria-pressed={type === t.value}
                className={`text-right p-3.5 rounded-[14px] border transition-all duration-200 backdrop-blur-md ${
                  type === t.value
                    ? "border-[#14a39d]/60 bg-[#14a39d]/12 shadow-[0_4px_18px_rgba(20,163,157,0.18)]"
                    : "border-[#0e2035]/12 bg-white/45 hover:border-[#0e2035]/25 hover:bg-white/60"
                }`}>
                <div className="flex items-center gap-2">
                  <span className={`w-4 h-4 rounded-full border-2 grid place-items-center transition-colors ${
                    type === t.value ? "border-[#14a39d]" : "border-[#0e2035]/25"
                  }`}>
                    {type === t.value && <span className="w-2 h-2 rounded-full bg-[#14a39d]" />}
                  </span>
                  <div className="font-bold text-[0.88rem] text-[#0e2035]">{t.title}</div>
                </div>
                <div className="text-[0.75rem] text-slate-500 mt-1 leading-relaxed ps-6">{t.body}</div>
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="grid gap-3.5 mt-6">
            <div>
              <label className="kh-label" htmlFor="full_name">الاسم الكامل</label>
              <input id="full_name" className="kh-input" value={form.full_name} onChange={set("full_name")} required minLength={3} />
            </div>
            <div>
              <label className="kh-label" htmlFor="phone">رقم الهاتف</label>
              <input id="phone" className="kh-input" type="tel" dir="ltr" inputMode="numeric" pattern="[0-9+()\- ]{6,20}" placeholder="01012345678" value={form.phone} onChange={set("phone")} required autoComplete="tel" />
              <div className="text-xs text-slate-400 mt-1">{PHONE_HINT}</div>
            </div>
            <div>
              <label className="kh-label" htmlFor="password">كلمة المرور</label>
              <input id="password" className="kh-input" type="password" dir="ltr" value={form.password} onChange={set("password")} required minLength={8} />
              <div className="text-xs text-slate-400 mt-1">8 أحرف على الأقل. تُخزَّن مُشوَّشة بخوارزمية Argon2id — لا نراها أبداً.</div>
            </div>
            {err && <div className="text-sm text-[#dc4545] font-semibold" role="alert">{err}</div>}
            <button className="kh-btn kh-btn-primary w-full" disabled={busy}>{busy ? "جارٍ الإنشاء..." : "إنشاء الحساب"}</button>
          </form>

          <div className="text-[0.82rem] text-center mt-4 text-slate-500">
            لديك حساب؟ <Link href="/auth/login" className="text-[#0d7d78] font-bold">سجّل الدخول</Link>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
