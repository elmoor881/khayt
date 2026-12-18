"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, STATUS_AR, StatusBadge, Badge } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDate, EGP } from "@/lib/client";

export default function AdminJobs() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [msg, setMsg] = useState("");

  const load = () => api.get("/admin/jobs").then((d: any) => setRows(d.jobs)).catch(() => setRows([]));
  useEffect(() => { load(); }, []);

  const setStatus = async (id: string, status: string) => {
    setMsg("");
    try {
      await api.put(`/admin/jobs/${id}/status`, { status, reason: `إداري: ${status}` });
      setMsg(status === "CLOSED" ? "أُغلقت الوظيفة." : "أُعيد نشر الوظيفة.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  return (
    <AppShell role="admin">
      <PageHeader title="Jobs — الوظائف" subtitle="كل الإعلانات وحالاتها وأرقام التقديمات." />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}
      <DataTable
        loading={!rows}
        rows={rows || []}
        searchable
        searchKeys={["title", "org_name"]}
        columns={[
          { key: "title", header: "المسمى", render: (r) => <span className="font-bold text-sm text-[#0e2035]">{r.title}{r.is_demo ? <Badge tone="amber">عرض</Badge> : null}</span> },
          { key: "org", header: "المنشأة", render: (r) => <span className="text-sm text-slate-600">{r.org_name}</span> },
          { key: "type", header: "الدوام", render: (r) => <Badge tone="navy">{r.employment_type}</Badge> },
          { key: "wage", header: "الأجر", render: (r) => r.wage ? <span className="text-sm font-semibold">{EGP(r.wage)}</span> : "—" },
          { key: "apps", header: "تقديمات", render: (r) => <span dir="ltr">{r.applications_count}</span> },
          { key: "views", header: "زيارات", render: (r) => <span dir="ltr">{r.views_count}</span> },
          { key: "status", header: "الحالة", render: (r) => <StatusBadge status={r.status} label={STATUS_AR[r.status]} /> },
          { key: "actions", header: "إجراء", render: (r) => ["PUBLISHED", "REVIEWING"].includes(r.status) ? (
            <button className="kh-btn kh-btn-outline text-xs !py-1 !px-2.5" onClick={() => setStatus(r.id, "CLOSED")}>إغلاق إداري</button>
          ) : r.status === "CLOSED" ? (
            <button className="kh-btn kh-btn-teal text-xs !py-1 !px-2.5" onClick={() => setStatus(r.id, "PUBLISHED")}>إعادة نشر</button>
          ) : <span className="text-xs text-slate-400">—</span> },
          { key: "date", header: "النشر", render: (r) => <span className="text-xs text-slate-400">{fmtDate(r.created_at)}</span> },
        ]}
      />
    </AppShell>
  );
}
