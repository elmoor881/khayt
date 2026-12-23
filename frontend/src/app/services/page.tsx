"use client";
import { useState } from "react";
import { PublicShell } from "@/components/shells";
import { ServiceCard } from "@/components/cards";
import { ErrorNote, EmptyState, LoadMore, CardSkeleton } from "@/components/ui";
import { usePagedList } from "@/lib/use-paged";

const TYPES = [
  ["", "كل الخدمات"], ["PATTERN", "باترون"], ["CUTTING", "قص"], ["EMBROIDERY", "تطريز"],
  ["FINISHING", "تشطيب"], ["MAINTENANCE", "صيانة ماكينات"], ["SAMPLING", "تصنيع عينات"],
];

export default function ServicesPage() {
  const [type, setType] = useState("");

  const list = usePagedList<any>(
    (page) => `/services?page=${page}${type ? `&type=${type}` : ""}`,
    (d) => d.services,
    [type],
  );

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="kh-section-title text-[1.35rem]">الخدمات الفنية المستقلة</h1>
        <p className="text-sm text-slate-500 mt-1">باترون وقص وتطريز وتشطيب وصيانة ماكينات وتصنيع عينات — مقدّمة من مختصين مستقلين للمصانع والعلامات.</p>

        <div className="kh-card p-3 mt-5 flex flex-wrap gap-2">
          <select className="kh-input max-w-48" value={type} onChange={(e) => setType(e.target.value)} aria-label="نوع الخدمة">
            {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>

        {list.error && <ErrorNote message={list.error} onRetry={() => (list.items.length ? list.loadMore() : list.search())} />}
        {list.initial && <CardSkeleton count={9} cols="md:grid-cols-2 lg:grid-cols-3" />}
        {list.items.length > 0 && (
          <>
            <div className="text-sm text-slate-500 my-4">{new Intl.NumberFormat("ar-EG").format(list.total)} خدمة</div>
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
        {list.items.length === 0 && !list.initial && !list.error && <EmptyState title="لا خدمات مطابقة" />}
      </div>
    </PublicShell>
  );
}
