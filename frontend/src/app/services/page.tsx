"use client";
import { useState } from "react";
import { PublicShell } from "@/components/shells";
import { ServiceCard } from "@/components/cards";
import { ErrorNote, EmptyState, LoadMore, CardSkeleton, FilterChips, AnimatedCount } from "@/components/ui";
import type { FilterChip } from "@/components/ui";
import { usePagedList } from "@/lib/use-paged";
import { filtersToUrl, useUrlFilters } from "@/lib/filter-url";

const TYPES = [
  ["", "كل الخدمات"], ["PATTERN", "باترون"], ["CUTTING", "قص"], ["EMBROIDERY", "تطريز"],
  ["FINISHING", "تشطيب"], ["MAINTENANCE", "صيانة ماكينات"], ["SAMPLING", "تصنيع عينات"],
];
const TYPES_AR: Record<string, string> = Object.fromEntries(TYPES.filter(([v]) => v));

export default function ServicesPage() {
  const [type, setType] = useState("");

  const list = usePagedList<any>(
    (page) => `/services?page=${page}${type ? `&type=${type}` : ""}`,
    (d) => d.services,
    [type],
  );

  // استرجاع فلتر النوع من الرابط عند الوصول المباشر برابط مشارَك
  useUrlFilters(() => {
    const p = new URLSearchParams(window.location.search);
    setType(p.get("type") ?? "");
  }, list.search);

  const pick = (v: string) => {
    setType(v);
    filtersToUrl({ type: v || null });
  };
  const clearAll = () => pick("");

  const chips: FilterChip[] = type
    ? [{ key: "type", label: TYPES_AR[type] || type }]
    : [];

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="kh-section-title text-[1.35rem]">الخدمات الفنية المستقلة</h1>
        <p className="text-sm text-slate-500 mt-1">باترون وقص وتطريز وتشطيب وصيانة ماكينات وتصنيع عينات — مقدّمة من مختصين مستقلين للمصانع والعلامات.</p>

        <div className="kh-card p-3 mt-5 flex flex-wrap gap-2 items-center">
          <select className="kh-input max-w-48" value={type} onChange={(e) => pick(e.target.value)} aria-label="نوع الخدمة">
            {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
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
        {list.initial && <CardSkeleton count={9} cols="md:grid-cols-2 lg:grid-cols-3" />}
        {list.items.length > 0 && (
          <>
            <div className="text-sm text-slate-500 my-4"><AnimatedCount value={list.total} unit="خدمة" /></div>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {list.items.map((s: any, i: number) => (
                <div key={s.id} className="kh-rise" style={{ "--d": Math.min(i, 12) } as React.CSSProperties}>
                  <ServiceCard s={s} />
                </div>
              ))}
            </div>
            <LoadMore shown={list.items.length} total={list.total} busy={list.busy && !list.initial} onClick={list.loadMore} />
          </>
        )}
        {list.items.length === 0 && !list.initial && !list.error && (
          <EmptyState
            title="لا خدمات مطابقة"
            action={chips.length > 0 && (
              <button className="kh-btn kh-btn-outline" onClick={clearAll}>إزالة الفلتر</button>
            )}
          />
        )}
      </div>
    </PublicShell>
  );
}
