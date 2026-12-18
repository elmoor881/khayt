"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, Toast, Spinner } from "@/components/ui";
import { api } from "@/lib/client";

const AUDIENCES = [
  ["ALL", "كل المستخدمين النشطين"], ["WORKERS", "العمال فقط"], ["EMPLOYERS", "أصحاب الأعمال ومقدمو الخدمات"],
];

export default function AdminNotifications() {
  const [form, setForm] = useState({ title: "", body: "", audience: "ALL" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(0);

  const send = async () => {
    setBusy(true); setMsg("");
    try {
      const d = await api.post("/admin/notifications", form);
      setSent(d.sent);
      setMsg(`بُث الإشعار إلى ${d.sent} مستخدم.`);
      setForm({ title: "", body: "", audience: "ALL" });
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell role="admin">
      <PageHeader title="Notifications — الإشعارات" subtitle="بث إشعارات عامة أو موجهة — إشعارات النظام مجانية دائماً ولا تُحسب ضمن أي رصيد." />
      {sent > 0 && <div className="kh-card p-4 mb-4 bg-[#14a39d]/10 text-sm font-semibold text-[#0d7d78]">آخر بث: {sent} مستخدم.</div>}
      <div className="kh-card p-5 grid gap-4 max-w-2xl">
        <div>
          <label className="kh-label">الجمهور المستهدف</label>
          <div className="grid sm:grid-cols-3 gap-2">
            {AUDIENCES.map(([v, l]) => (
              <button key={v} type="button" onClick={() => setForm({ ...form, audience: v })}
                className={`text-xs p-2.5 rounded-lg border-2 font-semibold transition ${form.audience === v ? "border-[#14a39d] bg-[#14a39d]/10 text-[#0d7d78]" : "border-[#0e2035]/12 text-slate-600"}`}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="kh-label">العنوان *</label>
          <input className="kh-input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="مثال: تحديث سياسة التسليم" />
        </div>
        <div>
          <label className="kh-label">النص *</label>
          <textarea className="kh-input min-h-28" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="نص الإشعار..." />
        </div>
        {msg && <div className="text-sm text-[#dc4545] font-semibold">{msg}</div>}
        <button className="kh-btn kh-btn-teal" onClick={send} disabled={busy || !form.title || !form.body}>{busy ? "جارٍ البث..." : "بث الإشعار"}</button>
        <div className="text-xs text-slate-400">الإشعارات تظهر في جرس الإشعارات لكل مستخدم مستهدف — إشعارات النظام لا تخضع لمحاسبة الرسائل إطلاقاً (5.5).</div>
      </div>
      <Toast message={msg} />
    </AppShell>
  );
}
