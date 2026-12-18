"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, STATUS_AR, StatusBadge, Badge } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDate, EGP } from "@/lib/client";

export default function AdminSubscriptions() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [msg, setMsg] = useState("");

  const load = () => api.get("/admin/subscriptions").then((d: any) => setRows(d.subscriptions)).catch(() => setRows([]));
  useEffect(() => { load(); }, []);

  const act = async (id: string, action: string) => {
    setMsg("");
    try {
      await api.put(`/admin/subscriptions/${id}`, { action });
      setMsg(action === "RENEW" ? "جُدد الاشتراك — استحقاق جديد بصفر مخصصة واحتياطي محفوظ." : "أُلغي الاشتراك.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  return (
    <AppShell role="admin">
      <PageHeader title="Subscriptions — الاشتراكات" subtitle="كل اشتراكات المنشآت ودوراتها واستهلاكها." />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}
      <DataTable
        loading={!rows}
        rows={rows || []}
        searchable
        searchKeys={["org_name", "plan_name"]}
        columns={[
          { key: "org", header: "المنشأة", render: (r) => <span className="font-bold text-sm text-[#0e2035]">{r.org_name}</span> },
          { key: "plan", header: "الباقة", render: (r) => <Badge tone="navy">{r.plan_name}</Badge> },
          { key: "usage", header: "الاستهلاك", render: (r) => <span dir="ltr" className="text-sm">{r.used} / {r.allocated}</span> },
          { key: "period", header: "الدورة الحالية", render: (r) => <span className="text-xs text-slate-500">{fmtDate(r.current_period_start)} → {fmtDate(r.current_period_end)}</span> },
          { key: "renewal", header: "التجديد", render: (r) => <span className="text-xs text-slate-500">{r.renewal_mode === "AUTO" ? "تلقائي" : "يدوي"}</span> },
          { key: "status", header: "الحالة", render: (r) => <StatusBadge status={r.status} label={STATUS_AR[r.status]} /> },
          { key: "actions", header: "إجراءات", render: (r) => (
            <span className="flex gap-1.5">
              <button className="kh-btn kh-btn-teal text-xs !py-1 !px-2.5" onClick={() => act(r.id, "RENEW")}>تجديد</button>
              {r.status !== "CANCELLED" && <button className="kh-btn kh-btn-outline text-xs !py-1 !px-2.5" onClick={() => act(r.id, "CANCEL")}>إلغاء</button>}
            </span>
          ) },
          { key: "date", header: "الإنشاء", render: (r) => <span className="text-xs text-slate-400">{fmtDate(r.created_at)}</span> },
        ]}
      />
    </AppShell>
  );
}
