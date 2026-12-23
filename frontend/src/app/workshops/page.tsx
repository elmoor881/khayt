"use client";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { WorkshopCard } from "@/components/cards";
import { ErrorNote, EmptyState, LoadMore, CardSkeleton } from "@/components/ui";
import { api } from "@/lib/client";
import { usePagedList } from "@/lib/use-paged";

export default function WorkshopsPage() {
  const [govs, setGovs] = useState<any[]>([]);
  const [f, setF] = useState({ governorate: "", specialty: "", min_capacity: "", accepting: false });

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

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="kh-section-title text-[1.35rem]">ورش التصنيع</h1>
        <p className="text-sm text-slate-500 mt-1">ابحث بالتخصص والطاقة الإنتاجية والمحافظة — الأرقام من ملفات الورش نفسها.</p>

        <div className="kh-card p-3 mt-5 grid gap-2 md:grid-cols-5 items-end">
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
          <button className="kh-btn kh-btn-teal" onClick={() => list.search()}>بحث</button>
        </div>

        {list.error && <ErrorNote message={list.error} onRetry={() => (list.items.length ? list.loadMore() : list.search())} />}
        {list.initial && <CardSkeleton count={9} cols="md:grid-cols-2 lg:grid-cols-3" />}
        {list.items.length > 0 && (
          <>
            <div className="text-sm text-slate-500 my-4">{new Intl.NumberFormat("ar-EG").format(list.total)} ورشة</div>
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
          <EmptyState title="لا ورش مطابقة" hint="خفف الفلاتر أو وسّع نطاق البحث الجغرافي." />
        )}
      </div>
    </PublicShell>
  );
}
