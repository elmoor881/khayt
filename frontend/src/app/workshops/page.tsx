"use client";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { WorkshopCard } from "@/components/cards";
import { ErrorNote, EmptyState, LoadMore, CardSkeleton, FilterChips, AnimatedCount } from "@/components/ui";
import type { FilterChip } from "@/components/ui";
import { api } from "@/lib/client";
import { usePagedList } from "@/lib/use-paged";
import { filtersToUrl, useUrlFilters } from "@/lib/filter-url";

const DEFAULTS = { governorate: "", specialty: "", min_capacity: "", accepting: false };
const arNum = (n: number) => new Intl.NumberFormat("ar-EG").format(n);

export default function WorkshopsPage() {
  const [govs, setGovs] = useState<any[]>([]);
  const [f, setF] = useState({ ...DEFAULTS });
  const [applied, setApplied] = useState({ ...DEFAULTS }); // آخر حالة دُفعت للبحث فعلاً — الرقائق تعرضها

  useEffect(() => {
    api.get("/governorates").then((d: any) => setGovs(d.governorates)).catch(() => {});
  }, []);

  const list = usePagedList<any>(
    (page) => {
      const p = new URLSearchParams();
      Object.entries(f).forEach(([k, v]) => {
        if (v === "" || v === false) return;
        p.set(k, k === "accepting" ? "1" : String(v));
      });
      p.set("page", String(page));
      return `/workshops/search?${p}`;
    },
    (d) => d.workshops,
    [], // البحث بزر «بحث» — لا تلقائياً عند كل ضغطة
  );

  // استرجاع فلاتر الرابط عند الوصول المباشر برابط مشارَك
  useUrlFilters(() => {
    const p = new URLSearchParams(window.location.search);
    const restored = {
      governorate: p.get("governorate") ?? "",
      specialty: p.get("specialty") ?? "",
      min_capacity: p.get("min_capacity") ?? "",
      accepting: p.get("accepting") === "1",
    };
    setF(restored);
    setApplied(restored);
  }, list.search);

  const applyWith = (patch: Partial<typeof f> = {}) => {
    const next = { ...f, ...patch };
    setF(next);
    setApplied(next);
    filtersToUrl(next);
    list.search();
  };
  const removeChip = (k: string) => applyWith({ [k]: (DEFAULTS as any)[k] } as Partial<typeof f>);
  const clearAll = () => applyWith({ ...DEFAULTS });

  const govName = (id: string) => govs.find((g: any) => String(g.id) === id)?.name_ar;
  // الرقائق من آخر حالة مطبّقة فعلاً — لا من مسودة النموذج قبل الضغط على «بحث»
  const chips: FilterChip[] = [];
  if (applied.governorate) chips.push({ key: "governorate", label: govName(applied.governorate) || "محافظة محددة" });
  if (applied.specialty) chips.push({ key: "specialty", label: `تخصص: ${applied.specialty}` });
  if (applied.min_capacity) chips.push({ key: "min_capacity", label: `طاقة ${arNum(Number(applied.min_capacity) || 0)}+ قطعة/يوم` });
  if (applied.accepting) chips.push({ key: "accepting", label: "تستقبل طلبيات" });

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="kh-section-title text-[1.35rem]">ورش التصنيع</h1>
        <p className="text-sm text-slate-500 mt-1">ابحث بالتخصص والطاقة الإنتاجية والمحافظة — الأرقام من ملفات الورش نفسها.</p>

        <form className="kh-card p-3 mt-5 grid gap-2 md:grid-cols-5 items-end" onSubmit={(e) => { e.preventDefault(); applyWith(); }}>
          <div>
            <label className="kh-label">المحافظة</label>
            <select className="kh-input" value={f.governorate} onChange={(e) => setF({ ...f, governorate: e.target.value })}>
              <option value="">كل المحافظات</option>
              {govs.map((g: any) => <option key={g.id} value={g.id}>{g.name_ar}</option>)}
            </select>
          </div>
          <div>
            <label className="kh-label">التخصص</label>
            <input className="kh-input" value={f.specialty} onChange={(e) => setF({ ...f, specialty: e.target.value })} placeholder="مثال: تريكو" />
          </div>
          <div>
            <label className="kh-label">أدنى طاقة (قطعة/يوم)</label>
            <input className="kh-input" type="number" min="0" value={f.min_capacity} onChange={(e) => setF({ ...f, min_capacity: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold text-[#0e2035] h-10">
            <input type="checkbox" checked={f.accepting} onChange={(e) => setF({ ...f, accepting: e.target.checked })} className="w-4 h-4 accent-[#14a39d]" />
            تستقبل طلبيات فقط
          </label>
          <button type="submit" className="kh-btn kh-btn-teal" disabled={list.busy}>
            {list.busy && <span className="kh-btn-spin" aria-hidden />}
            {list.busy ? "جارٍ البحث…" : "بحث"}
          </button>
        </form>

        <FilterChips chips={chips} onRemove={removeChip} onClear={clearAll} />

        {list.error && <ErrorNote message={list.error} onRetry={() => (list.items.length ? list.loadMore() : list.search())} />}
        {list.initial && <CardSkeleton count={9} cols="md:grid-cols-2 lg:grid-cols-3" />}
        {list.items.length > 0 && (
          <>
            <div className="text-sm text-slate-500 my-4"><AnimatedCount value={list.total} unit="ورشة" /></div>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {list.items.map((w: any, i: number) => (
                <div key={w.id} className="kh-rise" style={{ "--d": Math.min(i, 12) } as React.CSSProperties}>
                  <WorkshopCard w={w} />
                </div>
              ))}
            </div>
            <LoadMore shown={list.items.length} total={list.total} busy={list.busy && !list.initial} onClick={list.loadMore} />
          </>
        )}
        {list.items.length === 0 && !list.initial && !list.error && (
          <EmptyState
            title="لا ورش مطابقة"
            hint="خفف الفلاتر أو وسّع نطاق البحث الجغرافي."
            action={chips.length > 0 && (
              <button className="kh-btn kh-btn-outline" onClick={clearAll}>إزالة كل الفلاتر ({arNum(chips.length)})</button>
            )}
          />
        )}
      </div>
    </PublicShell>
  );
}
