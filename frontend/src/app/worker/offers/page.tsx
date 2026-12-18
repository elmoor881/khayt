"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, STATUS_AR, StatusBadge, Money, Badge } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDate } from "@/lib/client";

export default function WorkerOffers() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api.get("/worker/offers").then((d: any) => setRows(d.offers)).catch(() => setRows([]));
  }, []);

  const respond = async (id: string, status: "ACCEPTED" | "DECLINED") => {
    setMsg("");
    try {
      await api.put(`/worker/offers/${id}`, { status });
      const d = await api.get("/worker/offers");
      setRows(d.offers);
      setMsg(status === "ACCEPTED" ? "قبلت العرض — سيتواصل معك صاحب العمل لبدء التعامل." : "رفضت العرض.");
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  return (
    <AppShell role="worker">
      <PageHeader title="عروض العمل" subtitle="عروض مباشرة موجهة إليك من أصحاب العمل — قرارك موثق بالرد." />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}
      <DataTable
        loading={!rows}
        rows={rows || []}
        emptyTitle="لا عروض عمل حالياً"
        emptyHint="استكمل ملفك المهني وفعّل استقبال العروض — أصحاب العمل يبحثون يومياً."
        columns={[
          { key: "job", header: "الوظيفة", render: (r) => <Link href={`/jobs/${r.job_id}`} className="font-bold text-[#0e2035] hover:text-[#0d7d78]">{r.title}</Link> },
          { key: "org", header: "المنشأة", render: (r) => <span className="text-slate-600 text-sm">{r.org_name}</span> },
          { key: "wage", header: "الأجر المعروض", render: (r) => r.wage != null ? <Money value={r.wage} /> : "—" },
          { key: "start", header: "البدء", render: (r) => <span className="text-xs text-slate-500">{r.start_date || "غير محدد"}</span> },
          { key: "message", header: "ملاحظة", render: (r) => <span className="text-xs text-slate-500 line-clamp-2 max-w-52">{r.message || "—"}</span> },
          { key: "status", header: "الحالة", render: (r) => r.status === "PENDING" ? (
            <span className="flex gap-1.5">
              <button className="kh-btn kh-btn-teal !py-1 !px-2.5 text-xs" onClick={() => respond(r.id, "ACCEPTED")}>قبول</button>
              <button className="kh-btn kh-btn-outline !py-1 !px-2.5 text-xs" onClick={() => respond(r.id, "DECLINED")}>رفض</button>
            </span>
          ) : <StatusBadge status={r.status} label={STATUS_AR[r.status]} /> },
          { key: "date", header: "التاريخ", render: (r) => <span className="text-xs text-slate-400">{fmtDate(r.created_at)}</span> },
        ]}
      />
    </AppShell>
  );
}
