"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, Badge, Toast, Spinner } from "@/components/ui";
import { api, fmtDateTime } from "@/lib/client";

export default function AdminSettings() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [editing, setEditing] = useState<any>(null);
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => api.get("/admin/settings").then((d: any) => setRows(d.settings)).catch(() => setRows([]));
  useEffect(() => { load(); }, []);

  const save = async () => {
    setBusy(true); setMsg("");
    try {
      await api.put(`/admin/settings/${editing.key}`, { value });
      setMsg(`حُفظ الإعداد «${editing.key}».`);
      setEditing(null);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!rows) return <AppShell role="admin"><Spinner /></AppShell>;

  const sensitive = (k: string) => k === "commission_policy";

  return (
    <AppShell role="admin">
      <PageHeader title="System Settings — إعدادات النظام" subtitle="سياسات قابلة للضبط من الإدارة — أوزان البحث، صلاحية الاحتياطي، وسياسات التجديد. سياسة العمولات مقفلة نهائياً." />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}
      <div className="grid gap-3">
        {rows.map((s: any) => (
          <div key={s.key} className="kh-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-[#0e2035]" dir="ltr">{s.key}</span>
                {sensitive(s.key) && <Badge tone="red">مقفلة نهائياً</Badge>}
              </div>
              <div className="text-xs text-slate-500 mt-1">{s.description}</div>
              <div className="mt-2 text-sm bg-white/55 border border-white/70 rounded-[14px] p-2.5 font-mono text-xs break-all" dir="ltr">{s.value}</div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-slate-400 whitespace-nowrap">آخر تحديث {fmtDateTime(s.updated_at)}</span>
              {sensitive(s.key) ? (
                <button className="kh-btn kh-btn-outline text-xs" disabled title="سياسة العمولات ثابتة في منطق الأعمال (القسم السابع) — غير قابلة للتعديل">
                  محمية
                </button>
              ) : (
                <button className="kh-btn kh-btn-teal text-xs" onClick={() => { setEditing(s); setValue(s.value); }}>تعديل</button>
              )}
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-[#0e2035]/50" onClick={() => setEditing(null)} />
          <div className="relative kh-card p-5 w-full max-w-lg kh-anim-in">
            <h2 className="font-bold text-lg text-[#0e2035] mb-1">تعديل: {editing.key}</h2>
            <p className="text-xs text-slate-500 mb-4">{editing.description}</p>
            <textarea className="kh-input min-h-28 font-mono text-xs" dir="ltr" value={value} onChange={(e) => setValue(e.target.value)} />
            {editing.key === "search_weights" && (
              <div className="text-xs text-slate-400 mt-2 leading-relaxed">أوزان درجة المطابقة الحتمية (4.2) — JSON: specialty, governorate, city, experience, skills, availability, rating_factor, verified, machine, wage. التعديل يسري فوراً على نتائج البحث.</div>
            )}
            {msg && <div className="text-sm text-[#dc4545] font-semibold mt-2">{msg}</div>}
            <div className="flex gap-2 mt-4">
              <button className="kh-btn kh-btn-outline text-xs" onClick={() => setEditing(null)}>إلغاء</button>
              <button className="kh-btn kh-btn-teal text-xs" onClick={save} disabled={busy || !value}>{busy ? "جارٍ الحفظ..." : "حفظ"}</button>
            </div>
          </div>
        </div>
      )}
      <Toast message={msg} />
    </AppShell>
  );
}
