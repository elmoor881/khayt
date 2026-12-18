"use client";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { WorkshopCard } from "@/components/cards";
import { Spinner, ErrorNote, EmptyState } from "@/components/ui";
import { api } from "@/lib/client";

export default function WorkshopsPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [govs, setGovs] = useState<any[]>([]);
  const [f, setF] = useState({ governorate: "", specialty: "", min_capacity: "", accepting: false });

  useEffect(() => {
    api.get("/governorates").then((d: any) => setGovs(d.governorates)).catch(() => {});
  }, []);

  const load = () => {
    setError("");
    const p = new URLSearchParams();
    Object.entries(f).forEach(([k, v]) => {
      if (v === "" || v === false) return;
      p.set(k, k === "accepting" ? "1" : String(v));
    });
    api.get(`/workshops/search?${p}`).then(setData).catch((e: any) => setError(e.message));
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="text-2xl font-extrabold text-[#10243a]">ورش التصنيع</h1>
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
          <label className="flex items-center gap-2 text-sm font-semibold text-[#10243a] h-10">
            <input type="checkbox" checked={f.accepting} onChange={(e) => setF({ ...f, accepting: e.target.checked })} className="w-4 h-4 accent-[#16a6a0]" />
            تستقبل طلبيات فقط
          </label>
          <button className="kh-btn kh-btn-teal" onClick={load}>بحث</button>
        </div>

        {error && <ErrorNote message={error} onRetry={load} />}
        {!data && !error && <Spinner />}
        {data && (
          <>
            <div className="text-sm text-slate-500 my-4">{new Intl.NumberFormat("ar-EG").format(data.total)} ورشة</div>
            {!data.workshops.length ? (
              <EmptyState title="لا ورش مطابقة" hint="خفف الفلاتر أو وسّع نطاق البحث الجغرافي." />
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.workshops.map((w: any) => <WorkshopCard key={w.id} w={w} />)}
              </div>
            )}
          </>
        )}
      </div>
    </PublicShell>
  );
}
