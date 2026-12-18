"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, STATUS_AR, StatusBadge, Badge, Money } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDateTime } from "@/lib/client";

const ACTION_AR: Record<string, string> = {
  PLAN_CHANGE: "تفعيل باقة (بعد الدفع)", RENEWAL: "تجديد دورة (بعد الدفع)", RESERVE_PACK: "إضافة رصيد احتياطي (بعد الدفع)",
};

export default function AdminPayments() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [pending, setPending] = useState(0);
  const [filter, setFilter] = useState("PENDING");
  const [msg, setMsg] = useState("");

  const load = () => api.get(`/admin/payments${filter !== "ALL" ? `?status=${filter}` : ""}`).then((d: any) => { setRows(d.payments); setPending(d.pending_count); }).catch(() => setRows([]));
  useEffect(() => { load(); }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps

  const confirm = async (id: string, desc: string) => {
    setMsg("");
    try {
      const d = await api.post(`/admin/payments/${id}/confirm`);
      setMsg(`الدفع مؤكد — ${d.effect || ""} (${desc}). لا يمكن تكراره: إعادة المحاولة تُرفض بـ 409.`);
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const reject = async (id: string, desc: string) => {
    setMsg("");
    try {
      await api.post(`/admin/payments/${id}/reject`, { reason: `رفض فاتورة: ${desc}` });
      setMsg("رُفض الدفع وأُلغيت الفاتورة وأُبلغت المنشأة.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  return (
    <AppShell role="admin">
      <PageHeader
        title="Payments — المدفوعات"
        subtitle={`تأكيد الدفع الإداري (6.6): عند التأكيد يُنفَّذ الأثر المالي كاملاً — ${pending} بانتظار القرار.`}
      />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}
      <div className="kh-card p-3 mb-4 flex gap-2">
        {["PENDING", "CONFIRMED", "FAILED", "ALL"].map((s) => (
          <button key={s} className={`kh-btn text-xs ${filter === s ? "kh-btn-teal" : "kh-btn-outline"}`} onClick={() => setFilter(s)}>
            {s === "ALL" ? "الكل" : STATUS_AR[s] || s}
          </button>
        ))}
      </div>
      <DataTable
        loading={!rows}
        rows={rows || []}
        searchable
        searchKeys={["org_name", "description"]}
        emptyTitle="لا مدفوعات في هذا الفلتر"
        columns={[
          { key: "org", header: "المنشأة", render: (r) => <span className="font-bold text-sm text-[#0e2035]">{r.org_name}</span> },
          { key: "desc", header: "الفاتورة", render: (r) => <span className="text-sm text-slate-600 max-w-72 block truncate">{r.description}</span> },
          { key: "action", header: "الأثر عند التأكيد", render: (r) => <Badge tone="navy">{ACTION_AR[r.action] || r.action}</Badge> },
          { key: "amount", header: "المبلغ", render: (r) => <Money value={r.amount} /> },
          { key: "method", header: "القناة", render: (r) => <span className="text-xs text-slate-500">{r.method === "ADMIN_CONFIRMED" ? "تأكيد إداري" : "مزود دفع"}</span> },
          { key: "status", header: "الحالة", render: (r) => <StatusBadge status={r.status} label={STATUS_AR[r.status]} /> },
          { key: "created", header: "الطلب", render: (r) => <span className="text-xs text-slate-400">{fmtDateTime(r.created_at)}</span> },
          { key: "actions", header: "القرار", render: (r) => r.status === "PENDING" ? (
            <span className="flex gap-1.5">
              <button className="kh-btn kh-btn-teal text-xs !py-1 !px-2.5" onClick={() => confirm(r.id, r.description)}>تأكيد الدفع</button>
              <button className="kh-btn kh-btn-outline text-xs !py-1 !px-2.5" onClick={() => reject(r.id, r.description)}>رفض</button>
            </span>
          ) : <span className="text-xs text-slate-400">{r.confirmed_by_name || "—"} · {fmtDateTime(r.confirmed_at)}</span> },
        ]}
      />
      <div className="kh-card p-4 mt-5 text-xs text-slate-500 leading-relaxed">
        حمايات مطبقة: لا إضافة وحدات قبل التأكيد · التأكيد المكرر مرفوض (409 ALREADY_CONFIRMED) · الحماية من إعادة إرسال طلبات الدفع عبر مفاتيح Idempotency على مستوى الفاتورة · عند تفعيل مزود الدفع تُضاف تحقق التوقيع (Webhook موقّع).
      </div>
    </AppShell>
  );
}
