"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, Spinner, StatCard, Badge, STATUS_AR } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDateTime } from "@/lib/client";
import { BalanceMini } from "@/components/chat";

const TX_AR: Record<string, string> = {
  PURCHASE: "شراء", DEDUCTION: "خصم رسالة", REFUND: "استرداد", ADJUSTMENT_ADD: "تعديض إداري (+)", ADJUSTMENT_SUB: "خصم تصحيحي", EXPIRY: "انتهاء صلاحية", GRANT: "منح",
};
const SOURCE_AR: Record<string, string> = { PACKAGE: "الباقة المخصصة", RESERVE: "الرصيد الاحتياطي" };

export default function MessageBalancePage() {
  const [balance, setBalance] = useState<any>(null);
  const [usage, setUsage] = useState<any>(null);

  useEffect(() => {
    api.get("/employer/message-balance").then(setBalance).catch(() => {});
    api.get("/employer/message-usage").then(setUsage).catch(() => {});
  }, []);

  if (!balance) return <AppShell role="employer"><Spinner /></AppShell>;

  return (
    <AppShell role="employer">
      <PageHeader
        title="رصيد الرسائل وسجل الخصومات"
        subtitle="لوحة المحاسبة الكاملة (5.13): المخصص والمستهلك، حد العمال، الرصيد الاحتياطي، ومصدر كل خصم."
      />

      <BalanceMini balance={balance} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard title="إجمالي المخصومة عبر الباقة" value={usage?.summary?.from_package ?? "—"} tone="navy" hint="منذ إنشاء المنشأة" />
        <StatCard title="إجمالي المخصومة من الاحتياطي" value={usage?.summary?.from_reserve ?? "—"} tone="amber" />
        <StatCard title="إجمالي الرسائل المحسوبة" value={usage?.summary?.total_charged ?? "—"} tone="teal" hint="رسائل صاحب العمل الصادرة فقط" />
        <StatCard title="ردود العمال (مجانية)" value="غير محسوبة" tone="green" hint="لا تُحسب ضمن حدودك أبداً" />
      </div>

      <div className="grid lg:grid-cols-2 gap-5 mt-6">
        <div>
          <h2 className="font-bold text-lg text-[#0e2035] mb-3">سجل الاستهلاك (message_usage)</h2>
          <DataTable
            loading={!usage}
            rows={usage?.usage || []}
            emptyTitle="لا استهلاك بعد"
            columns={[
              { key: "when", header: "الوقت", render: (r) => <span className="text-xs text-slate-500">{fmtDateTime(r.created_at)}</span> },
              { key: "worker", header: "العامل", render: (r) => <span className="text-sm font-semibold text-[#0e2035]">{r.worker_name || "—"}</span> },
              { key: "source", header: "مصدر الخصم", render: (r) => <Badge tone={r.credit_source === "PACKAGE" ? "teal" : "amber"}>{SOURCE_AR[r.credit_source]}</Badge> },
              { key: "msg", header: "الرسالة", render: (r) => <span className="text-xs text-slate-400 line-clamp-1 max-w-40 block">{r.message_preview || "—"}</span> },
            ]}
          />
        </div>
        <div>
          <h2 className="font-bold text-lg text-[#0e2035] mb-3">حركات الرصيد الاحتياطي (reserve_transactions)</h2>
          <DataTable
            loading={!usage}
            rows={usage?.reserve_transactions || []}
            emptyTitle="لا حركات احتياطية بعد"
            columns={[
              { key: "when", header: "الوقت", render: (r) => <span className="text-xs text-slate-500">{fmtDateTime(r.created_at)}</span> },
              { key: "type", header: "النوع", render: (r) => <Badge tone={r.transaction_type === "PURCHASE" ? "green" : r.transaction_type === "DEDUCTION" ? "amber" : "slate"}>{TX_AR[r.transaction_type] || r.transaction_type}</Badge> },
              { key: "qty", header: "الكمية", render: (r) => <span dir="ltr" className={`font-bold text-sm ${r.transaction_type.includes("DEDUCTION") || r.transaction_type.includes("SUB") ? "text-[#dc4545]" : "text-[#0e7a4f]"}`}>{r.transaction_type.includes("DEDUCTION") || r.transaction_type.includes("SUB") ? "-" : "+"}{r.quantity}</span> },
              { key: "balance", header: "الرصيد بعدها", render: (r) => <span dir="ltr" className="text-sm font-bold text-[#0e2035]">{r.balance_after}</span> },
              { key: "reason", header: "السبب", render: (r) => <span className="text-xs text-slate-500 line-clamp-1 max-w-40 block">{r.reason || "—"}</span> },
            ]}
          />
        </div>
      </div>

      <div className="kh-card p-4 mt-5 text-xs text-slate-500 leading-relaxed">
        قواعد المحاسبة المطبقة حرفياً: مصدر واحد لكل رسالة (PACKAGE أو RESERVE — لا خصم مزدوج) · الترتيب إلزامي: المخصصة ثم الاحتياطي · لا يصبح الرصيد سالباً أبداً · ردود العمال وإشعارات النظام ورسائل الخدمة مجانية · كل عملية مسجلة بسجل تدقيق غير قابل للتعديل اليدوي.
      </div>
    </AppShell>
  );
}
