"use client";
import { useState } from "react";
import { PublicShell } from "@/components/shells";
import { ProductionOrderCard } from "@/components/cards";
import { ErrorNote, EmptyState, LoadMore, CardSkeleton } from "@/components/ui";
import { usePagedList } from "@/lib/use-paged";

const STATUSES = [
  ["", "كل الطلبيات المعروضة"], ["RECEIVING_OFFERS", "استقبال عروض"], ["REVIEWING_OFFERS", "مراجعة عروض"],
  ["AWARDED", "مرسّاة"], ["IN_PRODUCTION", "تحت التنفيذ"], ["COMPLETED", "مكتملة"],
];

export default function ProductionOrdersPage() {
  const [status, setStatus] = useState("");

  const list = usePagedList<any>(
    (page) => `/production-orders?${status ? `status=${status}&` : ""}page=${page}`,
    (d) => d.orders,
    [status],
  );

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="kh-section-title text-[1.35rem]">طلبيات إنتاج</h1>
        <p className="text-sm text-slate-500 mt-1">
          مصانع تبحث عن ورش منفذة: كمية، مواصفات فنية، خامات، موعد تسليم — والورش تقدّم عروضها بالسعر والمدة. <b className="text-[#0d7d78]">لا خصم أي نسبة من قيمة الاتفاق.</b>
        </p>

        <div className="kh-card p-3 mt-5 flex flex-wrap gap-2 items-center">
          <select className="kh-input max-w-48" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="حالة الطلبية">
            {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>

        {list.error && <ErrorNote message={list.error} onRetry={() => (list.items.length ? list.loadMore() : list.search())} />}
        {list.initial && <CardSkeleton count={6} />}
        {list.items.length > 0 && (
          <>
            <div className="text-sm text-slate-500 my-4">{new Intl.NumberFormat("ar-EG").format(list.total)} طلبية</div>
            <div className="grid md:grid-cols-2 gap-4">
              {list.items.map((o: any, i: number) => (
                <div key={o.id} className="kh-rise" style={{ "--d": Math.min(i, 12) } as React.CSSProperties}>
                  <ProductionOrderCard order={o} />
                </div>
              ))}
            </div>
            <LoadMore shown={list.items.length} total={list.total} busy={list.busy && !list.initial} onClick={list.loadMore} />
          </>
        )}
        {list.items.length === 0 && !list.initial && !list.error && <EmptyState title="لا طلبيات مطابقة" />}
      </div>
    </PublicShell>
  );
}
