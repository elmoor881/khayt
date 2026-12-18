"use client";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { JobCard } from "@/components/cards";
import { Spinner, ErrorNote, EmptyState } from "@/components/ui";
import { api } from "@/lib/client";

const EMPLOYMENT_TYPES = [
  ["", "كل الأنواع"], ["FULL_TIME", "دوام كامل"], ["PART_TIME", "دوام جزئي"],
  ["DAILY", "يومية"], ["PIECE", "بالقطعة"], ["TEMPORARY", "مؤقت"], ["SEASONAL", "موسمي"],
];

export default function JobsPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [gov, setGov] = useState("");
  const [etype, setEtype] = useState("");
  const [govs, setGovs] = useState<any[]>([]);

  useEffect(() => {
    api.get("/governorates").then((d: any) => setGovs(d.governorates)).catch(() => {});
  }, []);

  const load = (page = 1) => {
    setError("");
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (gov) params.set("governorate", gov);
    if (etype) params.set("employment_type", etype);
    params.set("page", String(page));
    api.get(`/jobs?${params}`).then(setData).catch((e: any) => setError(e.message));
  };
  useEffect(() => { load(1); }, [gov, etype]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="text-2xl font-extrabold text-[#10243a]">الوظائف في صناعة الملابس</h1>
        <p className="text-sm text-slate-500 mt-1">فرص حقيقية من مصانع وورش وعلامات — بلا وسيط وبلا عمولة على أجرك.</p>

        <div className="kh-card p-3 mt-5 grid gap-2 md:grid-cols-4">
          <input className="kh-input" placeholder="ابحث: مسمى أو مهارة..." value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && load(1)} aria-label="بحث" />
          <select className="kh-input" value={gov} onChange={(e) => setGov(e.target.value)} aria-label="المحافظة">
            <option value="">كل المحافظات</option>
            {govs.map((g: any) => <option key={g.id} value={g.id}>{g.name_ar}</option>)}
          </select>
          <select className="kh-input" value={etype} onChange={(e) => setEtype(e.target.value)} aria-label="نوع الدوام">
            {EMPLOYMENT_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button className="kh-btn kh-btn-teal" onClick={() => load(1)}>بحث</button>
        </div>

        {error && <ErrorNote message={error} onRetry={() => load(1)} />}
        {!data && !error && <Spinner />}
        {data && (
          <>
            <div className="text-sm text-slate-500 my-4">{new Intl.NumberFormat("ar-EG").format(data.total)} وظيفة</div>
            {!data.jobs.length ? (
              <EmptyState title="لا وظائف مطابقة حالياً" hint="جرّب توسيع الفلاتر أو عد لاحقاً — إعلانات جديدة تُنشر يومياً." />
            ) : (
              <div className="grid md:grid-cols-2 gap-4">
                {data.jobs.map((j: any) => <JobCard key={j.id} job={j} />)}
              </div>
            )}
            {data.total > data.jobs.length && (
              <div className="text-center mt-6">
                <button className="kh-btn kh-btn-outline" onClick={() => load(data.page + 1)}>تحميل المزيد</button>
              </div>
            )}
          </>
        )}
      </div>
    </PublicShell>
  );
}
