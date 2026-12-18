"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PublicShell, KhaytLogo } from "@/components/shells";
import { useSession } from "@/components/session";
import { api } from "@/lib/client";

const TYPES = [
  { value: "WORKER", title: "عامل / صنايعي", body: "ملف مهني، استقبال عروض العمل والتقديم على الوظائف والمراسلة مجاناً." },
  { value: "EMPLOYER", title: "مصنع / ورشة / علامة", body: "ملف منشأة، نشر وظائف وطلبيات، بحث العمال والورش والمراسلة وفق الباقة." },
  { value: "SERVICE_PROVIDER", title: "مقدم خدمات فنية", body: "باترون، قص، تطريز، تشطيب، صيانة، عينات — عرض خدماتك للمصانع والماركات." },
];

export default function RegisterPage() {
  const router = useRouter();
  const { refresh } = useSession();
  const [type, setType] = useState("WORKER");
  const [form, setForm] = useState({ full_name: "", email: "", phone: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    api.post("/auth/register", { ...form, user_type: type })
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
        <div className="kh-card p-6">
          <div className="mb-6"><KhaytLogo /></div>
          <h1 className="text-xl font-extrabold text-[#10243a]">إنشاء حساب جديد</h1>
          <p className="text-sm text-slate-500 mt-1">اختر نوع حسابك — يمكنك الانضمام لمنشآت متعددة لاحقاً بصلاحيات مختلفة.</p>

          <div className="grid gap-2 mt-5">
            {TYPES.map((t) => (
              <button key={t.value} type="button" onClick={() => setType(t.value)}
                className={`text-right p-3 rounded-xl border-2 transition ${type === t.value ? "border-[#16a6a0] bg-[#f0fbfa]" : "border-slate-200 hover:border-slate-300"}`}>
                <div className="font-bold text-sm text-[#10243a]">{t.title}</div>
                <div className="text-xs text-slate-500 mt-0.5 leading-relaxed">{t.body}</div>
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="grid gap-4 mt-6">
            <div>
              <label className="kh-label" htmlFor="full_name">الاسم الكامل</label>
              <input id="full_name" className="kh-input" value={form.full_name} onChange={set("full_name")} required minLength={3} />
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="kh-label" htmlFor="email">البريد الإلكتروني</label>
                <input id="email" className="kh-input" type="email" dir="ltr" value={form.email} onChange={set("email")} required />
              </div>
              <div>
                <label className="kh-label" htmlFor="phone">رقم الهاتف (اختياري)</label>
                <input id="phone" className="kh-input" type="tel" dir="ltr" value={form.phone} onChange={set("phone")} />
              </div>
            </div>
            <div>
              <label className="kh-label" htmlFor="password">كلمة المرور</label>
              <input id="password" className="kh-input" type="password" dir="ltr" value={form.password} onChange={set("password")} required minLength={8} />
              <div className="text-xs text-slate-400 mt-1">8 أحرف على الأقل. تُخزَّن مُشوَّشة بخوارزمية Argon2id — لا نراها أبداً.</div>
            </div>
            {err && <div className="text-sm text-[#dc4545] font-semibold" role="alert">{err}</div>}
            <button className="kh-btn kh-btn-primary w-full" disabled={busy}>{busy ? "جارٍ الإنشاء..." : "إنشاء الحساب"}</button>
          </form>

          <div className="text-sm text-center mt-4 text-slate-500">
            لديك حساب؟ <Link href="/auth/login" className="text-[#0f7f7a] font-bold">سجّل الدخول</Link>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
