"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { JobCard } from "@/components/cards";
import { PageHeader, Spinner, ErrorNote, EmptyState } from "@/components/ui";
import { api } from "@/lib/client";

export default function WorkerJobs() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [govs, setGovs] = useState<any[]>([]);
  const [specs, setSpecs] = useState<any[]>([]);
  const [f, setF] = useState({ q: "", governorate: "", specialty: "", employment_type: "" });

  useEffect(() => {
    api.get("/governorates").then((d: any) => setGovs(d.governorates)).catch(() => {});
    api.get("/specialties").then((d: any) => setSpecs(d.specialties)).catch(() => {});
  }, []);

  const load = () => {
    setError("");
    const p = new URLSearchParams();
    Object.entries(f).forEach(([k, v]) => { if (v) p.set(k, String(v)); });
    api.get(`/jobs?${p}`).then(setData).catch((e: any) => setError(e.message));
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  return (
    <AppShell role="worker">
      <PageHeader title="الوظائف" subtitle="فرص مطابقة لتخصصك — التقديم مباشر وبلا وسيط وبلا عمولة على أجرك." />
      <div className="kh-card p-3 grid gap-2 md:grid-cols-5">
        <input className="kh-input" placeholder="ابحث بالمسى أو المهارة..." value={f.q} onChange={set("q")} />
        <select className="kh-input" value={f.governorate} onChange={set("governorate")}>
          <option value="">كل المحافظات</option>
          {govs.map((g: any) => <option key={g.id} value={g.id}>{g.name_ar}</option>)}
        </select>
        <select className="kh-input" value={f.specialty} onChange={set("specialty")}>
          <option value="">كل التخصصات</option>
          {specs.map((s: any) => <option key={s.id} value={s.id}>{s.name_ar}</option>)}
        </select>
        <select className="kh-input" value={f.employment_type} onChange={set("employment_type")}>
          <option value="">كل الأنواع</option>
          {[["FULL_TIME", "دوام كامل"], ["PART_TIME", "جزئي"], ["DAILY", "يومية"], ["PIECE", "بالقطعة"], ["TEMPORARY", "مؤقت"], ["SEASONAL", "موسمي"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="kh-btn kh-btn-teal" onClick={load}>بحث</button>
      </div>

      {error && <ErrorNote message={error} onRetry={load} />}
      {!data && !error ? <Spinner /> : data && (
        <>
          <div className="text-sm text-slate-500 my-4">{new Intl.NumberFormat("ar-EG").format(data.total)} وظيفة</div>
          {!data.jobs.length ? <EmptyState title="لا وظائف مطابقة" hint="خفف الفلاتر أو عد لاحقاً." /> : (
            <div className="grid md:grid-cols-2 gap-4">
              {data.jobs.map((j: any) => <JobCard key={j.id} job={j} />)}
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}
