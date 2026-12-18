"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, Badge, STATUS_AR, StatusBadge, Money } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDate } from "@/lib/client";

export default function WorkerApplications() {
  const [rows, setRows] = useState<any[] | null>(null);

  useEffect(() => {
    api.get("/worker/applications").then((d: any) => setRows(d.applications)).catch(() => setRows([]));
  }, []);

  return (
    <AppShell role="worker">
      <PageHeader title="تقديماتي" subtitle="كل وظيفة تقدمت إليها وحالة كل تقديم — تتحدث فور قرار صاحب العمل." />
      <DataTable
        loading={!rows}
        rows={rows || []}
        searchable
        searchKeys={["title", "org_name"]}
        emptyTitle="لم تتقدم لأي وظيفة بعد"
        emptyHint="ابدأ من صفحة الوظائف — التقديم يستغرق أقل من دقيقة."
        columns={[
          { key: "job", header: "الوظيفة", render: (r) => (
            <Link href={`/jobs/${r.job_id}`} className="font-bold text-[#10243a] hover:text-[#0f7f7a]">{r.title}</Link>
          ) },
          { key: "org", header: "المنشأة", render: (r) => <span className="text-slate-600 text-sm">{r.org_name} {r.verification_status === "APPROVED" && <span className="text-[#16a6a0] text-xs">✓</span>}</span> },
          { key: "location", header: "الموقع", render: (r) => <span className="text-slate-500 text-xs">{r.governorate || "—"}{r.city ? ` — ${r.city}` : ""}</span> },
          { key: "wage", header: "الأجر المعلن", render: (r) => r.wage != null ? <Money value={r.wage} /> : <span className="text-slate-400">تفاوض</span> },
          { key: "status", header: "حالة التقديم", render: (r) => <StatusBadge status={r.status} label={STATUS_AR[r.status]} /> },
          { key: "date", header: "تاريخ التقديم", render: (r) => <span className="text-xs text-slate-400">{fmtDate(r.created_at)}</span> },
        ]}
      />
    </AppShell>
  );
}
