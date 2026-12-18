"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, STATUS_AR, StatusBadge, Money, StatCard } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDateTime } from "@/lib/client";

export default function AdminInvoices() {
  const [data, setData] = useState<any>(null);
  const [filter, setFilter] = useState("ALL");

  useEffect(() => {
    api.get(`/admin/invoices${filter !== "ALL" ? `?status=${filter}` : ""}`).then(setData).catch(() => setData({ invoices: [] }));
  }, [filter]);

  return (
    <AppShell role="admin">
      <PageHeader title="Invoices — الفواتير" subtitle="كل فواتير الاشتراكات وحزم الرصيد وحالاتها." />
      {data && (
        <div className="grid grid-cols-2 gap-4 mb-5">
          <StatCard title="إجمالي المدفوع" value={<Money value={data.totals?.paid} />} tone="green" />
          <StatCard title="بانتظار الدفع" value={<Money value={data.totals?.pending} />} tone="amber" />
        </div>
      )}
      <div className="kh-card p-3 mb-4 flex gap-2">
        {["ALL", "PENDING", "PAID", "CANCELLED"].map((s) => (
          <button key={s} className={`kh-btn text-xs ${filter === s ? "kh-btn-teal" : "kh-btn-outline"}`} onClick={() => setFilter(s)}>
            {s === "ALL" ? "الكل" : STATUS_AR[s] || s}
          </button>
        ))}
      </div>
      <DataTable
        loading={!data}
        rows={data?.invoices || []}
        searchable
        searchKeys={["org_name", "description"]}
        columns={[
          { key: "org", header: "المنشأة", render: (r) => <span className="font-bold text-sm text-[#0e2035]">{r.org_name}</span> },
          { key: "desc", header: "الوصف", render: (r) => <span className="text-sm text-slate-600 max-w-72 block truncate">{r.description}</span> },
          { key: "kind", header: "النوع", render: (r) => <span className="text-xs text-slate-500">{r.kind === "SUBSCRIPTION" ? "اشتراك" : "حزمة احتياطية"}</span> },
          { key: "amount", header: "المبلغ", render: (r) => <Money value={r.amount} /> },
          { key: "status", header: "الحالة", render: (r) => <StatusBadge status={r.status} label={STATUS_AR[r.status]} /> },
          { key: "payment", header: "الدفع", render: (r) => <span className="text-xs text-slate-500">{r.payment_status ? STATUS_AR[r.payment_status] : "—"}</span> },
          { key: "created", header: "الإنشاء", render: (r) => <span className="text-xs text-slate-400">{fmtDateTime(r.created_at)}</span> },
          { key: "paid", header: "الدفع", render: (r) => <span className="text-xs text-slate-400">{r.paid_at ? fmtDateTime(r.paid_at) : "—"}</span> },
        ]}
      />
    </AppShell>
  );
}
