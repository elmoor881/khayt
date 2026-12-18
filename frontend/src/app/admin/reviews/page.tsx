"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, STATUS_AR, StatusBadge, RatingStars } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDate } from "@/lib/client";

export default function AdminReviews() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [msg, setMsg] = useState("");

  const load = () => api.get("/admin/reviews").then((d: any) => setRows(d.reviews)).catch(() => setRows([]));
  useEffect(() => { load(); }, []);

  const toggle = async (id: string, status: string) => {
    setMsg("");
    try {
      await api.put(`/admin/reviews/${id}`, { status });
      setMsg(status === "HIDDEN" ? "أُخفي التقييم وأُعيد حساب متوسط الطرف." : "أُعيد نشر التقييم.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  return (
    <AppShell role="admin">
      <PageHeader title="Reviews — التقييمات" subtitle="تقييمات التعاملات الموثقة المكتملة — الإخفاء يعيد حساب متوسط الطرف تلقائياً." />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}
      <DataTable
        loading={!rows}
        rows={rows || []}
        columns={[
          { key: "when", header: "التاريخ", render: (r) => <span className="text-xs text-slate-500">{fmtDate(r.created_at)}</span> },
          { key: "reviewer", header: "المقيِّم", render: (r) => <span className="text-sm font-semibold text-[#0e2035]">{r.reviewer_name || "—"}</span> },
          { key: "direction", header: "الاتجاه", render: (r) => <span className="text-xs text-slate-500">{r.direction === "FACTORY_TO_WORKSHOP" ? "مصنع ← ورشة" : r.direction === "WORKSHOP_TO_FACTORY" ? "ورشة ← مصنع" : r.direction === "EMPLOYER_TO_WORKER" ? "صاحب عمل ← عامل" : "عامل ← صاحب عمل"}</span> },
          { key: "target", header: "الطرف المقيَّم", render: (r) => <span className="text-sm text-slate-600">{r.worker_name || r.org_name || "—"}</span> },
          { key: "overall", header: "الإجمالي", render: (r) => <RatingStars value={r.overall} /> },
          { key: "comment", header: "التعليق", render: (r) => <span className="text-xs text-slate-500 max-w-64 block truncate">{r.comment || "—"}</span> },
          { key: "status", header: "الحالة", render: (r) => <StatusBadge status={r.status} label={STATUS_AR[r.status]} /> },
          { key: "actions", header: "إجراء", render: (r) => (
            <button className={`kh-btn text-xs !py-1 !px-2.5 ${r.status === "PUBLISHED" ? "kh-btn-outline" : "kh-btn-teal"}`} onClick={() => toggle(r.id, r.status === "PUBLISHED" ? "HIDDEN" : "PUBLISHED")}>
              {r.status === "PUBLISHED" ? "إخفاء" : "إعادة نشر"}
            </button>
          ) },
        ]}
      />
    </AppShell>
  );
}
