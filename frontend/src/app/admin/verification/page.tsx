"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, STATUS_AR, StatusBadge } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDateTime } from "@/lib/client";

export default function AdminVerification() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [filter, setFilter] = useState("PENDING");
  const [msg, setMsg] = useState("");

  const load = () => api.get(`/admin/verification${filter !== "ALL" ? `?status=${filter}` : ""}`).then((d: any) => setRows(d.requests)).catch(() => setRows([]));
  useEffect(() => { load(); }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps

  const decide = async (id: string, status: string) => {
    setMsg("");
    try {
      await api.put(`/admin/verification/${id}`, { status });
      setMsg(status === "APPROVED" ? "قُبل التوثيق — المنشأة موثقة ويظهر شعارها في نتائج البحث." : "رُفض التوثيق وأُبلغت المنشأة.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  return (
    <AppShell role="admin">
      <PageHeader title="Verification — التوثيق" subtitle="طلبات توثيق المنشآت (سجلات، بطاقات) — القبول يرفع مستوى الملف والظهور." />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}
      <div className="kh-card p-3 mb-4 flex gap-2">
        {["PENDING", "APPROVED", "REJECTED", "ALL"].map((s) => (
          <button key={s} className={`kh-btn text-xs ${filter === s ? "kh-btn-teal" : "kh-btn-outline"}`} onClick={() => setFilter(s)}>
            {s === "ALL" ? "الكل" : STATUS_AR[s] || s}
          </button>
        ))}
      </div>
      <DataTable
        loading={!rows}
        rows={rows || []}
        emptyTitle="لا طلبات في هذا الفلتر"
        columns={[
          { key: "when", header: "الطلب", render: (r) => <span className="text-xs text-slate-500">{fmtDateTime(r.created_at)}</span> },
          { key: "org", header: "المنشأة", render: (r) => <span className="font-bold text-sm text-[#0e2035]">{r.org_name}</span> },
          { key: "type", header: "النوع", render: (r) => <span className="text-xs text-slate-500">{r.org_type === "FACTORY" ? "مصنع" : r.org_type === "WORKSHOP" ? "ورشة" : r.org_type === "BRAND" ? "علامة" : "مقدم خدمات"}</span> },
          { key: "doc", header: "المستند", render: (r) => <span className="text-sm text-slate-600">{r.doc_type}{r.doc_url ? <a className="text-[#0d7d78] text-xs mr-1" href={r.doc_url} target="_blank" rel="noopener noreferrer">عرض</a> : ""}</span> },
          { key: "submitted", header: "مقدّم الطلب", render: (r) => <span className="text-xs text-slate-500">{r.submitted_by_name}</span> },
          { key: "status", header: "الحالة", render: (r) => <StatusBadge status={r.status} label={STATUS_AR[r.status]} /> },
          { key: "actions", header: "القرار", render: (r) => r.status === "PENDING" ? (
            <span className="flex gap-1.5">
              <button className="kh-btn kh-btn-teal text-xs !py-1 !px-2.5" onClick={() => decide(r.id, "APPROVED")}>قبول التوثيق</button>
              <button className="kh-btn kh-btn-outline text-xs !py-1 !px-2.5" onClick={() => decide(r.id, "REJECTED")}>رفض</button>
            </span>
          ) : <span className="text-xs text-slate-400">{r.reviewed_at ? fmtDateTime(r.reviewed_at) : "—"}</span> },
        ]}
      />
    </AppShell>
  );
}
