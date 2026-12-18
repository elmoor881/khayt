"use client";
import { useState } from "react";
import { PublicShell } from "@/components/shells";
import { Toast } from "@/components/ui";
import { api } from "@/lib/client";
import { useSession } from "@/components/session";

export default function ContactPage() {
  const { user } = useSession();
  const [form, setForm] = useState({ title: "", body: "" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) { window.location.href = "/auth/login"; return; }
    setBusy(true); setMsg("");
    try {
      await api.post("/support/messages", { reason: form.title, details: form.body });
      setMsg("وصلت رسالتك — فريق الدعم يراجعها ويرد عبر إشعارات المنصة.");
      setForm({ title: "", body: "" });
    } catch (e: any) {
      setMsg(e.message || "تعذر الإرسال — تأكد من تسجيل الدخول ثم أعد المحاولة.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicShell>
      <div className="max-w-2xl mx-auto px-4 py-12">
        <h1 className="text-2xl font-extrabold text-[#10243a]">تواصل معنا</h1>
        <p className="text-sm text-slate-500 mt-2 leading-relaxed">
          للدعم والاستفسارات التجارية وطلبات التوثيق. نرد عبر إشعارات المنصة خلال يوم عمل.
        </p>

        <div className="kh-card p-6 mt-6">
          <form onSubmit={send} className="grid gap-4">
            <div>
              <label className="kh-label" htmlFor="title">الموضوع</label>
              <input id="title" className="kh-input" required minLength={5} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="مثال: استفسار عن الباقات" />
            </div>
            <div>
              <label className="kh-label" htmlFor="body">الرسالة</label>
              <textarea id="body" className="kh-input min-h-32" required minLength={10} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="اكتب رسالتك بالتفصيل..." />
            </div>
            {msg && <div className="text-sm font-semibold" role="status">{msg}</div>}
            <button className="kh-btn kh-btn-primary" disabled={busy}>{busy ? "جارٍ الإرسال..." : "إرسال الرسالة"}</button>
            {!user && <div className="text-xs text-slate-400">يتطلب تسجيل الدخول — تصل البلاغات لفريق الإشراف مباشرة.</div>}
          </form>
        </div>

        <div className="kh-card p-4 mt-4 bg-[#f8fafc] text-sm text-slate-600 leading-relaxed">
          <b className="text-[#10243a]">للإبلاغ عن محتوى:</b> استخدم زر «إبلاغ» داخل المحادثات نفسها — البلاغات تُفحص من الإشراف وقد تؤدي لحظر المحادثة إدارياً.
        </div>
      </div>
      {msg && <Toast message={msg} />}
    </PublicShell>
  );
}
