"use client";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { ProductionOrderCard } from "@/components/cards";
import { Spinner, ErrorNote, EmptyState } from "@/components/ui";
import { api } from "@/lib/client";

export default function ProductionOrdersPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const STATUSES = [
    ["", "كل الطلبيات المعروضة"], ["RECEIVING_OFFERS", "استقبال عروض"], ["REVIEWING_OFFERS", "مراجعة عروض"],
    ["AWARDED", "مرسّاة"], ["IN_PRODUCTION", "تحت التنفيذ"], ["COMPLETED", "مكتملة"],
  ];

  const load = () => {
    setError("");
    const p = status ? `status=${status}` : "";
    api.get(`/production-orders?${p}`).then(setData).catch((e: any) => setError(e.message));
  };
  useEffect(() => { load(); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="text-2xl font-extrabold text-[#10243a]">طلبيات إنتاج</h1>
        <p className="text-sm text-slate-500 mt-1">
          مصانع تبحث عن ورش منفذة: كمية، مواصفات فنية، خامات، موعد تسليم — والورش تقدّم عروضها بالسعر والمدة. <b className="text-[#0f7f7a]">لا خصم أي نسبة من قيمة الاتفاق.</b>
        </p>

        <div className="kh-card p-3 mt-5 flex flex-wrap gap-2 items-center">
          <select className="kh-input max-w-48" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="حالة الطلبية">
            {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>

        {error && <ErrorNote message={error} onRetry={load} />}
        {!data && !error && <Spinner />}
        {data && (
          <>
            <div className="text-sm text-slate-500 my-4">{new Intl.NumberFormat("ar-EG").format(data.total)} طلبية</div>
            {!data.orders.length ? <EmptyState title="لا طلبيات مطابقة" /> : (
              <div className="grid md:grid-cols-2 gap-4">
                {data.orders.map((o: any) => <ProductionOrderCard key={o.id} order={o} />)}
              </div>
            )}
          </>
        )}
      </div>
    </PublicShell>
  );
}
