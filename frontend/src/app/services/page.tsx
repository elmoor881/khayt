"use client";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { ServiceCard } from "@/components/cards";
import { Spinner, ErrorNote, EmptyState } from "@/components/ui";
import { api } from "@/lib/client";

const TYPES = [
  ["", "كل الخدمات"], ["PATTERN", "باترون"], ["CUTTING", "قص"], ["EMBROIDERY", "تطريز"],
  ["FINISHING", "تشطيب"], ["MAINTENANCE", "صيانة ماكينات"], ["SAMPLING", "تصنيع عينات"],
];

export default function ServicesPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [type, setType] = useState("");

  const load = () => {
    setError("");
    api.get(`/services${type ? `?type=${type}` : ""}`).then(setData).catch((e: any) => setError(e.message));
  };
  useEffect(() => { load(); }, [type]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="text-2xl font-extrabold text-[#10243a]">الخدمات الفنية المستقلة</h1>
        <p className="text-sm text-slate-500 mt-1">باترون وقص وتطريز وتشطيب وصيانة ماكينات وتصنيع عينات — مقدّمة من مختصين مستقلين للمصانع والعلامات.</p>

        <div className="kh-card p-3 mt-5 flex flex-wrap gap-2">
          <select className="kh-input max-w-48" value={type} onChange={(e) => setType(e.target.value)} aria-label="نوع الخدمة">
            {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>

        {error && <ErrorNote message={error} onRetry={load} />}
        {!data && !error && <Spinner />}
        {data && (
          <>
            <div className="text-sm text-slate-500 my-4">{new Intl.NumberFormat("ar-EG").format(data.total)} خدمة</div>
            {!data.services.length ? <EmptyState title="لا خدمات مطابقة" /> : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.services.map((s: any) => <ServiceCard key={s.id} s={s} />)}
              </div>
            )}
          </>
        )}
      </div>
    </PublicShell>
  );
}
