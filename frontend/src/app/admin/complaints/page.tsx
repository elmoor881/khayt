"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, STATUS_AR, StatusBadge } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDateTime } from "@/lib/client";

export default function AdminComplaints() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [filter, setFilter] = useState("ALL");
  const [msg, setMsg] = useState("");

  const load = () => api.get(`/admin/complaints${filter !== "ALL" ? `?status=${filter}` : ""}`).then((d: any) => setRows(d.complaints)).catch(() => setRows([]));
  useEffect(() => { load(); }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps

  const handle = async (id: string, status: string) => {
    setMsg("");
    try {
      await api.put(`/admin/complaints/${id}`, { status, block_conversation: status === "RESOLVED" });
      setMsg("حُدّث البلاغ.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  return (
    <AppShell role="admin">
      <PageHeader title="Complaints — الشكاوى والبلاغات" subtitle="بلاغات المستخدمين ونزاعات الطلبيات — المعالجة تصل لقرارات حظر محادثة أو كيان." />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}
      <div className="kh-card p-3 mb-4 flex flex-wrap gap-2">
        {["ALL", "OPEN", "REVIEWING", "RESOLVED", "DISMISSED"].map((s) => (
          <button key={s} className={`kh-btn text-xs ${filter === s ? "kh-btn-teal" : "kh-btn-outline"}`} onClick={() => setFilter(s)}>
            {s === "ALL" ? "الكل" : STATUS_AR[s] || s}
          </button>
        ))}
      </div>
      <DataTable
        loading={!rows}
        rows={rows || []}
        searchable
        searchKeys={["reason", "reporter_name"]}
        columns={[
          { key: "when", header: "الوقت", render: (r) => <span className="text-xs text-slate-500">{fmtDateTime(r.created_at)}</span> },
          { key: "reporter", header: "المُبلِّغ", render: (r) => <span className="font-semibold text-sm text-[#0e2035]">{r.reporter_name}</span> },
          { key: "target", header: "الهدف", render: (r) => <span className="text-xs text-slate-500" dir="ltr">{r.target_type} · {String(r.target_id).slice(0, 10)}…</span> },
          { key: "reason", header: "السبب", render: (r) => <span className="text-sm text-slate-700 max-w-56 block truncate">{r.reason}</span> },
          { key: "details", header: "التفاصيل", render: (r) => <span className="text-xs text-slate-400 max-w-56 block truncate">{r.details || "—"}</span> },
          { key: "status", header: "الحالة", render: (r) => <StatusBadge status={r.status} label={STATUS_AR[r.status]} /> },
          { key: "actions", header: "المعالجة", render: (r) => ["OPEN", "REVIEWING"].includes(r.status) ? (
            <span className="flex gap-1.5">
              <button className="kh-btn kh-btn-outline text-xs !py-1 !px-2.5" onClick={() => handle(r.id, "REVIEWING")}>قيد المراجعة</button>
              <button className="kh-btn kh-btn-teal text-xs !py-1 !px-2.5" onClick={() => handle(r.id, "RESOLVED")}>معالجة (+حظر المحادثة إن وجدت)</button>
              <button className="kh-btn kh-btn-outline text-xs !py-1 !px-2.5" onClick={() => handle(r.id, "DISMISSED")}>إغلاق بلا أساس</button>
            </span>
          ) : <span className="text-xs text-slate-400">{r.resolved_at ? fmtDateTime(r.resolved_at) : "—"}</span> },
        ]}
      />
    </AppShell>
  );
}
