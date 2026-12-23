"use client";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { JobCard } from "@/components/cards";
import { ErrorNote, EmptyState, LoadMore, CardSkeleton } from "@/components/ui";
import { api } from "@/lib/client";
import { usePagedList } from "@/lib/use-paged";

const EMPLOYMENT_TYPES = [
  ["", "كل الأنواع"], ["FULL_TIME", "دوام كامل"], ["PART_TIME", "دوام جزئي"],
  ["DAILY", "يومية"], ["PIECE", "بالقطعة"], ["TEMPORARY", "مؤقت"], ["SEASONAL", "موسمي"],
];

export default function JobsPage() {
  const [q, setQ] = useState("");
  const [gov, setGov] = useState("");
  const [etype, setEtype] = useState("");
  const [spec, setSpec] = useState("");
  const [govs, setGovs] = useState<any[]>([]);
  const [specs, setSpecs] = useState<any[]>([]);

  useEffect(() => {
    api.get("/governorates").then((d: any) => setGovs(d.governorates)).catch(() => {});
    api.get("/specialties").then((d: any) => setSpecs(d.specialties)).catch(() => {});
  }, []);

  const list = usePagedList<any>(
    (page) => {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (gov) params.set("governorate", gov);
      if (etype) params.set("employment_type", etype);
      if (spec) params.set("specialty", spec);
      params.set("page", String(page));
      return `/jobs?${params}`;
    },
    (d) => d.jobs,
    [gov, etype, spec], // eslint-disable-line react-hooks/exhaustive-deps
  );

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="kh-section-title text-[1.35rem]">الوظائف في صناعة الملابس</h1>
        <p className="text-sm text-slate-500 mt-1">فرص حقيقية من مصانع وورش وعلامات — بلا وسيط وبلا عمولة على أجرك.</p>

        <div className="kh-card p-3 mt-5 grid gap-2 md:grid-cols-5">
          <input className="kh-input" placeholder="ابحث: مسمى أو مهارة..." value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && list.search()} aria-label="بحث" />
          <select className="kh-input" value={gov} onChange={(e) => setGov(e.target.value)} aria-label="المحافظة">
            <option value="">كل المحافظات</option>
            {govs.map((g: any) => <option key={g.id} value={g.id}>{g.name_ar}</option>)}
          </select>
          <select className="kh-input" value={spec} onChange={(e) => setSpec(e.target.value)} aria-label="التخصص">
            <option value="">كل التخصصات</option>
            {specs.map((s: any) => <option key={s.id} value={s.id}>{s.name_ar}</option>)}
          </select>
          <select className="kh-input" value={etype} onChange={(e) => setEtype(e.target.value)} aria-label="نوع الدوام">
            {EMPLOYMENT_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button className="kh-btn kh-btn-teal" onClick={() => list.search()}>بحث</button>
        </div>

        {list.error && <ErrorNote message={list.error} onRetry={() => (list.items.length ? list.loadMore() : list.search())} />}
        {list.initial && <CardSkeleton count={6} />}
        {list.items.length > 0 && (
          <>
            <div className="text-sm text-slate-500 my-4">{new Intl.NumberFormat("ar-EG").format(list.total)} وظيفة</div>
            <div className="grid md:grid-cols-2 gap-4">
              {list.items.map((j: any, i: number) => (
                <div key={j.id} className="kh-rise" style={{ "--d": Math.min(i, 12) } as React.CSSProperties}>
                  <JobCard job={j} />
                </div>
              ))}
            </div>
            <LoadMore shown={list.items.length} total={list.total} busy={list.busy && !list.initial} onClick={list.loadMore} />
          </>
        )}
        {list.items.length === 0 && !list.initial && !list.error && (
          <EmptyState title="لا وظائف مطابقة حالياً" hint="جرّب توسيع الفلاتر أو عد لاحقاً — إعلانات جديدة تُنشر يومياً." />
        )}
      </div>
    </PublicShell>
  );
}
