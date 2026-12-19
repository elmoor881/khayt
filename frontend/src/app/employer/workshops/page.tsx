"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { WorkshopCard } from "@/components/cards";
import { PageHeader, Spinner, ErrorNote, EmptyState, Modal, Toast, Badge } from "@/components/ui";
import { api } from "@/lib/client";
import { useSession } from "@/components/session";
import { GalleryGrid, ImageUploader, UploadedImageMeta } from "@/components/uploads";

export default function EmployerWorkshops() {
  const { user, memberships } = useSession();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [govs, setGovs] = useState<any[]>([]);
  const [f, setF] = useState({ governorate: "", specialty: "", min_capacity: "", accepting: false });
  const [myWorkshop, setMyWorkshop] = useState<any>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<any>({ about: "", machines_count: 0, workers_count: 0, capacity_per_day: 0, min_order_qty: 1, lead_time_days: 7, accepting_orders: true, specialties: "", machinesList: "" });
  const [gallery, setGallery] = useState<UploadedImageMeta[]>([]);

  const activeOrg = memberships.find((m) => m.organization_id === user?.active_org_id);
  const isWorkshop = activeOrg?.org_type === "WORKSHOP";

  const load = () => {
    setError("");
    const p = new URLSearchParams();
    Object.entries(f).forEach(([k, v]) => {
      if (v === "" || v === false) return;
      p.set(k, k === "accepting" ? "1" : String(v));
    });
    api.get(`/workshops/search?${p}`).then(setData).catch((e: any) => setError(e.message));
  };
  useEffect(() => {
    load();
    api.get("/governorates").then((d: any) => setGovs(d.governorates)).catch(() => {});
    if (isWorkshop && user?.active_org_id) {
      api.get(`/workshops/current`).then((d: any) => setMyWorkshop(d.workshop)).catch(() => {});
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // معرض أعمال الورشة: يُحمّل مع ملف الورشة ويُحدّث بعد كل رفع/حذف
  const reloadGallery = (wid: string) => {
    api.get(`/images?context=WORKSHOP_GALLERY&ref_id=${wid}`).then((d: any) => setGallery(d.images || [])).catch(() => setGallery([]));
  };
  useEffect(() => {
    if (isWorkshop && myWorkshop?.id) reloadGallery(myWorkshop.id);
  }, [isWorkshop, myWorkshop?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const deleteGalleryImage = async (imgId: string) => {
    try {
      await api.del(`/images/${imgId}`);
      setGallery((g) => g.filter((im) => im.id !== imgId));
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const saveWorkshop = async () => {
    setBusy(true); setMsg("");
    try {
      await api.put("/workshops/current", {
        about: form.about || null,
        machines_count: Number(form.machines_count) || 0,
        workers_count: Number(form.workers_count) || 0,
        capacity_per_day: Number(form.capacity_per_day) || 0,
        min_order_qty: Number(form.min_order_qty) || 1,
        lead_time_days: Number(form.lead_time_days) || null,
        accepting_orders: !!form.accepting_orders,
        specialties: form.specialties ? form.specialties.split(",").map((s: string) => s.trim()).filter(Boolean) : [],
        machines: form.machinesList ? form.machinesList.split("\n").filter(Boolean).map((line: string) => {
          const [machine_type, brand, count] = line.split("|").map((s: string) => s.trim());
          return { machine_type, brand, count: Number(count) || 1 };
        }) : [],
      });
      setEditOpen(false);
      setMsg("حُفظ ملف الورشة.");
      const w = await api.get(`/workshops/current`);
      setMyWorkshop(w.workshop);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell role="employer">
      <PageHeader
        title={isWorkshop ? "ملف ورشتنا + سوق الورش" : "الورش"}
        subtitle={isWorkshop ? "ملفك يظهر للمصانع في نتائج البحث — استكمله ليرفع فرص التعاقد." : "ابحث عن ورش منفذة حسب التخصص والطاقة والموقع."}
        actions={isWorkshop && <button className="kh-btn kh-btn-teal text-xs" onClick={() => {
          if (myWorkshop) {
            setForm({
              about: myWorkshop.about || "", machines_count: myWorkshop.machines_count || 0,
              workers_count: myWorkshop.workers_count || 0, capacity_per_day: myWorkshop.capacity_per_day || 0,
              min_order_qty: myWorkshop.min_order_qty || 1, lead_time_days: myWorkshop.lead_time_days || 7,
              accepting_orders: !!myWorkshop.accepting_orders, specialties: "", machinesList: "",
            });
          }
          setEditOpen(true);
        }}>تعديل ملف الورشة</button>}
      />

      {isWorkshop && myWorkshop && (
        <div className="kh-card p-4 mb-5 grid sm:grid-cols-4 gap-3 text-center">
          <div className="bg-white/55 border border-white/70 rounded-[14px] p-3"><div className="text-[1.35rem] font-extrabold kh-stat-value text-[#0e2035]">{myWorkshop.machines_count}</div><div className="text-xs text-slate-400">ماكينة</div></div>
          <div className="bg-white/55 border border-white/70 rounded-[14px] p-3"><div className="text-[1.35rem] font-extrabold kh-stat-value text-[#0e2035]">{myWorkshop.workers_count}</div><div className="text-xs text-slate-400">عامل</div></div>
          <div className="bg-white/55 border border-white/70 rounded-[14px] p-3"><div className="text-[1.35rem] font-extrabold kh-stat-value text-[#0e2035]">{new Intl.NumberFormat("ar-EG").format(myWorkshop.capacity_per_day || 0)}</div><div className="text-xs text-slate-400">قطعة/يوم</div></div>
          <div className="bg-white/55 border border-white/70 rounded-[14px] p-3"><Badge tone={myWorkshop.accepting_orders ? "green" : "slate"}>{myWorkshop.accepting_orders ? "تستقبل طلبيات" : "مغلقة"}</Badge></div>
        </div>
      )}
      {isWorkshop && myWorkshop && (
        <div className="kh-card p-5 mb-5">
          <h2 className="font-bold text-[#0e2035] mb-1">معرض أعمال الورشة</h2>
          <p className="text-xs text-slate-400 mb-3 leading-relaxed">صور قطعك المكتملة وجودة التشطيب — أول ما يراه المصنع قبل عرض السعر.</p>
          <ImageUploader
            context="WORKSHOP_GALLERY"
            refId={myWorkshop.id}
            onUploaded={() => reloadGallery(myWorkshop.id)}
            label="اسحب صور أعمال الورشة هنا أو اضغط للاختيار"
            compact
          />
          <div className="mt-4">
            <GalleryGrid images={gallery} onDelete={deleteGalleryImage} emptyText="لا صور بعد — ارفع أعمالك ليقارنها المصنع مع عروض الورش الأخرى." />
          </div>
        </div>
      )}

      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}

      <div className="kh-card p-3 grid gap-2 md:grid-cols-5 items-end">
        <div>
          <label className="kh-label">المحافظة</label>
          <select className="kh-input" value={f.governorate} onChange={(e) => setF({ ...f, governorate: e.target.value })}>
            <option value="">كل المحافظات</option>
            {govs.map((g: any) => <option key={g.id} value={g.id}>{g.name_ar}</option>)}
          </select>
        </div>
        <div><label className="kh-label">التخصص</label><input className="kh-input" value={f.specialty} onChange={(e) => setF({ ...f, specialty: e.target.value })} /></div>
        <div><label className="kh-label">أدنى طاقة</label><input className="kh-input" type="number" min="0" value={f.min_capacity} onChange={(e) => setF({ ...f, min_capacity: e.target.value })} /></div>
        <label className="flex items-center gap-2 text-sm font-semibold text-[#0e2035] h-10">
          <input type="checkbox" checked={f.accepting} onChange={(e) => setF({ ...f, accepting: e.target.checked })} className="w-4 h-4 accent-[#14a39d]" /> تستقبل طلبيات
        </label>
        <button className="kh-btn kh-btn-teal" onClick={load}>بحث</button>
      </div>

      {error && <ErrorNote message={error} onRetry={load} />}
      {!data && !error && <Spinner />}
      {data && (
        <>
          <div className="text-sm text-slate-500 my-4">{new Intl.NumberFormat("ar-EG").format(data.total)} ورشة</div>
          {!data.workshops.length ? <EmptyState title="لا ورش مطابقة" /> : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.workshops.map((w: any) => <WorkshopCard key={w.id} w={w} />)}
            </div>
          )}
        </>
      )}

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="ملف الورشة" wide>
        <div className="grid gap-3">
          <div><label className="kh-label">نبذة الورشة</label><textarea className="kh-input min-h-20" value={form.about} onChange={(e) => setForm({ ...form, about: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="kh-label">عدد الماكينات</label><input className="kh-input" type="number" min="0" value={form.machines_count} onChange={(e) => setForm({ ...form, machines_count: e.target.value })} /></div>
            <div><label className="kh-label">عدد العمال</label><input className="kh-input" type="number" min="0" value={form.workers_count} onChange={(e) => setForm({ ...form, workers_count: e.target.value })} /></div>
            <div><label className="kh-label">الطاقة اليومية (قطعة)</label><input className="kh-input" type="number" min="0" value={form.capacity_per_day} onChange={(e) => setForm({ ...form, capacity_per_day: e.target.value })} /></div>
            <div><label className="kh-label">أدنى كمية</label><input className="kh-input" type="number" min="1" value={form.min_order_qty} onChange={(e) => setForm({ ...form, min_order_qty: e.target.value })} /></div>
            <div><label className="kh-label">زمن التنفيذ الافتراضي (أيام)</label><input className="kh-input" type="number" min="0" value={form.lead_time_days} onChange={(e) => setForm({ ...form, lead_time_days: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-sm font-semibold text-[#0e2035] self-end pb-2">
              <input type="checkbox" checked={form.accepting_orders} onChange={(e) => setForm({ ...form, accepting_orders: e.target.checked })} className="w-4 h-4 accent-[#14a39d]" /> نستقبل الطلبيات
            </label>
          </div>
          <div><label className="kh-label">التخصصات (مفصولة بفاصلة)</label><input className="kh-input" value={form.specialties} onChange={(e) => setForm({ ...form, specialties: e.target.value })} placeholder="خياطة ماكينة, تشطيب, قص" /></div>
          <div>
            <label className="kh-label">الماكينات — كل سطر: النوع | الماركة | العدد</label>
            <textarea className="kh-input min-h-28" value={form.machinesList} onChange={(e) => setForm({ ...form, machinesList: e.target.value })} placeholder={"ماكينة مستقيمة | Juki | 10\nأوفرلوك | Brother | 4"} />
          </div>
          {msg && <div className="text-sm text-[#dc4545] font-semibold">{msg}</div>}
          <button className="kh-btn kh-btn-teal w-full" onClick={saveWorkshop} disabled={busy}>{busy ? "جارٍ الحفظ..." : "حفظ ملف الورشة"}</button>
        </div>
      </Modal>
    </AppShell>
  );
}
