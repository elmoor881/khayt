"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, Badge } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDateTime } from "@/lib/client";

export default function AdminAudit() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [action, setAction] = useState("");

  const load = () => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (action) p.set("action", action);
    p.set("limit", "100");
    api.get(`/admin/audit?${p}`).then((d: any) => { setRows(d.audit_logs); setTotal(d.total); }).catch(() => setRows([]));
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AppShell role="admin">
      <PageHeader title="Audit Logs — سجل التدقيق" subtitle={`${total} عملية موثقة — لا تعديل يدوي مباشر؛ التصحيح بمعاملة معكوسة موثقة (6.5).`} />
      <div className="kh-card p-3 mb-4 grid gap-2 sm:grid-cols-3">
        <input className="kh-input" placeholder="بحث في الأسباب والإجراءات..." value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()} />
        <input className="kh-input" placeholder="إجراء محدد (مثل MESSAGE_SENT)" dir="ltr" value={action} onChange={(e) => setAction(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()} />
        <button className="kh-btn kh-btn-teal" onClick={load}>تصفية</button>
      </div>
      <DataTable
        loading={!rows}
        rows={rows || []}
        columns={[
          { key: "when", header: "الوقت", render: (r) => <span className="text-xs text-slate-500 whitespace-nowrap">{fmtDateTime(r.created_at)}</span> },
          { key: "actor", header: "المنفّذ", render: (r) => <span className="text-sm font-semibold text-[#10243a]">{r.actor_name || "نظام"}</span> },
          { key: "org", header: "المنشأة", render: (r) => <span className="text-xs text-slate-500">{r.org_name || "—"}</span> },
          { key: "action", header: "العملية", render: (r) => <Badge tone="navy">{r.action}</Badge> },
          { key: "entity", header: "الكيان", render: (r) => <span className="text-xs text-slate-500" dir="ltr">{r.entity_type ? `${r.entity_type}#${(r.entity_id || "").slice(0, 8)}` : "—"}</span> },
          { key: "qty", header: "الكمية", render: (r) => r.quantity != null ? <span dir="ltr" className="text-sm font-bold">{r.quantity}</span> : <span className="text-slate-300">—</span> },
          { key: "balances", header: "الرصيد قبل → بعد", render: (r) => r.balance_before != null ? <span dir="ltr" className="text-xs font-semibold text-[#0f7f7a]">{r.balance_before} → {r.balance_after}</span> : <span className="text-slate-300">—</span> },
          { key: "reason", header: "السبب الموثق", render: (r) => <span className="text-xs text-slate-600 max-w-72 block truncate">{r.reason || "—"}</span> },
        ]}
      />
    </AppShell>
  );
}
