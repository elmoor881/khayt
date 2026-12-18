"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, STATUS_AR, StatusBadge, Badge } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDate, EGP } from "@/lib/client";

export default function AdminOrders() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [msg, setMsg] = useState("");

  const load = () => api.get("/admin/orders").then((d: any) => setRows(d.orders)).catch(() => setRows([]));
  useEffect(() => { load(); }, []);

  const cancel = async (id: string, name: string) => {
    setMsg("");
    try {
      await api.put(`/admin/orders/${id}/status`, { status: "CANCELLED", reason: `إلغاء إداري للطلبية: ${name}` });
      setMsg("أُلغيت الطلبية إدارياً.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  return (
    <AppShell role="admin">
      <PageHeader title="Production Orders — طلبيات الإنتاج" subtitle="كل الطلبيات وحالاتها الإحدى عشرة وعروضها." />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}
      <DataTable
        loading={!rows}
        rows={rows || []}
        searchable
        searchKeys={["product_type", "org_name"]}
        columns={[
          { key: "product", header: "الطلبية", render: (r) => <span className="font-bold text-sm text-[#0e2035] max-w-64 block truncate">{r.product_type}{r.is_demo ? <Badge tone="amber">عرض</Badge> : null}</span> },
          { key: "org", header: "المصنع", render: (r) => <span className="text-sm text-slate-600">{r.org_name}</span> },
          { key: "qty", header: "الكمية", render: (r) => <span dir="ltr">{new Intl.NumberFormat("ar-EG").format(r.quantity)}</span> },
          { key: "price", header: "السعر المستهدف", render: (r) => r.target_price ? EGP(r.target_price) : "—" },
          { key: "bids", header: "عروض", render: (r) => <Badge tone="navy"><span dir="ltr">{r.bids_count}</span></Badge> },
          { key: "deadline", header: "التسليم", render: (r) => <span className="text-xs text-slate-500">{r.deadline || "—"}</span> },
          { key: "status", header: "الحالة", render: (r) => <StatusBadge status={r.status} label={STATUS_AR[r.status]} /> },
          { key: "actions", header: "إجراء", render: (r) => !["COMPLETED", "CANCELLED"].includes(r.status) ? (
            <button className="kh-btn kh-btn-outline text-xs !py-1 !px-2.5" onClick={() => cancel(r.id, r.product_type)}>إلغاء إداري</button>
          ) : <span className="text-xs text-slate-400">—</span> },
          { key: "date", header: "الإنشاء", render: (r) => <span className="text-xs text-slate-400">{fmtDate(r.created_at)}</span> },
        ]}
      />
    </AppShell>
  );
}
