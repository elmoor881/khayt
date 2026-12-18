"use client";
// إنشاء منشأة (عند أول دخول لصاحب عمل) — مع تفعيل باقة Starter المجانية تلقائياً
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useSession } from "./session";
import { Toast } from "./ui";

const ORG_TYPES = [
  { value: "FACTORY", title: "مصنع", body: "تصنيع ملابس جاهزة — تنشر وظائف وطلبيات إنتاج وتتعاقد مع الورش." },
  { value: "WORKSHOP", title: "ورشة", body: "تنفيذ طلبيات المصانع — ملف ماكيناتك وطاقتك وعروضك." },
  { value: "BRAND", title: "علامة تجارية", body: "تقسيم أفكارك بين مصانع وورش تعاقدية." },
  { value: "SERVICE_PROVIDER", title: "مقدم خدمات فنية", body: "باترون وقص وتطريز وتشطيب وصيانة وعينات." },
];

export function CreateOrganization() {
  const { user, refresh } = useSession();
  const [orgType, setOrgType] = useState("FACTORY");
  const [govs, setGovs] = useState<any[]>([]);
  const [form, setForm] = useState({ name: "", description: "", governorate_id: "", city: "", contact_phone: "", contact_email: "" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get("/governorates").then((d: any) => setGovs(d.governorates)).catch(() => {});
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      await api.post("/organizations", { ...form, org_type: orgType, governorate_id: form.governorate_id ? Number(form.governorate_id) : null });
      await refresh();
      window.location.reload();
    } catch (e: any) {
      setMsg(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto">
      <h1 className="text-[1.35rem] font-extrabold kh-stat-value text-[#0e2035]">أنشئ ملف منشأتك</h1>
      <p className="text-sm text-slate-500 mt-1 leading-relaxed">
        مرحباً {user?.full_name?.split(" ")[0]} — خطوة واحدة تفصلك عن السوق. عند الإنشاء تُفعَّل باقة <b>Starter</b> المجانية تلقائياً: 20 رسالة مخصصة و10 عمال مستهدفين.
      </p>
      <form onSubmit={submit} className="kh-card p-5 mt-5 grid gap-4">
        <div className="grid sm:grid-cols-2 gap-2">
          {ORG_TYPES.map((t) => (
            <button type="button" key={t.value} onClick={() => setOrgType(t.value)}
              className={`text-right p-3 rounded-xl border-2 transition ${orgType === t.value ? "border-[#14a39d] bg-[#14a39d]/10" : "border-[#0e2035]/12"}`}>
              <div className="font-bold text-sm text-[#0e2035]">{t.title}</div>
              <div className="text-xs text-slate-500 mt-0.5 leading-relaxed">{t.body}</div>
            </button>
          ))}
        </div>
        <div>
          <label className="kh-label">اسم المنشأة</label>
          <input className="kh-input" required minLength={3} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثال: مصنع النيل للملابس الجاهزة" />
        </div>
        <div>
          <label className="kh-label">نبذة (اختياري)</label>
          <textarea className="kh-input min-h-20" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="نشاطك، طاقتك الإنتاجية، أسواقك..." />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="kh-label">المحافظة</label>
            <select className="kh-input" value={form.governorate_id} onChange={(e) => setForm({ ...form, governorate_id: e.target.value })}>
              <option value="">اختر</option>
              {govs.map((g: any) => <option key={g.id} value={g.id}>{g.name_ar}</option>)}
            </select>
          </div>
          <div>
            <label className="kh-label">المدينة / المنطقة</label>
            <input className="kh-input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </div>
        </div>
        {msg && <div className="text-sm text-[#dc4545] font-semibold">{msg}</div>}
        <button className="kh-btn kh-btn-primary" disabled={busy}>{busy ? "جارٍ الإنشاء..." : "إنشاء المنشأة"}</button>
      </form>
      <Toast message={msg} tone="red" />
    </div>
  );
}
