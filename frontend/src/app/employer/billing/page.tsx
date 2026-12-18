"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, STATUS_AR, StatusBadge, Money, Badge, StatCard } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDateTime } from "@/lib/client";

export default function EmployerBilling() {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api.get("/employer/billing").then(setData).catch(() => setData({ invoices: [] }));
  }, []);

  return (
    <AppShell role="employer">
      <PageHeader title="الفوترة" subtitle="فواتير الاشتراكات وحزم الرصيد الاحتياطي — حالة كل فاتورة وأثرها." />
      {data && (
        <div className="grid grid-cols-3 gap-4 mb-5">
          <StatCard title="إجمالي المدفوع" value={<Money value={data.totals?.total_paid} />} tone="green" />
          <StatCard title="بانتظار الدفع" value={<Money value={data.totals?.total_pending} />} tone="amber" />
          <StatCard title="عدد الفواتير" value={data.invoices?.length || 0} tone="navy" />
        </div>
      )}
      <DataTable
        loading={!data}
        rows={data?.invoices || []}
        searchable
        searchKeys={["description"]}
        emptyTitle="لا فواتير بعد"
        emptyHint="أنشئ اشتراكاً أو اشترِ حزمة رسائل لتظهر فواتيرها هنا."
        columns={[
          { key: "desc", header: "الوصف", render: (r) => <span className="font-semibold text-sm text-[#0e2035] max-w-72 block truncate">{r.description}</span> },
          { key: "kind", header: "النوع", render: (r) => <Badge tone={r.kind === "SUBSCRIPTION" ? "navy" : "teal"}>{r.kind === "SUBSCRIPTION" ? "اشتراك" : "حزمة احتياطية"}</Badge> },
          { key: "amount", header: "المبلغ", render: (r) => <Money value={r.amount} /> },
          { key: "status", header: "حالة الفاتورة", render: (r) => <StatusBadge status={r.status} label={STATUS_AR[r.status]} /> },
          { key: "payment", header: "حالة الدفع", render: (r) => <StatusBadge status={r.payment_status || "PENDING"} label={STATUS_AR[r.payment_status || "PENDING"]} /> },
          { key: "created", header: "الإنشاء", render: (r) => <span className="text-xs text-slate-400">{fmtDateTime(r.created_at)}</span> },
          { key: "paid", header: "الدفع", render: (r) => <span className="text-xs text-slate-400">{r.paid_at ? fmtDateTime(r.paid_at) : "—"}</span> },
        ]}
      />
      <div className="kh-card p-4 mt-5 text-sm text-slate-600 leading-relaxed">
        في هذه النسخة، تُؤكَّد المدفوعات من لوحة الإدارة (Payment Confirmation الإداري — متاح في المواصفة 6.6) — وعند تفعيل مزود دفع مصري (Paymob/Fawry) تُدار المفاتيح كمتغيرات بيئة وتمر الفواتير عبر Webhook موقّع.
      </div>
    </AppShell>
  );
}
