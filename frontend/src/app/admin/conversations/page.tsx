"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, STATUS_AR, StatusBadge } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDateTime } from "@/lib/client";

export default function AdminConversations() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [msg, setMsg] = useState("");

  const load = () => api.get("/admin/conversations").then((d: any) => setRows(d.conversations)).catch(() => setRows([]));
  useEffect(() => { load(); }, []);

  const setStatus = async (id: string, status: string) => {
    setMsg("");
    try {
      await api.put(`/admin/conversations/${id}/status`, { status, reason: `إداري: تحويل المحادثة إلى ${status}` });
      setMsg("حُدّثت حالة المحادثة.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  return (
    <AppShell role="admin">
      <PageHeader title="Conversations — المحادثات" subtitle="المراسلات بين المنشآت والعمال وأعداد الرسائل المحسوبة والمجانية." />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}
      <DataTable
        loading={!rows}
        rows={rows || []}
        searchable
        searchKeys={["org_name", "worker_name"]}
        columns={[
          { key: "org", header: "المنشأة", render: (r) => <span className="font-bold text-sm text-[#0e2035]">{r.org_name}</span> },
          { key: "worker", header: "العامل", render: (r) => <span className="text-sm text-slate-600">{r.worker_name}</span> },
          { key: "subject", header: "الموضوع", render: (r) => <span className="text-xs text-slate-500 max-w-48 block truncate">{r.subject || "—"}</span> },
          { key: "msgs", header: "رسائل", render: (r) => <span dir="ltr" className="text-sm">{r.messages_count} ({r.charged_messages} محسوبة)</span> },
          { key: "status", header: "الحالة", render: (r) => <StatusBadge status={r.status} label={STATUS_AR[r.status]} /> },
          { key: "last", header: "آخر رسالة", render: (r) => <span className="text-xs text-slate-400">{fmtDateTime(r.last_message_at)}</span> },
          { key: "actions", header: "إجراء", render: (r) => r.status === "BLOCKED_ADMIN" ? (
            <button className="kh-btn kh-btn-teal text-xs !py-1 !px-2.5" onClick={() => setStatus(r.id, "ACTIVE")}>فك الحظر</button>
          ) : (
            <button className="kh-btn kh-btn-outline text-xs !py-1 !px-2.5" onClick={() => setStatus(r.id, "BLOCKED_ADMIN")}>حظر إداري</button>
          ) },
        ]}
      />
    </AppShell>
  );
}
