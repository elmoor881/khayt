"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, Badge, Modal, StatCard, Spinner } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDateTime } from "@/lib/client";

const TX_AR: Record<string, string> = {
  PURCHASE: "شراء", DEDUCTION: "خصم رسالة", REFUND: "استرداد", ADJUSTMENT_ADD: "تعويض إداري (+)",
  ADJUSTMENT_SUB: "خصم تصحيحي (−)", EXPIRY: "انتهاء صلاحية", GRANT: "منح",
};

export default function AdminCredits() {
  const [data, setData] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adj, setAdj] = useState({ organization_id: "", units: 10, direction: "ADD", reason: "" });

  const load = () => api.get("/admin/credits").then(setData).catch(() => {});
  useEffect(() => { load(); }, []);

  const adjust = async () => {
    setBusy(true); setMsg("");
    try {
      const d = await api.post("/admin/credits/adjust", { ...adj, units: Number(adj.units) });
      setMsg(`تم التنفيذ — الرصيد قبل ${d.balance_before} وبعده ${d.balance_after}.`);
      setAdjustOpen(false);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <AppShell role="admin"><Spinner /></AppShell>;

  return (
    <AppShell role="admin">
      <PageHeader
        title="Reserve Credits — الرصيد الاحتياطي"
        subtitle="الأرصدة وسجل الحركات الكامل (شحن/خصم/استرداد) — التعديل اليدوي بصلاحية مستقلة وسبب إلزامي موثق (9.2)."
        actions={<button className="kh-btn kh-btn-teal text-xs" onClick={() => setAdjustOpen(true)}>تعديل رصيد (تعويض/تصحيح)</button>}
      />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}

      <div className="grid grid-cols-2 gap-4 mb-5">
        <StatCard title="إجمالي الوحدات الاحتياطية" value={data.totals.balance} tone="amber" />
        <StatCard title="منشآت لديها أرصدة" value={data.totals.orgs} tone="navy" />
      </div>

      <h2 className="font-bold text-lg text-[#0e2035] mb-3">المحافظ</h2>
      <DataTable
        rows={data.wallets || []}
        columns={[
          { key: "org", header: "المنشأة", render: (r) => <span className="font-bold text-sm text-[#0e2035]">{r.org_name}</span> },
          { key: "balance", header: "الرصيد", render: (r) => <span dir="ltr" className="font-extrabold text-lg text-[#8a5b12]">{r.balance}</span> },
          { key: "txs", header: "عدد الحركات", render: (r) => <span dir="ltr">{r.tx_count}</span> },
          { key: "updated", header: "آخر تحديث", render: (r) => <span className="text-xs text-slate-400">{fmtDateTime(r.updated_at)}</span> },
        ]}
      />

      <h2 className="font-bold text-lg text-[#0e2035] mt-8 mb-3">سجل الحركات (آخر 100)</h2>
      <DataTable
        rows={data.transactions || []}
        searchable
        searchKeys={["org_name", "reason"]}
        columns={[
          { key: "when", header: "الوقت", render: (r) => <span className="text-xs text-slate-500">{fmtDateTime(r.created_at)}</span> },
          { key: "org", header: "المنشأة", render: (r) => <span className="text-sm font-semibold text-[#0e2035]">{r.org_name}</span> },
          { key: "type", header: "النوع", render: (r) => <Badge tone={r.transaction_type === "PURCHASE" || r.transaction_type === "ADJUSTMENT_ADD" || r.transaction_type === "GRANT" ? "green" : r.transaction_type === "DEDUCTION" ? "amber" : "slate"}>{TX_AR[r.transaction_type] || r.transaction_type}</Badge> },
          { key: "qty", header: "الكمية", render: (r) => <span dir="ltr" className={`font-bold text-sm ${["DEDUCTION", "ADJUSTMENT_SUB", "EXPIRY"].includes(r.transaction_type) ? "text-[#dc4545]" : "text-[#0e7a4f]"}`}>{["DEDUCTION", "ADJUSTMENT_SUB", "EXPIRY"].includes(r.transaction_type) ? "−" : "+"}{r.quantity}</span> },
          { key: "before", header: "قبل", render: (r) => <span dir="ltr" className="text-sm">{r.balance_before}</span> },
          { key: "after", header: "بعد", render: (r) => <span dir="ltr" className="font-bold text-sm">{r.balance_after}</span> },
          { key: "reason", header: "السبب الموثق", render: (r) => <span className="text-xs text-slate-500 max-w-64 block truncate">{r.reason || "—"}</span> },
          { key: "by", header: "نفّذها", render: (r) => <span className="text-xs text-slate-400">{r.performed_by_name || "نظام"}</span> },
        ]}
      />

      <Modal open={adjustOpen} onClose={() => setAdjustOpen(false)} title="تعديل رصيد احتياطي">
        <div className="grid gap-3">
          <div>
            <label className="kh-label">المنشأة</label>
            <select className="kh-input" value={adj.organization_id} onChange={(e) => setAdj({ ...adj, organization_id: e.target.value })}>
              <option value="">اختر المنشأة...</option>
              {(data.wallets || []).map((w: any) => <option key={w.organization_id} value={w.organization_id}>{w.org_name} (رصيد {w.balance})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="kh-label">الاتجاه</label>
              <select className="kh-input" value={adj.direction} onChange={(e) => setAdj({ ...adj, direction: e.target.value })}>
                <option value="ADD">إضافة تعويضية (+)</option>
                <option value="SUB">خصم تصحيحي (−)</option>
              </select>
            </div>
            <div><label className="kh-label">الوحدات</label><input className="kh-input" type="number" min="1" value={adj.units} onChange={(e) => setAdj({ ...adj, units: Number(e.target.value) })} /></div>
          </div>
          <div>
            <label className="kh-label">السبب الإلزامي (10 أحرف على الأقل)</label>
            <textarea className="kh-input min-h-20" value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} placeholder="مثال: تعويض عن رسائل فُقدت بسبب خطأ موثق رقم #123 بتاريخ..." />
          </div>
          {msg && <div className="text-sm text-[#dc4545] font-semibold">{msg}</div>}
          <button className="kh-btn kh-btn-primary w-full" onClick={adjust} disabled={busy || !adj.organization_id || !adj.reason}>{busy ? "جارٍ التنفيذ..." : "تنفيذ التعديل الموثق"}</button>
          <div className="text-xs text-slate-400">التصحيح يُسجّل بمعاملة ADJUSTMENT مع الرصيد قبل/بعد — لا تعديل يدوي مباشر على السجلات المحاسبية.</div>
        </div>
      </Modal>
    </AppShell>
  );
}
