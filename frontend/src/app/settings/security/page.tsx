"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/shells";
import { useSession } from "@/components/session";
import { api } from "@/lib/client";
import { Badge } from "@/components/ui";

// صفحة الأمان: تغيير كلمة المرور (الهاتف هو الهوية — لا يوجد بريد للاستعادة الذاتية)
export default function SecuritySettingsPage() {
  const router = useRouter();
  const { user, loading } = useSession();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  const shellRole = (t?: string): "worker" | "employer" | "admin" =>
    t === "WORKER" ? "worker" : t === "ADMIN" ? "admin" : "employer";

  const strength = (pw: string): { label: string; tone: "red" | "amber" | "green"; w: string } => {
    let score = 0;
    if (pw.length >= 8) score++;
    if (pw.length >= 12) score++;
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
    if (/\d/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;
    if (score <= 2) return { label: "ضعيفة", tone: "red", w: "33%" };
    if (score <= 3) return { label: "متوسطة", tone: "amber", w: "66%" };
    return { label: "قوية", tone: "green", w: "100%" };
  };
  const s = strength(next);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setDone("");
    if (next !== confirm) { setErr("كلمة المرور الجديدة وتأكيدها غير متطابقين."); return; }
    setBusy(true);
    try {
      await api.post("/auth/change-password", { current_password: current, new_password: next });
      setDone("تم تغيير كلمة المرور بنجاح — جلساتك على الأجهزة الأخرى أُغلقت.");
      setCurrent(""); setNext(""); setConfirm("");
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return null;
  if (!user) {
    if (typeof window !== "undefined") router.replace("/auth/login?next=/settings/security");
    return null;
  }

  return (
    <AppShell role={shellRole(user.user_type)}>
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h1 className="kh-section-title">الأمان وكلمة المرور</h1>
            <p className="text-[0.82rem] text-slate-500 mt-1">
              هويتك على المنصة هي رقم هاتفك <span dir="ltr" className="font-bold text-[#0e2035]">{user.phone}</span> — استخدمه لتسجيل الدخول.
            </p>
          </div>
          <Badge tone="teal">Argon2id</Badge>
        </div>

        <div className="kh-card p-5 md:p-6 mt-4">
          <h2 className="font-extrabold text-[#0e2035] text-[0.95rem] mb-1">تغيير كلمة المرور</h2>
          <p className="text-[0.78rem] text-slate-500 mb-4 leading-relaxed">
            بعد التغيير ستُغلق جلساتك على الأجهزة الأخرى وتبقى هذه الجلسة فقط. نسيت كلمة المرور؟ تواصل مع الإدارة لتوليد كلمة مؤقتة تُسلَّم عبر هاتفك.
          </p>
          <form onSubmit={submit} className="grid gap-4">
            <div>
              <label className="kh-label" htmlFor="current">كلمة المرور الحالية</label>
              <input id="current" className="kh-input" type="password" dir="ltr" value={current}
                onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" />
            </div>
            <div>
              <label className="kh-label" htmlFor="next">كلمة المرور الجديدة</label>
              <input id="next" className="kh-input" type="password" dir="ltr" value={next} minLength={8}
                onChange={(e) => setNext(e.target.value)} required autoComplete="new-password" />
              {next && (
                <div className="flex items-center gap-2 mt-2">
                  <div className="h-1.5 flex-1 rounded-full bg-[#0e2035]/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${s.tone === "red" ? "bg-[#dc4545]" : s.tone === "amber" ? "bg-[#d98e04]" : "bg-[#14a39d]"}`}
                      style={{ width: s.w }}
                    />
                  </div>
                  <span className="text-[0.7rem] font-bold text-slate-500">{s.label}</span>
                </div>
              )}
              <div className="text-xs text-slate-400 mt-1">8 أحرف على الأقل — اجمع بين أحرف كبيرة وصغيرة وأرقام لكلمة أقوى.</div>
            </div>
            <div>
              <label className="kh-label" htmlFor="confirm">تأكيد كلمة المرور الجديدة</label>
              <input id="confirm" className="kh-input" type="password" dir="ltr" value={confirm}
                onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" />
            </div>
            {err && <div className="text-sm text-[#dc4545] font-semibold" role="alert">{err}</div>}
            {done && <div className="text-sm text-[#0d7d78] font-semibold bg-[#14a39d]/10 rounded-xl p-3" role="status">{done}</div>}
            <button className="kh-btn kh-btn-primary" disabled={busy || !current || !next || !confirm}>
              {busy ? "جارٍ التغيير..." : "تغيير كلمة المرور"}
            </button>
          </form>
        </div>

        <div className="kh-card p-4 mt-4 text-[0.78rem] text-slate-500 leading-relaxed">
          <span className="font-bold text-[#0e2035]">ملاحظة أمنية:</span> لا نطلب كلمة مرورك أبداً عبر الرسائل داخل المنصة أو عبر الهاتف —
          محاولات الدخول الفاشلة المتكررة تُقفل مؤقتاً تلقائياً.
        </div>
      </div>
    </AppShell>
  );
}
