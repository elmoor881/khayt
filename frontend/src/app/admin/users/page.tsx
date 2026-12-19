"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, Badge } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDate } from "@/lib/client";

const TYPE_AR: Record<string, string> = { WORKER: "عامل", EMPLOYER: "صاحب عمل", SERVICE_PROVIDER: "مقدم خدمات", ADMIN: "إدارة" };

export default function AdminUsers() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [msg, setMsg] = useState("");
  const [reset, setReset] = useState<{ phone: string; temp_password: string; note: string } | null>(null);

  const load = (page = 1) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (type) p.set("type", type);
    api.get(`/admin/users?${p}`).then((d: any) => setRows(d.users)).catch(() => setRows([]));
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setStatus = async (id: string, status: string, name: string) => {
    setMsg("");
    try {
      const reason = status === "SUSPENDED" ? `إيقاف مستخدم: ${name}` : `إعادة تنشيط مستخدم: ${name}`;
      await api.put(`/admin/users/${id}/status`, { status, reason });
      setMsg(status === "SUSPENDED" ? "أُوقف الحساب — لن يستطيع الدخول." : "نُشّط الحساب.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  // استعادة كلمة المرور (نسيت كلمة المرور؟ بلا بريد — الإدارة تولد كلمة مؤقتة تُعرض مرة واحدة)
  const resetPassword = async (id: string, name: string, phone: string) => {
    setMsg(""); setReset(null);
    if (!window.confirm(`إعادة تعيين كلمة مرور «${name}» (${phone})؟ ستُغلق كل جلساته ويتطلب تسليم كلمة مؤقتة جديدة عبر هاتفه.`)) return;
    try {
      const d = await api.post<{ phone: string; temp_password: string; note: string }>(`/admin/users/${id}/reset-password`);
      setReset(d);
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  return (
    <AppShell role="admin">
      <PageHeader title="Users — المستخدمون" subtitle="كل الحسابات وأنواعها وحالاتها وارتباطها بالمنشآت." />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}
      {reset && (
        <div className="kh-card p-4 mb-4 bg-[#d98e04]/8 border border-[#d98e04]/40">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="font-extrabold text-[#0e2035] text-[0.9rem]">
              كلمة مرور مؤقتة لـ <span dir="ltr" className="font-mono">{reset.phone}</span> — تُعرض مرة واحدة:
            </div>
            <button className="kh-btn kh-btn-outline !py-1 !px-3 !text-[0.72rem]" onClick={() => { navigator.clipboard?.writeText(reset.temp_password); }}>نسخ</button>
          </div>
          <div dir="ltr" className="mt-2 text-lg font-mono font-bold tracking-wider text-[#0e2035] bg-white/70 rounded-xl px-4 py-2.5 border border-[#d98e04]/30 select-all">
            {reset.temp_password}
          </div>
          <div className="text-[0.75rem] text-slate-600 mt-2 leading-relaxed">{reset.note}</div>
        </div>
      )}
      <div className="kh-card p-3 mb-4 grid gap-2 sm:grid-cols-3">
        <input className="kh-input" placeholder="بحث بالاسم أو الهاتف..." value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()} />
        <select className="kh-input" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">كل الأنواع</option>
          {Object.entries(TYPE_AR).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="kh-btn kh-btn-teal" onClick={() => load()}>بحث</button>
      </div>
      <DataTable
        loading={!rows}
        rows={rows || []}
        columns={[
          { key: "name", header: "الاسم", render: (r) => <span className="font-bold text-[#0e2035] text-sm">{r.full_name}{r.is_demo ? <Badge tone="amber">عرض</Badge> : null}</span> },
          { key: "phone", header: "الهاتف", render: (r) => <span className="text-xs text-slate-500" dir="ltr">{r.phone}</span> },
          { key: "type", header: "النوع", render: (r) => <Badge tone="navy">{TYPE_AR[r.user_type]}</Badge> },
          { key: "orgs", header: "منشآته", render: (r) => <span dir="ltr">{r.orgs_count}</span> },
          { key: "status", header: "الحالة", render: (r) => <Badge tone={r.status === "ACTIVE" ? "green" : "red"}>{r.status === "ACTIVE" ? "نشط" : "موقوف"}</Badge> },
          { key: "date", header: "التسجيل", render: (r) => <span className="text-xs text-slate-400">{fmtDate(r.created_at)}</span> },
          { key: "actions", header: "إجراء", render: (r) => r.user_type === "ADMIN" ? <span className="text-xs text-slate-400">—</span> : (
            <div className="flex gap-1.5 flex-wrap">
              <button className={`kh-btn text-xs ${r.status === "ACTIVE" ? "kh-btn-outline" : "kh-btn-teal"} !py-1 !px-2.5`} onClick={() => setStatus(r.id, r.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE", r.full_name)}>
                {r.status === "ACTIVE" ? "إيقاف" : "تنشيط"}
              </button>
              <button className="kh-btn kh-btn-outline text-xs !py-1 !px-2.5" title="توليد كلمة مرور مؤقتة تُعرض مرة واحدة" onClick={() => resetPassword(r.id, r.full_name, r.phone)}>
                استعادة كلمة
              </button>
            </div>
          ) },
        ]}
      />
    </AppShell>
  );
}
