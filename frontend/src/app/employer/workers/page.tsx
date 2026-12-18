"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { WorkerCard } from "@/components/cards";
import { PageHeader, Spinner, ErrorNote, EmptyState } from "@/components/ui";
import { BalanceMini } from "@/components/chat";
import { api } from "@/lib/client";

export default function EmployerWorkers() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [balance, setBalance] = useState<any>(null);
  const [govs, setGovs] = useState<any[]>([]);
  const [specs, setSpecs] = useState<any[]>([]);
  const [f, setF] = useState({ q: "", governorate: "", specialty: "", skills: "", min_experience: "", max_wage: "", availability: "", verified: false, min_rating: "" });

  useEffect(() => {
    api.get("/governorates").then((d: any) => setGovs(d.governorates)).catch(() => {});
    api.get("/specialties").then((d: any) => setSpecs(d.specialties)).catch(() => {});
    api.get("/employer/message-balance").then(setBalance).catch(() => {});
  }, []);

  const load = () => {
    setError("");
    const p = new URLSearchParams();
    Object.entries(f).forEach(([k, v]) => {
      if (v === "" || v === false) return;
      p.set(k, k === "verified" ? "1" : String(v));
    });
    api.get(`/workers/search?${p}`).then(setData).catch((e: any) => setError(e.message));
    api.get("/employer/message-balance").then(setBalance).catch(() => {});
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  return (
    <AppShell role="employer">
      <PageHeader title="البحث عن عمال" subtitle="درجة مطابقة حتمية قابلة للضبط — التواصل مع عامل جديد يستهلك من حد العمال المستهدفين." />
      {balance && <BalanceMini balance={balance} />}

      <details className="kh-card p-4" open>
        <summary className="font-bold text-[#10243a] cursor-pointer">فلاتر البحث</summary>
        <div className="grid gap-3 md:grid-cols-3 mt-4">
          <div><label className="kh-label">بحث</label><input className="kh-input" value={f.q} onChange={set("q")} /></div>
          <div>
            <label className="kh-label">المحافظة</label>
            <select className="kh-input" value={f.governorate} onChange={set("governorate")}>
              <option value="">كل المحافظات</option>
              {govs.map((g: any) => <option key={g.id} value={g.id}>{g.name_ar}</option>)}
            </select>
          </div>
          <div>
            <label className="kh-label">التخصص</label>
            <select className="kh-input" value={f.specialty} onChange={set("specialty")}>
              <option value="">كل التخصصات</option>
              {specs.map((s: any) => <option key={s.id} value={s.id}>{s.name_ar}</option>)}
            </select>
          </div>
          <div><label className="kh-label">المهارات</label><input className="kh-input" value={f.skills} onChange={set("skills")} placeholder="خياطة,تشطيب" /></div>
          <div><label className="kh-label">أقل خبرة</label><input className="kh-input" type="number" min="0" value={f.min_experience} onChange={set("min_experience")} /></div>
          <div><label className="kh-label">أقصى أجر</label><input className="kh-input" type="number" min="0" value={f.max_wage} onChange={set("max_wage")} /></div>
          <div>
            <label className="kh-label">التوفر</label>
            <select className="kh-input" value={f.availability} onChange={set("availability")}>
              <option value="">الكل</option><option value="AVAILABLE">متاح</option><option value="BUSY">مشغول</option><option value="SOON">قريباً</option>
            </select>
          </div>
          <div>
            <label className="kh-label">أقل تقييم</label>
            <select className="kh-input" value={f.min_rating} onChange={set("min_rating")}>
              <option value="">أي تقييم</option>
              {[3, 3.5, 4, 4.5].map((r) => <option key={r} value={r}>{r}+</option>)}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold text-[#10243a] self-end">
            <input type="checkbox" checked={f.verified} onChange={set("verified")} className="w-4 h-4 accent-[#16a6a0]" /> موثّقون فقط
          </label>
        </div>
        <button className="kh-btn kh-btn-teal mt-4" onClick={load}>بحث</button>
      </details>

      {error && <ErrorNote message={error} onRetry={load} />}
      {!data && !error && <Spinner />}
      {data && (
        <>
          <div className="text-sm text-slate-500 my-4">{new Intl.NumberFormat("ar-EG").format(data.total)} عامل · الترتيب بدرجة المطابقة</div>
          {!data.workers.length ? <EmptyState title="لا نتائج" hint="خفف الفلاتر." /> : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.workers.map((w: any) => <WorkerCard key={w.user_id} worker={w} score={w.score} />)}
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}
