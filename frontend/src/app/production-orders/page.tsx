"use client";
import { useState } from "react";
import { PublicShell } from "@/components/shells";
import { ProductionOrderCard } from "@/components/cards";
import { ErrorNote, EmptyState, LoadMore, CardSkeleton, FilterChips, AnimatedCount } from "@/components/ui";
import type { FilterChip } from "@/components/ui";
import { usePagedList } from "@/lib/use-paged";
import { filtersToUrl, useUrlFilters } from "@/lib/filter-url";

const STATUSES = [
  ["", "كل الطلبيات المعروضة"], ["RECEIVING_OFFERS", "استقبال عروض"], ["REVIEWING_OFFERS", "مراجعة عروض"],
  ["AWARDED", "مرسّاة"], ["IN_PRODUCTION", "تحت التنفيذ"], ["COMPLETED", "مكتملة"],
];
const STATUS_AR: Record<string, string> = Object.fromEntries(STATUSES.filter(([v]) => v));
const arNum = (n: number) => new Intl.NumberFormat("ar-EG").format(n);

export default function ProductionOrdersPage() {
  const [status, setStatus] = useState("");

  const list = usePagedList<any>(
    (page) => `/production-orders?${status ? `status=${status}&` : ""}page=${page}`,
    (d) => d.orders,
    [status],
  );

  // استرجاع فلتر الحالة من الرابط عند الوصول المباشر برابط مشارَك
  useUrlFilters(() => {
    const p = new URLSearchParams(window.location.search);
    setStatus(p.get("status") ?? "");
  }, list.search);

  const pick = (v: string) => {
    setStatus(v);
    filtersToUrl({ status: v || null });
  };
  const clearAll = () => pick("");

  const chips: FilterChip[] = status
    ? [{ key: "status", label: STATUS_AR[status] || status }]
    : [];

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="kh-section-title text-[1.35rem]">طلبيات إنتاج</h1>
        <p className="text-sm text-slate-500 mt-1">
          مصانع تبحث عن ورش منفذة: كمية، مواصفات فنية، خامات، موعد تسليم — والورش تقدّم عروضها بالسعر والمدة. <b className="text-[#0d7d78]">لا خصم أي نسبة من قيمة الاتفاق.</b>
        </p>

        <div className="kh-card p-3 mt-5 flex flex-wrap gap-2 items-center">
          <select className="kh-input max-w-48" value={status} onChange={(e) => pick(e.target.value)} aria-label="حالة الطلبية">
            {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          {list.busy && list.items.length === 0 && (
            <span className="inline-flex items-center gap-2 text-sm text-slate-500" role="status">
              <span className="kh-btn-spin !border-[rgba(14,32,53,0.22)] !border-t-[#0e2035]" style={{ width: "0.9rem", height: "0.9rem" }} aria-hidden />
              جارٍ الجلب…
            </span>
          )}
        </div>

        <FilterChips chips={chips} onRemove={clearAll} onClear={clearAll} />

        {list.error && <ErrorNote message={list.error} onRetry={() => (list.items.length ? list.loadMore() : list.search())} />}
        {list.initial && <CardSkeleton count={6} />}
        {list.items.length > 0 && (
          <>
            <div className="text-sm text-slate-500 my-4"><AnimatedCount value={list.total} unit="طلبية" /></div>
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
        {list.items.length === 0 && !list.initial && !list.error && (
          <EmptyState
            title="لا طلبيات مطابقة"
            action={chips.length > 0 && (
              <button className="kh-btn kh-btn-outline" onClick={clearAll}>إزالة الفلتر</button>
            )}
          />
        )}
      </div>
    </PublicShell>
  );
}
