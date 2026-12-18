"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, Badge } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDate } from "@/lib/client";

const TYPE_AR: Record<string, string> = { FACTORY: "مصنع", WORKSHOP: "ورشة", BRAND: "علامة", SERVICE_PROVIDER: "مقدم خدمات" };

export function OrgsAdmin({ fixedType, title, subtitle }: { fixedType?: string; title: string; subtitle: string }) {
  const [rows, setRows] = useState<any[] | null>(null);
  const [q, setQ] = useState("");
  const [type, setType] = useState(fixedType || "");
  const [msg, setMsg] = useState("");

  const load = () => {
    const p = new URLSearchParams();
    if (type) p.set("type", type);
    if (q) p.set("q", q);
    api.get(`/admin/organizations?${p}`).then((d: any) => setRows(d.organizations)).catch(() => setRows([]));
  };
  useEffect(() => { load(); }, [type]); // eslint-disable-line react-hooks/exhaustive-deps

  const setStatus = async (id: string, status: string, name: string) => {
    setMsg("");
    try {
      await api.put(`/admin/organizations/${id}/status`, { status, reason: `${status === "SUSPENDED" ? "إيقاف" : "تنشيط"} منشأة: ${name}` });
      setMsg(status === "SUSPENDED" ? "أُوقفت المنشأة — أعضاؤها ممنوعون من النشر والمراسلة." : "نُشّطت المنشأة.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  return (
    <AppShell role="admin">
      <PageHeader title={title} subtitle={subtitle} />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}
      <div className="kh-card p-3 mb-4 grid gap-2 sm:grid-cols-3">
        <input className="kh-input" placeholder="بحث بالاسم..." value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()} />
        {!fixedType && (
          <select className="kh-input" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">كل الأنواع</option>
            {Object.entries(TYPE_AR).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        )}
        <button className="kh-btn kh-btn-teal" onClick={load}>بحث</button>
      </div>
      <DataTable
        loading={!rows}
        rows={rows || []}
        columns={[
          { key: "name", header: "المنشأة", render: (r) => <span className="font-bold text-sm text-[#0e2035]">{r.name}{r.is_demo ? <Badge tone="amber">عرض</Badge> : null}</span> },
          { key: "type", header: "النوع", render: (r) => <Badge tone="navy">{TYPE_AR[r.org_type]}</Badge> },
          { key: "loc", header: "الموقع", render: (r) => <span className="text-xs text-slate-500">{r.governorate || "—"}{r.city ? ` — ${r.city}` : ""}</span> },
          { key: "members", header: "أعضاء", render: (r) => <span dir="ltr">{r.members_count}</span> },
          { key: "reserve", header: "رصيد احتياطي", render: (r) => <span dir="ltr" className="font-bold text-sm">{r.reserve_balance}</span> },
          { key: "verif", header: "التوثيق", render: (r) => <Badge tone={r.verification_status === "APPROVED" ? "green" : r.verification_status === "REJECTED" ? "red" : "amber"}>{r.verification_status === "APPROVED" ? "موثّقة" : r.verification_status === "REJECTED" ? "مرفوض" : "قيد المراجعة"}</Badge> },
          { key: "status", header: "الحالة", render: (r) => <Badge tone={r.status === "ACTIVE" ? "green" : "red"}>{r.status === "ACTIVE" ? "نشطة" : "موقوفة"}</Badge> },
          { key: "actions", header: "إجراء", render: (r) => (
            <button className={`kh-btn text-xs !py-1 !px-2.5 ${r.status === "ACTIVE" ? "kh-btn-outline" : "kh-btn-teal"}`} onClick={() => setStatus(r.id, r.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE", r.name)}>
              {r.status === "ACTIVE" ? "إيقاف" : "تنشيط"}
            </button>
          ) },
          { key: "date", header: "الإنشاء", render: (r) => <span className="text-xs text-slate-400">{fmtDate(r.created_at)}</span> },
        ]}
      />
    </AppShell>
  );
}

export default function AdminFactories() {
  return <OrgsAdmin title="Factories — المصانع والعلامات" subtitle="ملفات المصانع والعلامات — طلبات التوثيق تُقبل من قسم Verification." />;
}
