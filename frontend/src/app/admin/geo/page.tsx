"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, Badge, Modal, Toast } from "@/components/ui";
import { api, fmtDateTime } from "@/lib/client";

export default function AdminGeo() {
  const [data, setData] = useState<any>(null);
  const [govForm, setGovForm] = useState({ name_ar: "", name_en: "" });
  const [cityForm, setCityForm] = useState({ governorate_id: "", name_ar: "" });
  const [msg, setMsg] = useState("");
  const [selectedGov, setSelectedGov] = useState<number | null>(null);

  const load = () => api.get("/admin/geo").then(setData).catch(() => {});
  useEffect(() => { load(); }, []);

  const addGov = async () => {
    setMsg("");
    try {
      await api.post("/admin/geo/governorates", govForm);
      setMsg(`أُضيفت محافظة ${govForm.name_ar}.`);
      setGovForm({ name_ar: "", name_en: "" });
      load();
    } catch (e: any) { setMsg(e.message); }
  };

  const addCity = async () => {
    setMsg("");
    try {
      await api.post("/admin/geo/cities", { ...cityForm, governorate_id: Number(cityForm.governorate_id) });
      setMsg(`أُضيفت مدينة ${cityForm.name_ar}.`);
      setCityForm({ governorate_id: "", name_ar: "" });
      load();
    } catch (e: any) { setMsg(e.message); }
  };

  const delCity = async (id: number, name: string) => {
    setMsg("");
    try {
      await api.del(`/admin/geo/cities/${id}`);
      setMsg(`حُذفت مدينة ${name}.`);
      load();
    } catch (e: any) { setMsg(e.message); }
  };

  if (!data) return null;

  const cities = selectedGov ? data.cities.filter((c: any) => c.governorate_id === selectedGov) : data.cities;

  return (
    <AppShell role="admin">
      <PageHeader title="Geographic Management — الجغرافيا" subtitle="المحافظات والمدن — بنية الفلاتر الجغرافية للبحث والوظائف والطلبيات." />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}

      <div className="grid lg:grid-cols-[360px_1fr] gap-5">
        <div>
          <div className="kh-card p-4">
            <h2 className="font-bold text-[#0e2035] mb-3">المحافظات ({data.governorates.length})</h2>
            <div className="max-h-72 overflow-y-auto grid gap-1">
              {data.governorates.map((g: any) => (
                <button key={g.id} onClick={() => setSelectedGov(selectedGov === g.id ? null : g.id)}
                  className={`flex items-center justify-between text-sm p-2 rounded-lg transition ${selectedGov === g.id ? "bg-[#14a39d]/10 text-[#0d7d78] font-bold" : "hover:bg-white/55 text-slate-700"}`}>
                  <span>{g.name_ar}</span>
                  <Badge tone="slate"><span dir="ltr">{g.cities_count} مدينة</span></Badge>
                </button>
              ))}
            </div>
            <div className="grid gap-2 mt-4 pt-4 border-t border-[#0e2035]/6">
              <div className="text-xs font-bold text-slate-500">إضافة محافظة</div>
              <div className="grid grid-cols-2 gap-2">
                <input className="kh-input text-sm" placeholder="الاسم بالعربية" value={govForm.name_ar} onChange={(e) => setGovForm({ ...govForm, name_ar: e.target.value })} />
                <input className="kh-input text-sm" placeholder="English name" dir="ltr" value={govForm.name_en} onChange={(e) => setGovForm({ ...govForm, name_en: e.target.value })} />
              </div>
              <button className="kh-btn kh-btn-teal text-xs" onClick={addGov} disabled={!govForm.name_ar}>إضافة</button>
            </div>
          </div>

          <div className="kh-card p-4 mt-4">
            <div className="text-xs font-bold text-slate-500 mb-2">إضافة مدينة</div>
            <div className="grid gap-2">
              <select className="kh-input text-sm" value={cityForm.governorate_id} onChange={(e) => setCityForm({ ...cityForm, governorate_id: e.target.value })}>
                <option value="">اختر المحافظة...</option>
                {data.governorates.map((g: any) => <option key={g.id} value={g.id}>{g.name_ar}</option>)}
              </select>
              <input className="kh-input text-sm" placeholder="اسم المدينة / المنطقة" value={cityForm.name_ar} onChange={(e) => setCityForm({ ...cityForm, name_ar: e.target.value })} />
              <button className="kh-btn kh-btn-teal text-xs" onClick={addCity} disabled={!cityForm.governorate_id || !cityForm.name_ar}>إضافة المدينة</button>
            </div>
          </div>
        </div>

        <div className="kh-card p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-[#0e2035]">
              {selectedGov ? `مدن ${data.governorates.find((g: any) => g.id === selectedGov)?.name_ar}` : "كل المدن"} ({cities.length})
            </h2>
            {selectedGov && <button className="kh-btn kh-btn-outline text-xs" onClick={() => setSelectedGov(null)}>عرض الكل</button>}
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2 max-h-[60vh] overflow-y-auto">
            {cities.map((c: any) => (
              <div key={c.id} className="flex items-center justify-between bg-white/55 rounded-lg px-3 py-2 text-sm">
                <span className="text-slate-700">{c.name_ar}</span>
                <button onClick={() => delCity(c.id, c.name_ar)} className="text-slate-300 hover:text-[#dc4545]" aria-label={`حذف ${c.name_ar}`}>×</button>
              </div>
            ))}
          </div>
        </div>
      </div>
      <Toast message={msg} />
    </AppShell>
  );
}
